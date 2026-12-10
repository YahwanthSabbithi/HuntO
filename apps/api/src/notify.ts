import { getDb } from "./db";

export async function notify(userId: string, input: { type: string; title: string; body: string; link?: string }): Promise<void> {
  await getDb().notification.create({
    data: { userId, type: input.type, title: input.title, body: input.body, link: input.link ?? "" },
  });
}

export async function logEvent(applicationId: string, type: string, message: string, payload?: unknown): Promise<void> {
  await getDb().applicationEvent.create({
    data: { applicationId, type, message, payloadJson: JSON.stringify(payload ?? {}) },
  });
}
