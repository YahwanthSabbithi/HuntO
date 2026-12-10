import { z } from "zod";
import { parsedResumeSchema } from "./resume";

export function parseModelJson(text: string): { ok: true; value: unknown } | { ok: false; error: string } {
  let raw = text.trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence?.[1]) raw = fence[1].trim();
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) raw = raw.slice(start, end + 1);
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false, error: "Model response was not valid JSON." };
  }
}

export const resumeModelSchema = parsedResumeSchema.omit({ warnings: true, totalExperienceYears: true }).extend({
  totalExperienceYears: z.number().optional(),
  warnings: z.array(z.string()).optional(),
});

export function validateResumeModel(value: unknown): { ok: true; value: z.infer<typeof resumeModelSchema> } | { ok: false; error: string } {
  const parsed = resumeModelSchema.safeParse(value);
  if (!parsed.success) return { ok: false, error: "Model JSON did not match the resume schema." };
  return { ok: true, value: parsed.data };
}

export const TASKS = [
  "resume_extraction",
  "job_extraction",
  "job_classification",
  "job_matching",
  "cover_letter",
  "resume_tailoring",
  "application_answers",
  "duplicate_analysis",
  "profile_assistance",
] as const;

export type AiTaskName = (typeof TASKS)[number];
