import type { PageMeta } from "./types";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function apiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5001";
}

type Envelope<T> = { ok: boolean; data?: T; meta?: PageMeta; error?: { code?: string; message?: string } };

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; token?: string | null; form?: FormData } = {},
): Promise<{ data: T; meta?: PageMeta }> {
  const headers: Record<string, string> = {};
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  let body: BodyInit | undefined;
  if (init.form) {
    body = init.form;
  } else if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const response = await fetch(`${apiBase()}${path}`, { method: init.method ?? "GET", headers, body });
  const text = await response.text();
  let payload: Envelope<T> = { ok: false };
  if (text) {
    try {
      payload = JSON.parse(text) as Envelope<T>;
    } catch {
      throw new ApiError(response.status, "BAD_RESPONSE", "The server returned an unreadable response.");
    }
  }
  if (!response.ok || !payload.ok) {
    throw new ApiError(response.status, payload.error?.code ?? "REQUEST_FAILED", payload.error?.message ?? "Request failed.");
  }
  return { data: payload.data as T, meta: payload.meta };
}

export async function downloadAuthed(path: string, token: string, filename: string): Promise<void> {
  const response = await fetch(`${apiBase()}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new ApiError(response.status, "DOWNLOAD_FAILED", "The file could not be downloaded.");
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function waitForTask(token: string, taskId: string): Promise<{ status: string; lastError: string }> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const result = await api<{ status: string; lastError: string }>(`/api/v1/ai/tasks/${taskId}`, { token });
    if (result.data.status === "completed" || result.data.status === "failed") return result.data;
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  return { status: "running", lastError: "" };
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong.";
}
