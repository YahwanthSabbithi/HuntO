import type { User } from "@prisma/client";
import { forgotSchema, loginSchema, registerSchema, resetSchema, verifySchema } from "@hunto/shared";
import { getConfig } from "./config";
import { getDb } from "./db";
import { HttpError } from "./http";
import { sendMail } from "./mailer";
import { hashPassword, hashSecret, newSecret, verifyPassword } from "./security";

const attempts = new Map<string, { count: number; resetAt: number }>();

function parseInput<T>(schema: { safeParse(data: unknown): { success: true; data: T } | { success: false; error: { flatten(): unknown } } }, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "VALIDATION", "Check the submitted fields.", parsed.error.flatten());
  return parsed.data;
}

function assertLoginAllowed(email: string): void {
  const now = Date.now();
  const current = attempts.get(email);
  if (!current || current.resetAt < now) {
    attempts.set(email, { count: 1, resetAt: now + 15 * 60 * 1000 });
    return;
  }
  if (current.count >= 10) throw new HttpError(429, "RATE_LIMIT", "Too many sign-in attempts. Try again later.");
  current.count += 1;
}

export function publicUser(user: User) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: user.emailVerified,
    onboardingCompleted: user.onboardingCompleted,
  };
}

async function issueSession(userId: string): Promise<string> {
  const secret = newSecret();
  const config = getConfig();
  await getDb().session.create({
    data: {
      userId,
      tokenHash: secret.hash,
      expiresAt: new Date(Date.now() + config.sessionDays * 24 * 60 * 60 * 1000),
    },
  });
  return secret.raw;
}

export async function registerAccount(body: unknown) {
  const input = parseInput(registerSchema, body);
  const db = getDb();
  const email = input.email.toLowerCase();
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) throw new HttpError(409, "EMAIL_IN_USE", "An account with that email already exists.");
  const users = await db.user.count();
  const verification = newSecret();
  const user = await db.user.create({
    data: {
      email,
      name: input.name,
      role: users === 0 ? "owner" : "member",
      passwordHash: await hashPassword(input.password),
      verificationTokenHash: verification.hash,
      verificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      profile: { create: { fullName: input.name } },
      preferences: { create: {} },
      settings: { create: {} },
    },
  });
  const verificationUrl = `${getConfig().webOrigin}/verify-email?token=${verification.raw}`;
  const delivered = await sendMail(
    user.email,
    "Verify your HuntO email",
    `Confirm your email by opening this link:\n${verificationUrl}\n\nThe link expires in 24 hours.`,
  );
  const token = await issueSession(user.id);
  return {
    token,
    user: publicUser(user),
    delivered,
    ...(getConfig().isProduction ? {} : { verificationUrl }),
  };
}

export async function loginAccount(body: unknown) {
  const input = parseInput(loginSchema, body);
  const email = input.email.toLowerCase();
  assertLoginAllowed(email);
  const user = await getDb().user.findUnique({ where: { email } });
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw new HttpError(401, "INVALID_LOGIN", "Invalid email or password.");
  }
  attempts.delete(email);
  return { token: await issueSession(user.id), user: publicUser(user) };
}

export async function logoutAccount(token: string): Promise<void> {
  await getDb().session.deleteMany({ where: { tokenHash: hashSecret(token) } });
}

export async function userFromToken(token: string): Promise<User> {
  const session = await getDb().session.findUnique({
    where: { tokenHash: hashSecret(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt.getTime() < Date.now()) {
    throw new HttpError(401, "UNAUTHORIZED", "Sign in to continue.");
  }
  return session.user;
}

export async function forgotPassword(body: unknown) {
  const input = parseInput(forgotSchema, body);
  const user = await getDb().user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (!user) return { delivered: "accepted" as const };
  const secret = newSecret();
  await getDb().user.update({
    where: { id: user.id },
    data: { resetTokenHash: secret.hash, resetExpiresAt: new Date(Date.now() + 60 * 60 * 1000) },
  });
  const resetUrl = `${getConfig().webOrigin}/reset-password?token=${secret.raw}`;
  const delivered = await sendMail(user.email, "Reset your HuntO password", `Reset your password:\n${resetUrl}\n\nThis link expires in one hour.`);
  return getConfig().isProduction ? { delivered } : { delivered, resetUrl };
}

export async function resetPassword(body: unknown) {
  const input = parseInput(resetSchema, body);
  const user = await getDb().user.findFirst({ where: { resetTokenHash: hashSecret(input.token) } });
  if (!user || !user.resetExpiresAt || user.resetExpiresAt.getTime() < Date.now()) {
    throw new HttpError(400, "INVALID_TOKEN", "That reset link is invalid or expired.");
  }
  await getDb().user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(input.password),
      resetTokenHash: "",
      resetExpiresAt: null,
    },
  });
  await getDb().session.deleteMany({ where: { userId: user.id } });
  return { reset: true };
}

export async function verifyEmail(body: unknown) {
  const input = parseInput(verifySchema, body);
  const user = await getDb().user.findFirst({ where: { verificationTokenHash: hashSecret(input.token) } });
  if (!user || !user.verificationExpiresAt || user.verificationExpiresAt.getTime() < Date.now()) {
    throw new HttpError(400, "INVALID_TOKEN", "That verification link is invalid or expired.");
  }
  const updated = await getDb().user.update({
    where: { id: user.id },
    data: { emailVerified: true, verificationTokenHash: "", verificationExpiresAt: null },
  });
  return publicUser(updated);
}

export async function resendVerification(userId: string) {
  const user = await getDb().user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(401, "UNAUTHORIZED", "Sign in to continue.");
  if (user.emailVerified) return { delivered: "already_verified" as const };
  const secret = newSecret();
  await getDb().user.update({
    where: { id: user.id },
    data: {
      verificationTokenHash: secret.hash,
      verificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  const verificationUrl = `${getConfig().webOrigin}/verify-email?token=${secret.raw}`;
  const delivered = await sendMail(user.email, "Verify your HuntO email", `Confirm your email:\n${verificationUrl}`);
  return getConfig().isProduction ? { delivered } : { delivered, verificationUrl };
}
