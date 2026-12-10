import type { Job } from "@prisma/client";
import {
  buildAnswers,
  buildCoverLetter,
  buildTailoredResume,
  fieldsFromGreenhouse,
  mapApplicationFields,
  parseModelJson,
  parseResumeText,
  polishAccepted,
  renderResumeText,
  resolveWeights,
  sanitizeModelResume,
  scoreMatch,
  validateResumeModel,
  mergeResumes,
  type MatchAnalysis,
  type MatchJob,
} from "@hunto/shared";
import { getConfig } from "./config";
import { getDb } from "./db";
import { publicJob } from "./discover";
import { completeText, providersConfigured } from "./gateway";
import { HttpError } from "./http";
import { readObject, readStringArray } from "./json";
import { logEvent, notify } from "./notify";
import { getPreferences, getSettings, loadMaterialForUser, toMatchPreferences } from "./people";
import { decryptSecret } from "./security";
import { enqueue } from "./queue";

export function toMatchJob(job: Job): MatchJob {
  return {
    title: job.title,
    company: job.company,
    description: job.description,
    responsibilities: readStringArray(job.responsibilitiesJson),
    requiredSkills: readStringArray(job.requiredSkillsJson),
    preferredSkills: readStringArray(job.preferredSkillsJson),
    experienceText: job.experienceText,
    location: job.location,
    workMode: job.workMode,
    employmentType: job.employmentType,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    industry: job.industry,
  };
}

export async function matchUser(userId: string): Promise<number> {
  const db = getDb();
  const [material, preferences, settings] = await Promise.all([
    loadMaterialForUser(userId),
    getPreferences(userId),
    getSettings(userId),
  ]);
  const weights = resolveWeights(settings.weights);
  const unmatched = await db.job.findMany({
    where: { status: "active", matches: { none: { userId } } },
    orderBy: { discoveredAt: "desc" },
    take: 300,
  });
  const refresh = await db.jobMatch.findMany({
    where: { userId },
    orderBy: { updatedAt: "asc" },
    take: 80,
    include: { job: true },
  });
  const jobs = [...unmatched, ...refresh.map((item) => item.job)];
  const seen = new Set<string>();
  let scored = 0;
  for (const job of jobs) {
    if (seen.has(job.id)) continue;
    seen.add(job.id);
    const analysis = scoreMatch(material, toMatchJob(job), toMatchPreferences(preferences), weights);
    const existing = await db.jobMatch.findUnique({ where: { userId_jobId: { userId, jobId: job.id } } });
    if (!existing) {
      await db.jobMatch.create({
        data: { userId, jobId: job.id, score: analysis.score, analysisJson: JSON.stringify(analysis) },
      });
      if (analysis.score >= preferences.minMatchScore) {
        await notify(userId, {
          type: "high_match",
          title: `High match: ${job.title}`,
          body: `${job.company} scored ${analysis.score}. ${analysis.missingSkills.slice(0, 3).join(", ") || "No required skills are missing."}`,
          link: `/jobs/${job.id}`,
        });
      }
    } else {
      await db.jobMatch.update({
        where: { id: existing.id },
        data: { score: analysis.score, analysisJson: JSON.stringify(analysis) },
      });
    }
    scored += 1;
  }
  const mode = preferences.applicationMode;
  if (mode === "automated") await enqueue({ type: "auto_apply", userId, payload: { userId }, idempotencyKey: `auto:${userId}:${new Date().toISOString().slice(0, 13)}` });
  return scored;
}

export async function tailorForJob(userId: string, jobId: string) {
  const job = await requireJob(jobId);
  const material = await loadMaterialForUser(userId);
  const tailored = buildTailoredResume(material, toMatchJob(job));
  const text = renderResumeText(material, tailored);
  const resume = await getDb().resume.findFirst({ where: { userId }, orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }] });
  const version = await getDb().resumeVersion.create({
    data: {
      userId,
      resumeId: resume?.id,
      jobId,
      label: `${job.title} at ${job.company}`,
      contentJson: JSON.stringify(tailored),
      contentText: text,
    },
  });
  return { version, text, tailored };
}

export async function writeCoverLetter(userId: string, jobId: string) {
  const job = await requireJob(jobId);
  const material = await loadMaterialForUser(userId);
  const match = await getDb().jobMatch.findUnique({ where: { userId_jobId: { userId, jobId } } });
  const analysis = match ? readObject(match.analysisJson) : {};
  const matchedSkills = Array.isArray(analysis.matchedSkills)
    ? analysis.matchedSkills.filter((item): item is string => typeof item === "string")
    : material.skills.map((skill) => skill.name);
  const template = buildCoverLetter(material, toMatchJob(job), matchedSkills);
  let content = template;
  let origin = "template";
  const ai = await completeText({
    task: "cover_letter",
    userId,
    system: "Rewrite this cover letter so it reads clearly. Keep every employer, title, skill, and year already present. Do not add any qualification that is not in the letter. Return only the letter.",
    prompt: template,
  });
  if (ai) {
    const check = polishAccepted(template, ai.text, material);
    if (check.ok) {
      content = ai.text.trim();
      origin = ai.provider;
    }
  }
  const letter = await getDb().coverLetter.create({ data: { userId, jobId, content, origin } });
  if (!ai && (await providersConfigured())) {
    await enqueue({ type: "polish_cover_letter", userId, payload: { coverLetterId: letter.id, baseline: template } });
  }
  return letter;
}

export async function writeAnswers(userId: string, jobId: string) {
  const job = await requireJob(jobId);
  const [material, preferences] = await Promise.all([loadMaterialForUser(userId), getPreferences(userId)]);
  const answers = buildAnswers(material, toMatchJob(job), {
    minSalary: preferences.minSalary,
    currency: preferences.currency,
    noticePeriodDays: preferences.noticePeriodDays,
  });
  const saved = [];
  for (const answer of answers) {
    const row = await getDb().applicationAnswer.create({
      data: { userId, jobId, questionKey: answer.questionKey, question: answer.question, answer: answer.answer, reusable: true },
    });
    saved.push(row);
  }
  return saved;
}

export async function prepareApplication(userId: string, applicationId: string) {
  const application = await ownedApplication(userId, applicationId);
  const version = await tailorForJob(userId, application.jobId);
  const letter = await writeCoverLetter(userId, application.jobId);
  const answers = await writeAnswers(userId, application.jobId);
  const nextStatus = application.status === "applied" ? "applied" : application.mode === "assisted" ? "pending_review" : "ready_to_apply";
  const updated = await getDb().application.update({
    where: { id: application.id },
    data: {
      resumeVersionId: version.version.id,
      coverLetterId: letter.id,
      answersJson: JSON.stringify(answers.map((item) => ({ question: item.question, answer: item.answer, questionKey: item.questionKey }))),
      applicationUrl: application.job.applicationUrl,
      status: nextStatus,
    },
    include: { job: true, events: { orderBy: { createdAt: "desc" } } },
  });
  await logEvent(application.id, "prepared", "Application materials were prepared from the verified profile.");
  return updated;
}

export async function submitApplication(userId: string, applicationId: string, actor: "user" | "worker", fetchImpl: typeof fetch = fetch) {
  const application = await ownedApplication(userId, applicationId);
  if (application.submissionStatus === "platform_confirmed") {
    throw new HttpError(409, "ALREADY_APPLIED", "This job already has a platform-confirmed application.");
  }
  if (application.job.status !== "active") {
    await getDb().application.update({ where: { id: application.id }, data: { status: "closed" } });
    await logEvent(application.id, "closed", "The job is no longer active, so it was not submitted.");
    return { submitted: false, status: "closed", submissionStatus: application.submissionStatus, message: "The job is no longer active.", reference: "" };
  }
  const settings = await getSettings(userId);
  const preferences = await getPreferences(userId);
  if (application.mode === "manual" && actor === "user") {
    return {
      submitted: false,
      status: application.status,
      submissionStatus: "not_submitted",
      message: "Manual mode keeps submission with you. Open the employer link, then mark the application if you send it.",
      reference: "",
    };
  }
  if (actor === "worker" && !settings.authorizeAutoSubmit) {
    await hold(application.id, "Automatic submission is off. Enable it in Settings before HuntO can send applications.");
    return { submitted: false, status: "pending_review", submissionStatus: "not_submitted", message: "Automatic submission is not authorized.", reference: "" };
  }
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const sentToday = await getDb().application.count({
    where: { userId, submissionStatus: "platform_confirmed", appliedAt: { gte: start } },
  });
  if (sentToday >= preferences.dailyApplicationLimit) {
    throw new HttpError(429, "RATE_LIMIT", "The daily application limit has been reached.");
  }
  const meta = readObject(application.job.applyMetaJson);
  const greenhouse = readObject(JSON.stringify(meta.greenhouse ?? {}));
  const board = typeof greenhouse.board === "string" ? greenhouse.board : "";
  const jobId = typeof greenhouse.jobId === "string" ? greenhouse.jobId : "";
  if (!board || !jobId || !settings.allowedPlatforms.includes("greenhouse")) {
    await hold(application.id, "This source has no supported submit API. Review the prepared application and send it on the employer site.");
    await notify(userId, { type: "needs_review", title: "Application needs you", body: `${application.job.title} at ${application.job.company} is ready for manual submission.`, link: `/applications/${application.id}` });
    return { submitted: false, status: "pending_review", submissionStatus: "not_submitted", message: "No supported submit API is available for this job.", reference: "" };
  }
  if (!getConfig().allowLiveApply) {
    await hold(application.id, "Live submission is disabled. Materials are saved, and nothing was sent.");
    return { submitted: false, status: "pending_review", submissionStatus: "not_submitted", message: "Live submission is disabled on this server.", reference: "" };
  }
  const source = application.job.sourceId ? await getDb().jobSource.findUnique({ where: { id: application.job.sourceId } }) : null;
  const apiKey = source ? decryptSecret(source.secretEnc) : "";
  if (!apiKey) {
    await hold(application.id, "Greenhouse submission needs the employer's job-board API key, which applicants usually do not have. Nothing was sent.");
    return { submitted: false, status: "pending_review", submissionStatus: "not_submitted", message: "This Greenhouse board has no API key configured.", reference: "" };
  }
  await getDb().application.update({ where: { id: application.id }, data: { status: "applying" } });
  try {
    const detailResponse = await fetchImpl(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${encodeURIComponent(jobId)}`, {
      headers: { accept: "application/json", "user-agent": getConfig().userAgent },
      signal: AbortSignal.timeout(20000),
    });
    if (detailResponse.status === 404) {
      await getDb().job.update({ where: { id: application.jobId }, data: { status: "closed" } });
      await getDb().application.update({ where: { id: application.id }, data: { status: "closed" } });
      await logEvent(application.id, "closed", "The employer listing returned 404, so the application was not submitted.");
      return { submitted: false, status: "closed", submissionStatus: "not_submitted", message: "The employer listing is gone.", reference: "" };
    }
    if (!detailResponse.ok) throw new Error(`Could not load the application form (${detailResponse.status})`);
    const detail = (await detailResponse.json()) as { questions?: unknown };
    const material = await loadMaterialForUser(userId);
    const [firstName, ...rest] = material.fullName.split(/\s+/);
    const mapped = mapApplicationFields(fieldsFromGreenhouse(detail.questions), {
      firstName: firstName ?? "",
      lastName: rest.join(" ") || firstName || "",
      email: material.email,
      phone: material.phone,
      location: material.location,
      linkedinUrl: material.linkedinUrl,
      githubUrl: material.githubUrl,
      portfolioUrl: material.portfolioUrl,
      company: material.experiences[0]?.company,
      title: material.designation,
    }, { authorizeLegal: settings.authorizeLegalDeclarations });
    if (mapped.missingRequired.length || mapped.sensitiveFields.some((field) => field.required)) {
      await hold(application.id, `Submission stopped for review. Unanswered required fields: ${mapped.missingRequired.map((field) => field.label).join(", ")}.`);
      await notify(userId, { type: "needs_review", title: "Application needs review", body: "A required field could not be answered from your profile.", link: `/applications/${application.id}` });
      return { submitted: false, status: "pending_review", submissionStatus: "not_submitted", message: "A required field needs you.", reference: "" };
    }
    const letter = application.coverLetterId
      ? await getDb().coverLetter.findFirst({ where: { id: application.coverLetterId, userId } })
      : null;
    const version = application.resumeVersionId
      ? await getDb().resumeVersion.findFirst({ where: { id: application.resumeVersionId, userId } })
      : null;
    const payload: Record<string, string> = {
      first_name: firstName ?? "",
      last_name: rest.join(" ") || firstName || "",
      email: material.email,
      phone: material.phone,
      location: material.location,
      resume_text: version?.contentText || "",
      cover_letter_text: letter?.content || "",
    };
    for (const [key, value] of Object.entries(mapped.values)) {
      if (!value.startsWith("[")) payload[key] = value;
    }
    const response = await fetchImpl(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs/${encodeURIComponent(jobId)}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`,
        "user-agent": getConfig().userAgent,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25000),
    });
    const raw = await response.text();
    let body: Record<string, unknown> = {};
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
    } catch {
      body = {};
    }
    const failed = !response.ok || body.success === false || typeof body.error === "string" || body.status === "error";
    if (failed) {
      await fail(application.id, userId, `The employer rejected the submission (${response.status}).`);
      return { submitted: false, status: "application_failed", submissionStatus: "not_submitted", message: "The employer did not accept the application.", reference: "" };
    }
    const reference = String(body.id ?? body.application_id ?? "");
    await getDb().application.update({
      where: { id: application.id },
      data: { status: "applied", submissionStatus: "platform_confirmed", submissionReference: reference, appliedAt: new Date() },
    });
    await logEvent(application.id, "submitted", "The employer endpoint confirmed the submission.", { reference });
    await getDb().automationLog.create({
      data: { userId, applicationId: application.id, action: "submit", status: "confirmed", message: "Greenhouse confirmed the application." },
    });
    await notify(userId, { type: "applied", title: "Application submitted", body: `${application.job.title} at ${application.job.company} was confirmed by the employer.`, link: `/applications/${application.id}` });
    return { submitted: true, status: "applied", submissionStatus: "platform_confirmed", message: "The employer confirmed the submission.", reference };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Submission failed";
    await fail(application.id, userId, message);
    return { submitted: false, status: "application_failed", submissionStatus: "not_submitted", message, reference: "" };
  }
}

async function hold(applicationId: string, message: string): Promise<void> {
  await getDb().application.update({ where: { id: applicationId }, data: { status: "pending_review", submissionStatus: "not_submitted" } });
  await logEvent(applicationId, "needs_review", message);
}

async function fail(applicationId: string, userId: string, message: string): Promise<void> {
  await getDb().application.update({ where: { id: applicationId }, data: { status: "application_failed", submissionStatus: "not_submitted" } });
  await logEvent(applicationId, "failed", message);
  await getDb().automationLog.create({
    data: { userId, applicationId, action: "submit", status: "failed", message: message.slice(0, 300) },
  });
  await notify(userId, { type: "application_failed", title: "Application was not submitted", body: message.slice(0, 240), link: `/applications/${applicationId}` });
}

export async function autoApply(userId: string): Promise<number> {
  const preferences = await getPreferences(userId);
  const settings = await getSettings(userId);
  if (preferences.applicationMode !== "automated" || !settings.authorizeAutoSubmit) return 0;
  const matches = await getDb().jobMatch.findMany({
    where: { userId, score: { gte: preferences.minMatchScore }, status: { not: "dismissed" }, job: { status: "active" } },
    orderBy: { score: "desc" },
    take: preferences.dailyApplicationLimit,
    include: { job: true },
  });
  let sent = 0;
  for (const match of matches) {
    const existing = await getDb().application.findUnique({ where: { userId_jobId: { userId, jobId: match.jobId } } });
    if (existing && ["applied", "applying", "rejected", "withdrawn", "closed"].includes(existing.status)) continue;
    const application = existing ?? await getDb().application.create({
      data: { userId, jobId: match.jobId, status: "shortlisted", mode: "automated", applicationUrl: match.job.applicationUrl },
    });
    await prepareApplication(userId, application.id);
    const result = await submitApplication(userId, application.id, "worker");
    if (result.submitted) sent += 1;
    if (result.message.includes("limit")) break;
  }
  return sent;
}

export async function enhanceResume(resumeId: string, userId: string): Promise<void> {
  const resume = await getDb().resume.findFirst({ where: { id: resumeId, userId } });
  if (!resume) return;
  const ai = await completeText({
    task: "resume_extraction",
    userId,
    json: true,
    system: "Extract only facts that appear in the resume text. Return JSON with fullName, email, skills, experiences, educations, projects, certifications, and achievements. Do not invent anything. If a fact is absent, use an empty string or empty array.",
    prompt: resume.textContent.slice(0, 12000),
  });
  if (!ai) throw new Error("No language model responded");
  const parsed = parseModelJson(ai.text);
  if (!parsed.ok) throw new Error(parsed.error);
  const valid = validateResumeModel(parsed.value);
  if (!valid.ok) throw new Error(valid.error);
  const grounded = sanitizeModelResume(valid.value, resume.textContent);
  const merged = mergeResumes(parseResumeText(resume.textContent), grounded);
  await getDb().resume.update({ where: { id: resume.id }, data: { parsedJson: JSON.stringify(merged), aiStatus: "completed" } });
}

export async function polishQueuedLetter(coverLetterId: string, baseline: string): Promise<void> {
  const letter = await getDb().coverLetter.findUnique({ where: { id: coverLetterId } });
  if (!letter || letter.origin !== "template" || letter.content !== baseline) return;
  const material = await loadMaterialForUser(letter.userId);
  const ai = await completeText({
    task: "cover_letter",
    userId: letter.userId,
    system: "Rewrite this cover letter so it reads clearly. Do not add employers, skills, degrees, or years. Return only the letter.",
    prompt: baseline,
  });
  if (!ai) throw new Error("No language model responded");
  const check = polishAccepted(baseline, ai.text, material);
  if (!check.ok) return;
  await getDb().coverLetter.update({ where: { id: letter.id }, data: { content: ai.text.trim(), origin: ai.provider } });
}

export async function analyticsFor(userId: string) {
  const db = getDb();
  const preferences = await getPreferences(userId);
  const [catalogJobs, relevant, shortlisted, prepared, platformConfirmed, userConfirmed, failed, interviews, offers, rejected] = await Promise.all([
    db.job.count(),
    db.jobMatch.count({ where: { userId, score: { gte: preferences.minMatchScore } } }),
    db.application.count({ where: { userId, status: "shortlisted" } }),
    db.application.count({ where: { userId, status: { in: ["ready_to_apply", "pending_review"] } } }),
    db.application.count({ where: { userId, submissionStatus: "platform_confirmed" } }),
    db.application.count({ where: { userId, submissionStatus: "user_confirmed" } }),
    db.application.count({ where: { userId, status: "application_failed" } }),
    db.application.count({ where: { userId, status: "interview" } }),
    db.application.count({ where: { userId, status: "offer_received" } }),
    db.application.count({ where: { userId, status: "rejected" } }),
  ]);
  const applications = await db.application.findMany({
    where: { userId },
    include: { job: true, events: { orderBy: { createdAt: "desc" }, take: 1 } },
    orderBy: { updatedAt: "desc" },
  });
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const timelineMap = new Map<string, number>();
  for (const item of applications) {
    if (item.createdAt < since) continue;
    const day = item.createdAt.toISOString().slice(0, 10);
    timelineMap.set(day, (timelineMap.get(day) ?? 0) + 1);
  }
  const matches = await db.jobMatch.findMany({ where: { userId }, select: { score: true } });
  const buckets = [0, 0, 0, 0, 0];
  for (const match of matches) buckets[Math.min(4, Math.floor(match.score / 20))] += 1;
  const statusCounts = new Map<string, number>();
  const industryCounts = new Map<string, number>();
  const locationCounts = new Map<string, number>();
  const sourceCounts = new Map<string, { jobs: number; applications: number }>();
  for (const item of applications) {
    statusCounts.set(item.status, (statusCounts.get(item.status) ?? 0) + 1);
    industryCounts.set(item.job.industry, (industryCounts.get(item.job.industry) ?? 0) + 1);
    locationCounts.set(item.job.location || "Unspecified", (locationCounts.get(item.job.location || "Unspecified") ?? 0) + 1);
    const source = sourceCounts.get(item.job.source) ?? { jobs: 0, applications: 0 };
    source.applications += 1;
    sourceCounts.set(item.job.source, source);
  }
  const jobs = await db.job.findMany({ select: { source: true, industry: true, location: true } });
  const jobIndustries = new Map<string, number>();
  const jobLocations = new Map<string, number>();
  for (const job of jobs) {
    jobIndustries.set(job.industry, (jobIndustries.get(job.industry) ?? 0) + 1);
    jobLocations.set(job.location || "Unspecified", (jobLocations.get(job.location || "Unspecified") ?? 0) + 1);
    const source = sourceCounts.get(job.source) ?? { jobs: 0, applications: 0 };
    source.jobs += 1;
    sourceCounts.set(job.source, source);
  }
  const events = await db.applicationEvent.findMany({
    where: { application: { userId } },
    orderBy: { createdAt: "desc" },
    take: 8,
    include: { application: { include: { job: true } } },
  });
  return {
    totals: {
      catalogJobs,
      relevant,
      shortlisted,
      prepared,
      platformConfirmed,
      userConfirmed,
      failed,
      interviews,
      offers,
      rejected,
      successRate: platformConfirmed === 0 ? 0 : Number((offers / platformConfirmed).toFixed(2)),
    },
    charts: {
      applicationsOverTime: [...timelineMap.entries()].map(([date, count]) => ({ date, count })),
      jobsByIndustry: topCounts(jobIndustries),
      jobsByLocation: topCounts(jobLocations),
      matchScores: ["0-19", "20-39", "40-59", "60-79", "80-100"].map((label, index) => ({ label, count: buckets[index] ?? 0 })),
      statuses: [...statusCounts.entries()].map(([status, count]) => ({ status, count })),
      sources: [...sourceCounts.entries()].map(([source, counts]) => ({ source, ...counts })),
    },
    activity: events.map((event) => ({
      at: event.createdAt,
      title: event.application.job.title,
      body: event.message,
      link: `/applications/${event.applicationId}`,
    })),
  };
}

function topCounts(counts: Map<string, number>) {
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, count]) => ({ label, count }));
}

export async function requireJob(jobId: string): Promise<Job> {
  const job = await getDb().job.findUnique({ where: { id: jobId } });
  if (!job) throw new HttpError(404, "JOB_MISSING", "That job was not found.");
  return job;
}

export async function ownedApplication(userId: string, applicationId: string) {
  const application = await getDb().application.findFirst({
    where: { id: applicationId, userId },
    include: { job: true, events: { orderBy: { createdAt: "desc" } } },
  });
  if (!application) throw new HttpError(404, "APPLICATION_MISSING", "That application was not found.");
  return application;
}

export function analysisOf(value: string): MatchAnalysis | null {
  const parsed = readObject(value);
  return Object.keys(parsed).length ? (parsed as unknown as MatchAnalysis) : null;
}

export { publicJob };
