import { log } from "@repo/logger";
import bodyParser from "body-parser";
import cors from "cors";
import express, { type Express } from "express";
import morgan from "morgan";
import { getConfig } from "./config";
import { errorHandler } from "./http";
import { apiRouter } from "./routes";

const { json, urlencoded } = bodyParser;

export const createServer = (): Express => {
  const app = express();
  const config = getConfig();
  app
    .disable("x-powered-by")
    .use(morgan("dev"))
    .use(urlencoded({ extended: true }))
    .use(json({ limit: "1mb" }))
    .use(cors({
      origin(origin, callback) {
        if (!origin || origin === config.webOrigin) callback(null, true);
        else callback(null, false);
      },
    }))
    .use((_req, res, next) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "no-referrer");
      next();
    })
    .get("/message/:name", (req, res) => {
      return res.json({ message: `hello ${req.params.name}` });
    })
    .get("/status", (_req, res) => {
      return res.json({ ok: true });
    })
    .use("/api/v1", apiRouter)
    .use(errorHandler);
  return app;
};

export function logStartup(port: number): void {
  log(`api running on ${port}`);
}
