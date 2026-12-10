import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError } from "zod";
import { log } from "@repo/logger";

interface FieldIssue {
  path: PropertyKey[];
  message: string;
}

interface SafeParser<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: { flatten(): unknown; issues?: FieldIssue[] } };
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function asyncRoute(handler: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

export function send<T>(res: Response, data: T, meta?: { page: number; pageSize: number; total: number }, status = 200): void {
  res.status(status).json(meta ? { ok: true, data, meta } : { ok: true, data });
}

export function validationError(error: { flatten(): unknown; issues?: FieldIssue[] }, fallback: string): HttpError {
  const issue = error.issues?.[0];
  const detail = issue ? `${issue.path.length ? `${issue.path.map(String).join(".")}: ` : ""}${issue.message}` : "";
  return new HttpError(400, "VALIDATION", detail ? `${fallback} ${detail}` : fallback, error.flatten());
}

export function parseBody<T>(schema: SafeParser<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) throw validationError(parsed.error, "Check the submitted fields.");
  return parsed.data;
}

export function pageParams(query: Request["query"]): { page: number; pageSize: number; skip: number } {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize };
}

export function errorHandler(error: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({
      ok: false,
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }
  if (error instanceof ZodError) {
    res.status(400).json({ ok: false, error: { code: "VALIDATION", message: "Check the submitted fields.", details: error.flatten() } });
    return;
  }
  log(error instanceof Error ? `${req.method} ${req.path}: ${error.message}` : "request failed");
  res.status(500).json({ ok: false, error: { code: "INTERNAL", message: "Something went wrong" } });
}

declare module "express-serve-static-core" {
  interface Request {
    userId?: string;
    role?: string;
  }
}
