import type { AiTask } from "@prisma/client";
import { getConfig } from "./config";
import { getDb } from "./db";
import { notifyAboutDiscovery, runDiscovery } from "./discover";
import { autoApply, enhanceResume, matchUser, polishQueuedLetter } from "./engine";
import { readObject } from "./json";
import { logEvent, notify } from "./notify";
import { enqueue } from "./queue";
import { safeError } from "./security";

let timer: NodeJS.Timeout | null = null;
let stopped = false;
let active = false;

export function startWorker(): void {
  if (timer || stopped) return;
  timer = setInterval(() => void processQueue(8), 5000);
  void processQueue(8);
}

export function stopWorker(): void {
  stopped = true;
  if (timer) clearInterval(timer);
  timer = null;
}

export async function processQueue(limit = 5): Promise<void> {
  if (active || stopped) return;
  active = true;
  try {
    await releaseStaleLocks();
    await enqueueScheduledDiscovery();
    await remindFollowUps();
    for (let index = 0; index < limit; index += 1) {
      const processed = await processOne();
      if (!processed) break;
    }
  } finally {
    active = false;
  }
}

async function releaseStaleLocks(): Promise<void> {
  const cutoff = new Date(Date.now() - 10 * 60 * 1000);
  await getDb().aiTask.updateMany({
    where: { status: "running", lockedAt: { lt: cutoff } },
    data: { status: "queued", lockedAt: null },
  });
}

async function enqueueScheduledDiscovery(): Promise<void> {
  const config = getConfig();
  const bucket = Math.floor(Date.now() / config.scrapeIntervalMs);
  await enqueue({ type: "discover_jobs", payload: {}, idempotencyKey: `discover:all:${bucket}` });
}

async function processOne(): Promise<boolean> {
  const db = getDb();
  const task = await db.aiTask.findFirst({
    where: { status: "queued", runAfter: { lte: new Date() } },
    orderBy: { createdAt: "asc" },
  });
  if (!task) return false;
  const locked = await db.aiTask.updateMany({
    where: { id: task.id, status: "queued" },
    data: { status: "running", lockedAt: new Date(), attempts: { increment: 1 } },
  });
  if (locked.count !== 1) return false;
  try {
    const result = await handleTask(task);
    await db.aiTask.update({ where: { id: task.id }, data: { status: "completed", resultJson: JSON.stringify(result ?? {}), lockedAt: null } });
  } catch (error) {
    const attempts = task.attempts + 1;
    const finalFailure = attempts >= task.maxAttempts;
    await db.aiTask.update({
      where: { id: task.id },
      data: finalFailure
        ? { status: "failed", lastError: safeError(error), lockedAt: null }
        : { status: "queued", lastError: safeError(error), lockedAt: null, runAfter: new Date(Date.now() + Math.min(60_000 * 2 ** attempts, 30 * 60_000)) },
    });
    if (finalFailure && task.type === "extract_resume") {
      const payload = readObject(task.payloadJson);
      if (typeof payload.resumeId === "string") {
        await db.resume.update({ where: { id: payload.resumeId }, data: { aiStatus: "failed" } }).catch(() => undefined);
      }
    }
  }
  return true;
}

async function handleTask(task: AiTask): Promise<unknown> {
  const payload = readObject(task.payloadJson);
  if (task.type === "discover_jobs") {
    const result = await runDiscovery({
      sourceId: typeof payload.sourceId === "string" ? payload.sourceId : undefined,
      userId: task.userId ?? undefined,
    });
    if (task.userId) await notifyAboutDiscovery(task.userId, result.created);
    const users = task.userId
      ? [{ id: task.userId }]
      : await getDb().user.findMany({ select: { id: true } });
    for (const user of users) {
      await enqueue({ type: "match_user", userId: user.id, payload: { userId: user.id } });
    }
    return result;
  }
  if (task.type === "match_user" && typeof payload.userId === "string") return { scored: await matchUser(payload.userId) };
  if (task.type === "extract_resume" && typeof payload.resumeId === "string" && task.userId) {
    await enhanceResume(payload.resumeId, task.userId);
    return { resumeId: payload.resumeId };
  }
  if (task.type === "polish_cover_letter" && typeof payload.coverLetterId === "string" && typeof payload.baseline === "string") {
    await polishQueuedLetter(payload.coverLetterId, payload.baseline);
    return { coverLetterId: payload.coverLetterId };
  }
  if (task.type === "auto_apply" && typeof payload.userId === "string") return { sent: await autoApply(payload.userId) };
  return { ignored: task.type };
}

async function remindFollowUps(): Promise<void> {
  const now = new Date();
  const due = await getDb().application.findMany({
    where: { followUpAt: { lte: now }, status: { notIn: ["withdrawn", "closed", "rejected"] } },
    include: { job: true },
    take: 20,
  });
  for (const application of due) {
    const recent = await getDb().applicationEvent.findFirst({
      where: { applicationId: application.id, type: "follow_up", createdAt: { gte: new Date(Date.now() - 20 * 60 * 60 * 1000) } },
    });
    if (recent) continue;
    await logEvent(application.id, "follow_up", "A follow-up date for this application is due.");
    await notify(application.userId, {
      type: "follow_up",
      title: "Follow up",
      body: `${application.job.title} at ${application.job.company} is ready for a follow-up.`,
      link: `/applications/${application.id}`,
    });
    if (application.job.status !== "active" && ["shortlisted", "ready_to_apply", "pending_review"].includes(application.status)) {
      await getDb().application.update({ where: { id: application.id }, data: { status: "closed" } });
      await notify(application.userId, {
        type: "job_closed",
        title: "Opportunity closed",
        body: `${application.job.title} is no longer active.`,
        link: `/jobs/${application.jobId}`,
      });
    }
  }
}
