import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Request } from "express";
import Busboy from "busboy";
import { HttpError } from "./http";

export async function readResumeUpload(req: Request): Promise<{ filename: string; mimeType: string; buffer: Buffer }> {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({ headers: req.headers, limits: { files: 1, fileSize: 8 * 1024 * 1024 } });
    const chunks: Buffer[] = [];
    let filename = "";
    let mimeType = "";
    let sawFile = false;
    let tooBig = false;
    busboy.on("file", (_name: string, file: NodeJS.ReadableStream, info: { filename: string; mimeType: string }) => {
      sawFile = true;
      filename = info.filename;
      mimeType = info.mimeType;
      file.on("data", (chunk: Buffer) => chunks.push(chunk));
      file.on("limit", () => {
        tooBig = true;
      });
    });
    busboy.on("error", reject);
    busboy.on("finish", () => {
      if (tooBig) reject(new HttpError(413, "FILE_TOO_LARGE", "Resume files must be 8MB or smaller."));
      else if (!sawFile) reject(new HttpError(400, "FILE_REQUIRED", "Choose a PDF, DOCX, or TXT resume."));
      else resolve({ filename, mimeType, buffer: Buffer.concat(chunks) });
    });
    req.pipe(busboy);
  });
}

export async function extractResumeText(filename: string, buffer: Buffer): Promise<string> {
  const extension = filename.toLowerCase().split(".").pop();
  if (extension === "txt") return buffer.toString("utf8").slice(0, 200_000);
  if (extension === "pdf") {
    if (!buffer.subarray(0, 4).toString("utf8").startsWith("%PDF")) {
      throw new HttpError(400, "INVALID_FILE", "That file does not look like a PDF.");
    }
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    const result = await extractText(pdf, { mergePages: true });
    const text = Array.isArray(result.text) ? result.text.join("\n") : result.text;
    if (!text.trim()) throw new HttpError(422, "EMPTY_RESUME", "No text could be read from this PDF.");
    return text.slice(0, 200_000);
  }
  if (extension === "docx") {
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
      throw new HttpError(400, "INVALID_FILE", "That file does not look like a DOCX document.");
    }
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ buffer });
    if (!result.value.trim()) throw new HttpError(422, "EMPTY_RESUME", "No text could be read from this document.");
    return result.value.slice(0, 200_000);
  }
  throw new HttpError(400, "UNSUPPORTED_FILE", "Upload a PDF, DOCX, or TXT resume.");
}

export async function storeResumeFile(userId: string, resumeId: string, filename: string, buffer: Buffer): Promise<string> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80);
  const directory = path.resolve(process.cwd(), "data", "resumes", userId);
  await mkdir(directory, { recursive: true });
  const fullPath = path.join(directory, `${resumeId}-${safeName}`);
  await writeFile(fullPath, buffer);
  return fullPath;
}

export async function readStoredFile(storagePath: string): Promise<Buffer> {
  return readFile(storagePath);
}

export async function removeStoredFile(storagePath: string): Promise<void> {
  await rm(storagePath, { force: true });
}
