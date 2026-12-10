import { Router } from "express";
import { z } from "zod";
import {
  applicationPatchSchema,
  parsedResumeSchema,
  sourceSchema,
} from "@hunto/shared";
import {
  forgotPassword,
  loginAccount,
  logoutAccount,
  publicUser,
  registerAccount,
  resendVerification,
  resetPassword,
  userFromToken,
  verifyEmail,
} from "./accounts";
import { getConfig } from "./config";
import { getDb } from "./db";
import { publicJob } from "./discover";
import { analyticsFor, ownedApplication, prepareApplication, requireJob, submitApplication, tailorForJob, writeAnswers, writeCoverLetter } from "./engine";
import { extractResumeText, readResumeUpload, readStoredFile, removeStoredFile, storeResumeFile } from "./files";
import { listUsage, providersConfigured, publicProvider, updateProvider } from "./gateway";
import { asyncRoute, HttpError, pageParams, parseBody, send } from "./http";
import { readObject } from "./json";
import { logEvent } from "./notify";
import { getPreferences, getProfileRecord, getSettings, parseProfile, profileResponse, savePreferences, saveProfile, saveSettings } from "./people";
import { enqueue } from "./queue";
import { encryptSecret } from "./security";
import { textToPdf } from "./pdf";
import { parseResumeText } from "@hunto/shared";
import { processQueue } from "./worker";

const api = Router();

api.get("/", (_req, res) => {
  send(res, { name: "HuntO", version: "v1" });
});

api.post("/auth/register", asyncRoute(async (req, res) => {
  send(res, await registerAccount(req.body), undefined, 201);
}));
api.post("/auth/login", asyncRoute(async (req, res) => {
  send(res, await loginAccount(req.body));
}));
api.post("/auth/forgot-password", asyncRoute(async (req, res) => {
  send(res, await forgotPassword(req.body));
}));
api.post("/auth/reset-password", asyncRoute(async (req, res) => {
  send(res, await resetPassword(req.body));
}));
api.post("/auth/verify-email", asyncRoute(async (req, res) => {
  send(res, await verifyEmail(req.body));
}));

api.use(asyncRoute(async (req, _res, next) => {
  const header = req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new HttpError(401, "UNAUTHORIZED", "Sign in to continue.");
  const user = await userFromToken(token);
  req.userId = user.id;
  req.role = user.role;
  next();
}));

function userId(req: { userId?: string }): string {
  if (!req.userId) throw new HttpError(401, "UNAUTHORIZED", "Sign in to continue.");
  return req.userId;
}

api.post("/auth/logout", asyncRoute(async (req, res) => {
  const header = req.header("authorization") ?? "";
  await logoutAccount(header.slice(7).trim());
  send(res, { loggedOut: true });
}));
api.get("/auth/me", asyncRoute(async (req, res) => {
  const user = await getDb().user.findUnique({ where: { id: userId(req) } });
  if (!user) throw new HttpError(401, "UNAUTHORIZED", "Sign in to continue.");
  send(res, publicUser(user));
}));
api.post("/auth/resend-verification", asyncRoute(async (req, res) => {
  send(res, await resendVerification(userId(req)));
}));

api.get("/profile", asyncRoute(async (req, res) => {
  const user = await getDb().user.findUnique({ where: { id: userId(req) } });
  send(res, profileResponse(await getProfileRecord(userId(req)), user?.email ?? ""));
}));
api.put("/profile", asyncRoute(async (req, res) => {
  const saved = await saveProfile(userId(req), parseProfile(req.body));
  const user = await getDb().user.findUnique({ where: { id: userId(req) } });
  send(res, profileResponse(saved, user?.email ?? ""));
}));
api.post("/onboarding/complete", asyncRoute(async (req, res) => {
  const profile = await getProfileRecord(userId(req));
  if (!profile.fullName.trim()) throw new HttpError(400, "ONBOARDING_INCOMPLETE", "Add your name before finishing onboarding.");
  const user = await getDb().user.update({ where: { id: userId(req) }, data: { onboardingCompleted: true } });
  send(res, publicUser(user));
}));

api.get("/preferences", asyncRoute(async (req, res) => {
  send(res, await getPreferences(userId(req)));
}));
api.put("/preferences", asyncRoute(async (req, res) => {
  send(res, await savePreferences(userId(req), req.body));
}));
api.get("/settings", asyncRoute(async (req, res) => {
  send(res, await getSettings(userId(req)));
}));
api.put("/settings", asyncRoute(async (req, res) => {
  send(res, await saveSettings(userId(req), req.body));
}));
api.delete("/settings/account", asyncRoute(async (req, res) => {
  const resumes = await getDb().resume.findMany({ where: { userId: userId(req) } });
  await Promise.all(resumes.map((resume) => removeStoredFile(resume.storagePath)));
  await getDb().user.delete({ where: { id: userId(req) } });
  send(res, { deleted: true });
}));

api.get("/resumes", asyncRoute(async (req, res) => {
  const resumes = await getDb().resume.findMany({ where: { userId: userId(req) }, orderBy: { createdAt: "desc" } });
  send(res, resumes.map(publicResume));
}));
api.post("/resumes", asyncRoute(async (req, res) => {
  const upload = await readResumeUpload(req);
  const text = await extractResumeText(upload.filename, upload.buffer);
  const parsed = parseResumeText(text);
  const ai = await providersConfigured();
  const existing = await getDb().resume.count({ where: { userId: userId(req) } });
  const resume = await getDb().resume.create({
    data: {
      userId: userId(req),
      filename: upload.filename,
      mimeType: upload.mimeType,
      storagePath: "",
      textContent: text,
      parsedJson: JSON.stringify(parsed),
      isPrimary: existing === 0,
      aiStatus: ai ? "queued" : "rules",
    },
  });
  const storagePath = await storeResumeFile(userId(req), resume.id, upload.filename, upload.buffer);
  const saved = await getDb().resume.update({ where: { id: resume.id }, data: { storagePath } });
  if (ai) await enqueue({ type: "extract_resume", userId: userId(req), payload: { resumeId: saved.id } });
  await kick();
  send(res, publicResume(saved), undefined, 201);
}));
api.get("/resumes/:id", asyncRoute(async (req, res) => {
  send(res, publicResume(await ownedResume(userId(req), String(req.params.id))));
}));
api.put("/resumes/:id", asyncRoute(async (req, res) => {
  const resume = await ownedResume(userId(req), String(req.params.id));
  const parsed = parsedResumeSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "VALIDATION", "Check the extracted resume.", parsed.error.flatten());
  const saved = await getDb().resume.update({ where: { id: resume.id }, data: { parsedJson: JSON.stringify(parsed.data), aiStatus: "reviewed" } });
  send(res, publicResume(saved));
}));
api.post("/resumes/:id/apply", asyncRoute(async (req, res) => {
  const resume = await ownedResume(userId(req), String(req.params.id));
  const parsed = parsedResumeSchema.parse(readObject(resume.parsedJson));
  const saved = await saveProfile(userId(req), parseProfile({
    fullName: parsed.fullName,
    phone: parsed.phone,
    location: parsed.location,
    linkedinUrl: parsed.linkedinUrl,
    githubUrl: parsed.githubUrl,
    portfolioUrl: parsed.portfolioUrl,
    designation: parsed.designation,
    totalExperienceYears: parsed.totalExperienceYears,
    summary: parsed.summary,
    achievements: parsed.achievements,
    softSkills: parsed.skills.filter((skill) => skill.category === "soft").map((skill) => skill.name),
    skills: parsed.skills,
    experiences: parsed.experiences.filter((item) => item.company && item.title),
    educations: parsed.educations.filter((item) => item.school),
    projects: parsed.projects.filter((item) => item.name),
    certifications: parsed.certifications.filter((item) => item.name),
  }));
  const user = await getDb().user.findUnique({ where: { id: userId(req) } });
  send(res, profileResponse(saved, user?.email ?? ""));
}));
api.get("/resumes/:id/file", asyncRoute(async (req, res) => {
  const resume = await ownedResume(userId(req), String(req.params.id));
  const file = await readStoredFile(resume.storagePath);
  res.setHeader("Content-Type", resume.mimeType || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${resume.filename.replace(/[^a-zA-Z0-9._-]+/g, "_")}"`);
  res.send(file);
}));
api.delete("/resumes/:id", asyncRoute(async (req, res) => {
  const resume = await ownedResume(userId(req), String(req.params.id));
  await removeStoredFile(resume.storagePath);
  await getDb().resume.delete({ where: { id: resume.id } });
  send(res, { deleted: true });
}));
api.post("/resumes/tailor", asyncRoute(async (req, res) => {
  const jobId = z.object({ jobId: z.string().min(1) }).parse(req.body).jobId;
  const result = await tailorForJob(userId(req), jobId);
  send(res, { id: result.version.id, label: result.version.label, text: result.text, content: result.tailored });
}));
api.get("/resume-versions", asyncRoute(async (req, res) => {
  const versions = await getDb().resumeVersion.findMany({ where: { userId: userId(req) }, orderBy: { createdAt: "desc" }, take: 50 });
  send(res, versions.map((version) => ({ id: version.id, label: version.label, jobId: version.jobId, createdAt: version.createdAt })));
}));
api.get("/cover-letters/:id", asyncRoute(async (req, res) => {
  const letter = await getDb().coverLetter.findFirst({ where: { id: String(req.params.id), userId: userId(req) } });
  if (!letter) throw new HttpError(404, "LETTER_MISSING", "That cover letter was not found.");
  send(res, { id: letter.id, jobId: letter.jobId, content: letter.content, origin: letter.origin, createdAt: letter.createdAt });
}));
api.get("/resume-versions/:id", asyncRoute(async (req, res) => {
  const version = await ownedVersion(userId(req), String(req.params.id));
  send(res, { id: version.id, label: version.label, jobId: version.jobId, text: version.contentText, content: readObject(version.contentJson), createdAt: version.createdAt });
}));
api.get("/resume-versions/:id/download", asyncRoute(async (req, res) => {
  const version = await ownedVersion(userId(req), String(req.params.id));
  if (req.query.format === "pdf") {
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "attachment; filename=\"hunto-resume.pdf\"");
    res.send(textToPdf(version.contentText));
    return;
  }
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=\"hunto-resume.txt\"");
  res.send(version.contentText);
}));

api.get("/sources", asyncRoute(async (req, res) => {
  const sources = await getDb().jobSource.findMany({
    where: { OR: [{ userId: null }, { userId: userId(req) }] },
    orderBy: { name: "asc" },
  });
  send(res, sources.map(publicSource));
}));
api.post("/sources", asyncRoute(async (req, res) => {
  const input = parseBody(sourceSchema, req.body);
  const config = { ...input.config };
  const apiKey = input.apiKey ?? (typeof config.apiKey === "string" ? config.apiKey : "");
  delete config.apiKey;
  const source = await getDb().jobSource.create({
    data: {
      userId: userId(req),
      kind: input.kind,
      name: input.name,
      enabled: input.enabled,
      configJson: JSON.stringify(config),
      secretEnc: apiKey ? encryptSecret(apiKey) : "",
    },
  });
  send(res, publicSource(source), undefined, 201);
}));
api.patch("/sources/:id", asyncRoute(async (req, res) => {
  const source = await editableSource(userId(req), req.role ?? "member", String(req.params.id));
  const input = parseBody(sourceSchema.partial(), req.body);
  const body = req.body && typeof req.body === "object" ? (req.body as Record<string, unknown>) : {};
  const config = body.config && typeof body.config === "object" ? { ...(body.config as Record<string, unknown>) } : readObject(source.configJson);
  const apiKey = input.apiKey;
  if ("apiKey" in config) delete config.apiKey;
  const saved = await getDb().jobSource.update({
    where: { id: source.id },
    data: {
      ...(input.name ? { name: input.name } : {}),
      ...(input.kind ? { kind: input.kind } : {}),
      ...(typeof input.enabled === "boolean" ? { enabled: input.enabled } : {}),
      ...(body.config ? { configJson: JSON.stringify(config) } : {}),
      ...(apiKey === undefined ? {} : { secretEnc: apiKey ? encryptSecret(apiKey) : "" }),
    },
  });
  send(res, publicSource(saved));
}));
api.delete("/sources/:id", asyncRoute(async (req, res) => {
  const source = await editableSource(userId(req), req.role ?? "member", String(req.params.id));
  await getDb().jobSource.delete({ where: { id: source.id } });
  send(res, { deleted: true });
}));
api.get("/sources/:id/logs", asyncRoute(async (req, res) => {
  const source = await visibleSource(userId(req), String(req.params.id));
  const logs = await getDb().scrapeLog.findMany({ where: { sourceId: source.id }, orderBy: { createdAt: "desc" }, take: 50 });
  send(res, logs);
}));

api.get("/jobs", asyncRoute(async (req, res) => {
  const page = pageParams(req.query);
  const query = typeof req.query.q === "string" ? req.query.q.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() : "";
  const where = {
    ...(typeof req.query.status === "string" ? { status: req.query.status } : {}),
    ...(typeof req.query.workMode === "string" ? { workMode: req.query.workMode } : {}),
    ...(typeof req.query.source === "string" ? { source: req.query.source } : {}),
    ...(typeof req.query.location === "string" && req.query.location ? { locationKey: { contains: req.query.location.toLowerCase() } } : {}),
    ...(query ? { OR: [{ titleKey: { contains: query } }, { companyKey: { contains: query } }, { locationKey: { contains: query } }] } : {}),
  };
  const [total, jobs] = await Promise.all([
    getDb().job.count({ where }),
    getDb().job.findMany({ where, orderBy: req.query.sort === "title" ? { title: "asc" } : { discoveredAt: "desc" }, skip: page.skip, take: page.pageSize }),
  ]);
  const matches = await getDb().jobMatch.findMany({ where: { userId: userId(req), jobId: { in: jobs.map((job) => job.id) } } });
  send(res, jobs.map((job) => publicJob(job, matches.find((match) => match.jobId === job.id) ?? null)), pageInfo(page, total));
}));
api.get("/jobs/compare", asyncRoute(async (req, res) => {
  const ids = String(req.query.ids ?? "").split(",").map((id) => id.trim()).filter(Boolean).slice(0, 3);
  const jobs = await getDb().job.findMany({ where: { id: { in: ids } } });
  const matches = await getDb().jobMatch.findMany({ where: { userId: userId(req), jobId: { in: ids } } });
  send(res, jobs.map((job) => publicJob(job, matches.find((match) => match.jobId === job.id) ?? null)));
}));
api.get("/jobs/:id", asyncRoute(async (req, res) => {
  const job = await requireJob(String(req.params.id));
  const match = await getDb().jobMatch.findUnique({ where: { userId_jobId: { userId: userId(req), jobId: job.id } } });
  const requirements = await getDb().jobRequirement.findMany({ where: { jobId: job.id } });
  send(res, { ...publicJob(job, match), requirements });
}));
api.post("/jobs/discover", asyncRoute(async (req, res) => {
  const sourceId = typeof req.body?.sourceId === "string" ? req.body.sourceId : undefined;
  if (sourceId) await visibleSource(userId(req), sourceId);
  const task = await enqueue({
    type: "discover_jobs",
    userId: userId(req),
    payload: { sourceId, userId: userId(req) },
  });
  await kick();
  send(res, { taskId: task.id, status: task.status }, undefined, 202);
}));

api.get("/matches", asyncRoute(async (req, res) => {
  const page = pageParams(req.query);
  const minimum = Number(req.query.minScore) || 1;
  const where = { userId: userId(req), score: { gte: minimum }, ...(req.query.status === "shortlisted" ? { status: "shortlisted" } : { status: { not: "dismissed" } }) };
  const [total, matches] = await Promise.all([
    getDb().jobMatch.count({ where }),
    getDb().jobMatch.findMany({ where, include: { job: true }, orderBy: { score: "desc" }, skip: page.skip, take: page.pageSize }),
  ]);
  send(res, matches.map((match) => publicJob(match.job, match)), pageInfo(page, total));
}));
api.post("/matches/run", asyncRoute(async (req, res) => {
  const task = await enqueue({ type: "match_user", userId: userId(req), payload: { userId: userId(req) } });
  await kick();
  send(res, { taskId: task.id, status: task.status }, undefined, 202);
}));
api.post("/matches/:id/shortlist", asyncRoute(async (req, res) => {
  const match = await ownedMatch(userId(req), String(req.params.id));
  await getDb().jobMatch.update({ where: { id: match.id }, data: { status: "shortlisted" } });
  const application = await getDb().application.upsert({
    where: { userId_jobId: { userId: userId(req), jobId: match.jobId } },
    create: { userId: userId(req), jobId: match.jobId, status: "shortlisted", mode: (await getPreferences(userId(req))).applicationMode, applicationUrl: match.job.applicationUrl },
    update: {},
  });
  if (application.status === "discovered") {
    await getDb().application.update({ where: { id: application.id }, data: { status: "shortlisted" } });
  }
  send(res, { matchId: match.id, applicationId: application.id, status: "shortlisted" });
}));
api.post("/matches/:id/dismiss", asyncRoute(async (req, res) => {
  const match = await ownedMatch(userId(req), String(req.params.id));
  await getDb().jobMatch.update({ where: { id: match.id }, data: { status: "dismissed" } });
  send(res, { status: "dismissed" });
}));

api.get("/applications", asyncRoute(async (req, res) => {
  const page = pageParams(req.query);
  const query = typeof req.query.q === "string" ? req.query.q.toLowerCase() : "";
  const applications = await getDb().application.findMany({
    where: { userId: userId(req), ...(typeof req.query.status === "string" ? { status: req.query.status } : {}) },
    include: { job: true },
    orderBy: { updatedAt: "desc" },
  });
  const filtered = query
    ? applications.filter((item) => `${item.job.title} ${item.job.company}`.toLowerCase().includes(query))
    : applications;
  const slice = filtered.slice(page.skip, page.skip + page.pageSize);
  send(res, slice.map(publicApplication), pageInfo(page, filtered.length));
}));
api.post("/applications", asyncRoute(async (req, res) => {
  const input = z.object({ jobId: z.string().min(1), mode: z.enum(["manual", "assisted", "automated"]).optional() }).parse(req.body);
  const job = await requireJob(input.jobId);
  const preferences = await getPreferences(userId(req));
  const application = await getDb().application.upsert({
    where: { userId_jobId: { userId: userId(req), jobId: job.id } },
    create: { userId: userId(req), jobId: job.id, status: "discovered", mode: input.mode ?? preferences.applicationMode, applicationUrl: job.applicationUrl },
    update: input.mode ? { mode: input.mode } : {},
    include: { job: true, events: true },
  });
  send(res, publicApplication(application), undefined, 201);
}));
api.get("/applications/:id", asyncRoute(async (req, res) => {
  send(res, publicApplication(await ownedApplication(userId(req), String(req.params.id))));
}));
api.patch("/applications/:id", asyncRoute(async (req, res) => {
  const application = await ownedApplication(userId(req), String(req.params.id));
  const input = parseBody(applicationPatchSchema, req.body);
  const markingApplied = input.status === "applied" && application.submissionStatus !== "platform_confirmed";
  const updated = await getDb().application.update({
    where: { id: application.id },
    data: {
      ...(input.status ? { status: input.status } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
      ...(input.mode ? { mode: input.mode } : {}),
      ...(input.followUpAt !== undefined ? { followUpAt: input.followUpAt ? new Date(input.followUpAt) : null } : {}),
      ...(markingApplied ? { submissionStatus: "user_confirmed", appliedAt: application.appliedAt ?? new Date() } : {}),
    },
    include: { job: true, events: { orderBy: { createdAt: "desc" } } },
  });
  if (input.status) await logEvent(application.id, "status", `Status set to ${input.status}.`);
  send(res, publicApplication(updated));
}));
api.post("/applications/:id/prepare", asyncRoute(async (req, res) => {
  send(res, publicApplication(await prepareApplication(userId(req), String(req.params.id))));
}));
api.post("/applications/:id/submit", asyncRoute(async (req, res) => {
  send(res, await submitApplication(userId(req), String(req.params.id), "user"));
}));

api.post("/ai/cover-letter", asyncRoute(async (req, res) => {
  const jobId = z.object({ jobId: z.string().min(1) }).parse(req.body).jobId;
  const letter = await writeCoverLetter(userId(req), jobId);
  await kick();
  send(res, letter);
}));
api.post("/ai/answers", asyncRoute(async (req, res) => {
  const jobId = z.object({ jobId: z.string().min(1) }).parse(req.body).jobId;
  send(res, await writeAnswers(userId(req), jobId));
}));
api.get("/ai/answers", asyncRoute(async (req, res) => {
  const answers = await getDb().applicationAnswer.findMany({
    where: { userId: userId(req), ...(typeof req.query.jobId === "string" ? { jobId: req.query.jobId } : {}) },
    orderBy: { updatedAt: "desc" },
  });
  send(res, answers);
}));
api.put("/ai/answers/:id", asyncRoute(async (req, res) => {
  const answer = await getDb().applicationAnswer.findFirst({ where: { id: String(req.params.id), userId: userId(req) } });
  if (!answer) throw new HttpError(404, "ANSWER_MISSING", "That answer was not found.");
  const text = z.object({ answer: z.string().max(5000) }).parse(req.body).answer;
  send(res, await getDb().applicationAnswer.update({ where: { id: answer.id }, data: { answer: text } }));
}));
api.get("/ai/providers", asyncRoute(async (req, res) => {
  const providers = await getDb().llmProvider.findMany({ orderBy: { priority: "asc" } });
  send(res, providers.map((provider) => publicProvider(provider, req.role ?? "member")));
}));
api.put("/ai/providers/:name", asyncRoute(async (req, res) => {
  send(res, await updateProvider(req.role ?? "member", String(req.params.name), req.body));
}));
api.get("/ai/usage", asyncRoute(async (req, res) => {
  if (req.role !== "owner") throw new HttpError(403, "FORBIDDEN", "Only the instance owner can view model usage.");
  send(res, await listUsage());
}));
api.get("/ai/tasks/:id", asyncRoute(async (req, res) => {
  const task = await getDb().aiTask.findFirst({ where: { id: String(req.params.id), OR: [{ userId: userId(req) }, { userId: null }] } });
  if (!task || (task.userId && task.userId !== userId(req))) throw new HttpError(404, "TASK_MISSING", "That task was not found.");
  send(res, { id: task.id, type: task.type, status: task.status, attempts: task.attempts, lastError: task.lastError, result: readObject(task.resultJson) });
}));

api.get("/analytics", asyncRoute(async (req, res) => {
  send(res, await analyticsFor(userId(req)));
}));
api.get("/notifications", asyncRoute(async (req, res) => {
  const notifications = await getDb().notification.findMany({ where: { userId: userId(req) }, orderBy: { createdAt: "desc" }, take: 50 });
  send(res, notifications);
}));
api.post("/notifications/read-all", asyncRoute(async (req, res) => {
  await getDb().notification.updateMany({ where: { userId: userId(req), read: false }, data: { read: true } });
  send(res, { read: true });
}));
api.post("/notifications/:id/read", asyncRoute(async (req, res) => {
  const notification = await getDb().notification.findFirst({ where: { id: String(req.params.id), userId: userId(req) } });
  if (!notification) throw new HttpError(404, "NOTIFICATION_MISSING", "That notification was not found.");
  send(res, await getDb().notification.update({ where: { id: notification.id }, data: { read: true } }));
}));
api.get("/system", asyncRoute(async (req, res) => {
  await getDb().$queryRaw`SELECT 1`;
  const providers = await getDb().llmProvider.count({ where: { enabled: true, NOT: { secretEnc: "" } } });
  send(res, {
    database: "ok",
    worker: getConfig().workerEnabled,
    liveApply: getConfig().allowLiveApply,
    llmProviders: providers,
    role: req.role,
  });
}));

export const apiRouter = api;

async function kick(): Promise<void> {
  if (getConfig().inlineWorker) await processQueue(20);
  else void processQueue(4);
}

function pageInfo(page: { page: number; pageSize: number }, total: number) {
  return { page: page.page, pageSize: page.pageSize, total };
}

function publicResume(resume: { id: string; filename: string; mimeType: string; textContent: string; parsedJson: string; isPrimary: boolean; aiStatus: string; createdAt: Date; updatedAt: Date }) {
  return {
    id: resume.id,
    filename: resume.filename,
    mimeType: resume.mimeType,
    text: resume.textContent,
    parsed: readObject(resume.parsedJson),
    isPrimary: resume.isPrimary,
    aiStatus: resume.aiStatus,
    createdAt: resume.createdAt,
    updatedAt: resume.updatedAt,
  };
}

function publicSource(source: { id: string; userId: string | null; kind: string; name: string; configJson: string; secretEnc: string; enabled: boolean; lastRunAt: Date | null; lastStatus: string; lastError: string }) {
  const config = readObject(source.configJson);
  delete config.apiKey;
  return {
    id: source.id,
    kind: source.kind,
    name: source.name,
    config,
    enabled: source.enabled,
    shared: source.userId === null,
    hasSecret: Boolean(source.secretEnc),
    lastRunAt: source.lastRunAt,
    lastStatus: source.lastStatus,
    lastError: source.lastError,
  };
}

function publicApplication(application: { id: string; jobId: string; status: string; mode: string; resumeVersionId: string; coverLetterId: string; answersJson: string; applicationUrl: string; submissionStatus: string; submissionReference: string; notes: string; followUpAt: Date | null; appliedAt: Date | null; createdAt: Date; updatedAt: Date; job: Parameters<typeof publicJob>[0]; events?: { id: string; type: string; message: string; createdAt: Date }[] }) {
  return {
    id: application.id,
    jobId: application.jobId,
    job: publicJob(application.job),
    status: application.status,
    mode: application.mode,
    resumeVersionId: application.resumeVersionId,
    coverLetterId: application.coverLetterId,
    answers: readJsonArray(application.answersJson),
    applicationUrl: application.applicationUrl,
    submissionStatus: application.submissionStatus,
    submissionReference: application.submissionReference,
    notes: application.notes,
    followUpAt: application.followUpAt,
    appliedAt: application.appliedAt,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
    events: application.events ?? [],
  };
}

async function ownedResume(userId: string, id: string) {
  const resume = await getDb().resume.findFirst({ where: { id, userId } });
  if (!resume) throw new HttpError(404, "RESUME_MISSING", "That resume was not found.");
  return resume;
}

async function ownedVersion(userId: string, id: string) {
  const version = await getDb().resumeVersion.findFirst({ where: { id, userId } });
  if (!version) throw new HttpError(404, "VERSION_MISSING", "That resume version was not found.");
  return version;
}

async function visibleSource(userId: string, id: string) {
  const source = await getDb().jobSource.findFirst({ where: { id, OR: [{ userId: null }, { userId }] } });
  if (!source) throw new HttpError(404, "SOURCE_MISSING", "That job source was not found.");
  return source;
}

async function editableSource(userId: string, role: string, id: string) {
  const source = await visibleSource(userId, id);
  if (source.userId === null && role !== "owner") throw new HttpError(403, "FORBIDDEN", "Only the instance owner can change shared sources.");
  if (source.userId && source.userId !== userId) throw new HttpError(403, "FORBIDDEN", "You cannot change that source.");
  return source;
}

async function ownedMatch(userId: string, id: string) {
  const match = await getDb().jobMatch.findFirst({ where: { id, userId }, include: { job: true } });
  if (!match) throw new HttpError(404, "MATCH_MISSING", "That match was not found.");
  return match;
}

api.use((_req, res) => {
  res.status(404).json({ ok: false, error: { code: "NOT_FOUND", message: "That endpoint does not exist." } });
});

function readJsonArray(value: string): unknown[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
