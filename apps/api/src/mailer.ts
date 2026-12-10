import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

export async function sendMail(to: string, subject: string, text: string): Promise<"smtp" | "outbox"> {
  if (process.env.SMTP_HOST) {
    const nodemailer = await import("nodemailer");
    const port = Number(process.env.SMTP_PORT || 587);
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
    await transport.sendMail({
      from: process.env.SMTP_FROM || "HuntO <hunto@localhost>",
      to,
      subject,
      text,
    });
    return "smtp";
  }
  const file = path.resolve(process.cwd(), "data", "outbox.log");
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify({ at: new Date().toISOString(), to, subject, text })}\n`);
  return "outbox";
}
