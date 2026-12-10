export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  port: number;
  webOrigin: string;
  databaseUrl: string;
  allowLiveApply: boolean;
  workerEnabled: boolean;
  inlineWorker: boolean;
  scrapeIntervalMs: number;
  userAgent: string;
  sessionDays: number;
}

export function getConfig(): AppConfig {
  const nodeEnv = process.env.NODE_ENV || "development";
  return {
    nodeEnv,
    isProduction: nodeEnv === "production",
    port: Number(process.env.PORT || 5001),
    webOrigin: process.env.WEB_ORIGIN || "http://localhost:3002",
    databaseUrl: process.env.DATABASE_URL || "file:../data/hunto.db",
    allowLiveApply: process.env.HUNTO_ALLOW_LIVE_APPLY === "true",
    workerEnabled: process.env.WORKER_ENABLED !== "false",
    inlineWorker: process.env.HUNTO_INLINE_WORKER === "true",
    scrapeIntervalMs: Number(process.env.SCRAPE_INTERVAL_MS || 6 * 60 * 60 * 1000),
    userAgent: process.env.HUNTO_USER_AGENT || "HuntO/1.0 (public job discovery)",
    sessionDays: 30,
  };
}
