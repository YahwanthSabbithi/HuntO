import type { Job, JobSource } from "@prisma/client";
import {
  SOURCE_KINDS,
  duplicateReason,
  fromArbeitnow,
  fromAshby,
  fromGreenhouse,
  fromJsonLd,
  fromLever,
  fromManual,
  fromRemoteOk,
  publicHttpUrl,
  robotsAllows,
  robotsCrawlDelaySeconds,
  type JobDraft,
  type JobIdentity,
  type SourceKind,
} from "@hunto/shared";
import { getConfig } from "./config";
import { getDb } from "./db";
import { HttpError } from "./http";
import { readObject, readStringArray } from "./json";
import { notify } from "./notify";

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function ensureDefaultSources(): Promise<void> {
  const count = await getDb().jobSource.count({ where: { userId: null } });
  if (count > 0) return;
  await getDb().jobSource.createMany({
    data: [
      { kind: "remoteok", name: "Remote OK", enabled: true, configJson: "{}" },
      { kind: "arbeitnow", name: "Arbeitnow", enabled: true, configJson: "{}" },
    ],
  });
}

export async function runDiscovery(options: { sourceId?: string; userId?: string } = {}): Promise<{ found: number; created: number }> {
  const db = getDb();
  const sources = await db.jobSource.findMany({
    where: {
      enabled: true,
      ...(options.sourceId ? { id: options.sourceId } : {}),
      ...(options.userId ? { OR: [{ userId: null }, { userId: options.userId }] } : {}),
    },
  });
  if (options.sourceId && sources.length === 0) {
    throw new HttpError(404, "SOURCE_MISSING", "That job source is not available.");
  }
  let found = 0;
  let created = 0;
  for (const source of sources) {
    const started = new Date();
    try {
      const drafts = (await fetchSource(source)).slice(0, 80);
      found += drafts.length;
      const seen: string[] = [];
      let sourceCreated = 0;
      for (const draft of drafts) {
        const result = await upsertJob(source.id, draft, started);
        seen.push(result.id);
        if (result.created) sourceCreated += 1;
      }
      created += sourceCreated;
      await expireStale(source, seen, started);
      await db.jobSource.update({
        where: { id: source.id },
        data: { lastRunAt: started, lastStatus: "ok", lastError: "" },
      });
      await db.scrapeLog.create({
        data: { sourceId: source.id, status: "ok", message: "Discovery finished.", jobsFound: drafts.length, jobsCreated: sourceCreated },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Discovery failed";
      await db.jobSource.update({
        where: { id: source.id },
        data: { lastRunAt: started, lastStatus: "error", lastError: message.slice(0, 300) },
      });
      await db.scrapeLog.create({
        data: { sourceId: source.id, status: "error", message: message.slice(0, 300), jobsFound: 0, jobsCreated: 0 },
      });
    }
    await delay(400);
  }
  return { found, created };
}

async function fetchSource(source: JobSource, fetchImpl: typeof fetch = fetch): Promise<JobDraft[]> {
  const config = readObject(source.configJson);
  const kind = source.kind as SourceKind;
  if (!(kind in SOURCE_KINDS)) throw new Error(`Unsupported source kind ${source.kind}`);
  if (kind === "json") {
    const jobs = Array.isArray(config.jobs) ? config.jobs : [];
    return jobs.map((job) => fromManual(job, source.name)).filter((job): job is JobDraft => job !== null);
  }
  if (kind === "greenhouse") return mapList(await getJson(boardUrl("https://boards-api.greenhouse.io/v1/boards", config.board, "/jobs?content=true"), fetchImpl), "jobs", (job) => fromGreenhouse(String(config.board), job));
  if (kind === "lever") return mapList(await getJson(`https://api.lever.co/v0/postings/${token(config.site)}?mode=json`, fetchImpl), "", (job) => fromLever(String(config.site), job));
  if (kind === "ashby") return mapList(await getJson(`https://api.ashbyhq.com/posting-api/job-board/${token(config.board)}`, fetchImpl), "jobs", (job) => fromAshby(String(config.board), job));
  if (kind === "remoteok") return mapList(await getJson("https://remoteok.com/api", fetchImpl), "", (job) => fromRemoteOk(job));
  if (kind === "arbeitnow") return mapList(await getJson("https://www.arbeitnow.com/api/job-board-api", fetchImpl), "data", (job) => fromArbeitnow(job));
  return fetchJsonLd(String(config.url ?? ""), fetchImpl);
}

function token(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error("Add a public board token that uses only letters, numbers, dashes, or underscores.");
  return text;
}

function boardUrl(prefix: string, board: unknown, suffix: string): string {
  return `${prefix}/${token(board)}${suffix}`;
}

function mapList(payload: unknown, key: string, map: (value: unknown) => JobDraft | null): JobDraft[] {
  const list = Array.isArray(payload) ? payload : key && payload && typeof payload === "object" ? (payload as Record<string, unknown>)[key] : [];
  return (Array.isArray(list) ? list : []).map(map).filter((job): job is JobDraft => job !== null);
}

async function getJson(url: string, fetchImpl: typeof fetch): Promise<unknown> {
  let last = "Request failed";
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await fetchImpl(url, {
      headers: { accept: "application/json", "user-agent": getConfig().userAgent },
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 401 || response.status === 403) throw new Error(`Access denied (${response.status}). HuntO will not retry with a different identity.`);
    if (response.status === 429 || response.status >= 500) {
      const retryAfter = Number(response.headers.get("retry-after"));
      await delay(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 400 * 2 ** attempt, 8000));
      last = `HTTP ${response.status}`;
      continue;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > 5_000_000) throw new Error("Source response was too large.");
    return JSON.parse(text) as unknown;
  }
  throw new Error(last);
}

async function fetchJsonLd(pageUrl: string, fetchImpl: typeof fetch): Promise<JobDraft[]> {
  const target = publicHttpUrl(pageUrl);
  if (!target.ok) throw new Error(target.reason);
  const robotsUrl = `${target.url.origin}/robots.txt`;
  const robots = await fetchImpl(robotsUrl, { headers: { "user-agent": getConfig().userAgent }, signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (robots?.ok) {
    const text = await robots.text();
    if (!robotsAllows(text, target.url.pathname || "/")) throw new Error("robots.txt disallows this page.");
    const crawlDelay = robotsCrawlDelaySeconds(text);
    if (crawlDelay) await delay(crawlDelay * 1000);
  }
  const response = await fetchImpl(target.url, { headers: { accept: "text/html", "user-agent": getConfig().userAgent }, signal: AbortSignal.timeout(20000) });
  if (response.status === 401 || response.status === 403) throw new Error("Access denied. HuntO will not bypass the site's controls.");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const finalUrl = publicHttpUrl(response.url || pageUrl);
  if (!finalUrl.ok) throw new Error(finalUrl.reason);
  const html = await response.text();
  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1] ?? "");
  const drafts = blocks.flatMap((block) => {
    try {
      return fromJsonLd(JSON.parse(block), finalUrl.url.toString());
    } catch {
      return [];
    }
  });
  if (drafts.length === 0 && /recaptcha|hcaptcha|cf-challenge/i.test(html)) {
    throw new Error("The page is protected. HuntO did not try to solve a challenge.");
  }
  if (drafts.length === 0) throw new Error("No public JobPosting data was found on that page.");
  return drafts;
}

async function upsertJob(sourceId: string, draft: JobDraft, seenAt: Date): Promise<{ id: string; created: boolean }> {
  const db = getDb();
  const identity = toIdentity(draft);
  let existing: Job | null = null;
  if (draft.sourceJobId) {
    existing = await db.job.findFirst({ where: { source: draft.source, sourceJobId: draft.sourceJobId } });
  }
  if (!existing && draft.canonicalUrl) existing = await db.job.findFirst({ where: { canonicalUrl: draft.canonicalUrl } });
  if (!existing) existing = await db.job.findFirst({ where: { fingerprint: draft.fingerprint } });
  if (!existing) {
    const candidates = await db.job.findMany({ where: { companyKey: draft.companyKey }, take: 40 });
    existing = candidates.find((job) => duplicateReason(jobIdentity(job), identity)) ?? null;
  }
  if (existing) {
    const previousMeta = readObject(existing.applyMetaJson);
    await db.job.update({
      where: { id: existing.id },
      data: {
        ...draftData(draft, existing.sourceId ?? sourceId, seenAt),
        description: draft.description || existing.description,
        discoveredAt: existing.discoveredAt,
        applyMetaJson: JSON.stringify({ ...previousMeta, ...draft.applyMeta }),
        status: draft.status === "closed" ? "closed" : "active",
      },
    });
    await replaceRequirements(existing.id, draft);
    return { id: existing.id, created: false };
  }
  const created = await db.job.create({
    data: { ...draftData(draft, sourceId, seenAt), applyMetaJson: JSON.stringify(draft.applyMeta) },
  });
  await replaceRequirements(created.id, draft);
  return { id: created.id, created: true };
}

function draftData(draft: JobDraft, sourceId: string, seenAt: Date) {
  return {
    sourceId,
    source: draft.source,
    sourceJobId: draft.sourceJobId,
    title: draft.title,
    company: draft.company,
    companyKey: draft.companyKey,
    titleKey: draft.titleKey,
    description: draft.description,
    responsibilitiesJson: JSON.stringify(draft.responsibilities),
    requiredSkillsJson: JSON.stringify(draft.requiredSkills),
    preferredSkillsJson: JSON.stringify(draft.preferredSkills),
    experienceText: draft.experienceText,
    location: draft.location,
    locationKey: draft.locationKey,
    salaryText: draft.salaryText,
    salaryMin: draft.salaryMin,
    salaryMax: draft.salaryMax,
    employmentType: draft.employmentType,
    workMode: draft.workMode,
    originalUrl: draft.originalUrl,
    applicationUrl: draft.applicationUrl,
    canonicalUrl: draft.canonicalUrl,
    fingerprint: draft.fingerprint,
    industry: draft.industry,
    postedAt: draft.postedAt ? new Date(draft.postedAt) : null,
    lastSeenAt: seenAt,
    status: draft.status,
  };
}

async function replaceRequirements(jobId: string, draft: JobDraft): Promise<void> {
  const db = getDb();
  await db.jobRequirement.deleteMany({ where: { jobId } });
  const rows = [
    ...draft.requiredSkills.map((skill) => ({ jobId, kind: "mandatory", text: skill, skill })),
    ...draft.preferredSkills.map((skill) => ({ jobId, kind: "preferred", text: skill, skill })),
    ...draft.responsibilities.map((text) => ({ jobId, kind: "responsibility", text, skill: "" })),
  ];
  if (rows.length) await db.jobRequirement.createMany({ data: rows });
}

async function expireStale(source: JobSource, seenIds: string[], started: Date): Promise<void> {
  const kind = source.kind as SourceKind;
  if (SOURCE_KINDS[kind]?.fullSnapshot && seenIds.length) {
    await getDb().job.updateMany({
      where: { sourceId: source.id, status: "active", id: { notIn: seenIds } },
      data: { status: "expired" },
    });
    return;
  }
  const cutoff = new Date(started.getTime() - 21 * 24 * 60 * 60 * 1000);
  await getDb().job.updateMany({
    where: { sourceId: source.id, status: "active", lastSeenAt: { lt: cutoff } },
    data: { status: "expired" },
  });
}

function toIdentity(draft: JobDraft): JobIdentity {
  return {
    source: draft.source,
    sourceJobId: draft.sourceJobId,
    canonicalUrl: draft.canonicalUrl,
    fingerprint: draft.fingerprint,
    companyKey: draft.companyKey,
    title: draft.title,
    locationKey: draft.locationKey,
    workMode: draft.workMode,
  };
}

function jobIdentity(job: Job): JobIdentity {
  return {
    source: job.source,
    sourceJobId: job.sourceJobId,
    canonicalUrl: job.canonicalUrl,
    fingerprint: job.fingerprint,
    companyKey: job.companyKey,
    title: job.title,
    locationKey: job.locationKey,
    workMode: job.workMode,
  };
}

export function publicJob(job: Job, match?: { id: string; score: number; status: string; analysisJson: string } | null) {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    description: job.description,
    responsibilities: readStringArray(job.responsibilitiesJson),
    requiredSkills: readStringArray(job.requiredSkillsJson),
    preferredSkills: readStringArray(job.preferredSkillsJson),
    experienceText: job.experienceText,
    location: job.location,
    salaryText: job.salaryText,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    employmentType: job.employmentType,
    workMode: job.workMode,
    source: job.source,
    originalUrl: job.originalUrl,
    applicationUrl: job.applicationUrl,
    postedAt: job.postedAt,
    discoveredAt: job.discoveredAt,
    lastSeenAt: job.lastSeenAt,
    status: job.status,
    industry: job.industry,
    match: match
      ? { id: match.id, score: match.score, status: match.status, analysis: readObject(match.analysisJson) }
      : null,
  };
}

export async function notifyAboutDiscovery(userId: string, created: number): Promise<void> {
  if (created <= 0) return;
  await notify(userId, {
    type: "jobs_discovered",
    title: "New jobs discovered",
    body: `${created} new job${created === 1 ? "" : "s"} were added to the catalog.`,
    link: "/jobs",
  });
}
