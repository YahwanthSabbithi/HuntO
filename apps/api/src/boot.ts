import { execSync } from "node:child_process";
import { log } from "@repo/logger";
import { getConfig } from "./config";
import { getDb } from "./db";
import { ensureDefaultSources } from "./discover";
import { ensureProviders } from "./gateway";
import { createServer, logStartup } from "./server";
import { startWorker, stopWorker } from "./worker";

export async function start(): Promise<void> {
  const config = getConfig();
  if (config.isProduction && !process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET is required in production");
  }
  if (!process.env.DATABASE_URL) process.env.DATABASE_URL = config.databaseUrl;
  execSync("npx prisma migrate deploy", { cwd: process.cwd(), stdio: "inherit", env: process.env });
  await getDb().$executeRawUnsafe("PRAGMA journal_mode=WAL;").catch(() => undefined);
  await ensureDefaultSources();
  await ensureProviders();
  const server = createServer().listen(config.port, () => logStartup(config.port));
  if (config.workerEnabled) startWorker();
  const shutdown = () => {
    stopWorker();
    server.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  log("HuntO API ready");
}
