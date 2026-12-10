import { getDb } from "./db";

export async function enqueue(input: {
  type: string;
  payload?: unknown;
  userId?: string | null;
  idempotencyKey?: string;
  maxAttempts?: number;
}) {
  const db = getDb();
  if (input.idempotencyKey) {
    const existing = await db.aiTask.findFirst({
      where: { idempotencyKey: input.idempotencyKey, status: { in: ["queued", "running", "completed"] } },
    });
    if (existing) return existing;
  }
  return db.aiTask.create({
    data: {
      type: input.type,
      payloadJson: JSON.stringify(input.payload ?? {}),
      userId: input.userId ?? null,
      idempotencyKey: input.idempotencyKey ?? "",
      maxAttempts: input.maxAttempts ?? 5,
    },
  });
}
