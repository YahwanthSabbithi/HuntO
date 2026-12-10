import { z } from "zod";

const optionalUrl = z
  .string()
  .max(500)
  .refine((value) => value === "" || /^https?:\/\//i.test(value), "Enter an http(s) URL.");

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(200),
});

export const forgotSchema = z.object({ email: z.string().trim().email() });

export const resetSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8).max(200),
});

export const verifySchema = z.object({ token: z.string().min(10) });

const experienceInput = z.object({
  company: z.string().trim().min(1).max(160),
  title: z.string().trim().min(1).max(160),
  location: z.string().max(160).default(""),
  startDate: z.string().max(40).default(""),
  endDate: z.string().max(40).default(""),
  current: z.boolean().default(false),
  description: z.string().max(5000).default(""),
});

const educationInput = z.object({
  school: z.string().trim().min(1).max(160),
  degree: z.string().max(160).default(""),
  field: z.string().max(160).default(""),
  startDate: z.string().max(40).default(""),
  endDate: z.string().max(40).default(""),
});

export const profileSchema = z.object({
  fullName: z.string().max(120).default(""),
  phone: z.string().max(40).default(""),
  location: z.string().max(160).default(""),
  linkedinUrl: optionalUrl.default(""),
  githubUrl: optionalUrl.default(""),
  portfolioUrl: optionalUrl.default(""),
  designation: z.string().max(160).default(""),
  totalExperienceYears: z.number().min(0).max(60).default(0),
  summary: z.string().max(5000).default(""),
  softSkills: z.array(z.string().max(80)).max(40).default([]),
  achievements: z.array(z.string().max(300)).max(30).default([]),
  experiences: z.array(experienceInput).max(30).default([]),
  educations: z.array(educationInput).max(20).default([]),
  skills: z.array(z.object({
    name: z.string().trim().min(1).max(80),
    category: z.enum(["technical", "soft"]).default("technical"),
    level: z.string().max(40).default(""),
  })).max(80).default([]),
  certifications: z.array(z.object({
    name: z.string().trim().min(1).max(160),
    issuer: z.string().max(160).default(""),
    date: z.string().max(40).default(""),
  })).max(30).default([]),
  projects: z.array(z.object({
    name: z.string().trim().min(1).max(160),
    description: z.string().max(5000).default(""),
    url: optionalUrl.default(""),
  })).max(30).default([]),
});

export const preferencesSchema = z.object({
  titles: z.array(z.string().max(160)).max(200).default([]),
  locations: z.array(z.string().max(160)).max(100).default([]),
  workModes: z.array(z.enum(["remote", "hybrid", "onsite"])).max(3).default(["remote", "hybrid", "onsite"]),
  minSalary: z.number().int().min(0).max(10_000_000).nullable().default(null),
  currency: z.string().max(8).default("USD"),
  employmentTypes: z.array(z.enum(["full_time", "part_time", "contract", "internship"])).max(4).default(["full_time"]),
  experienceLevel: z.string().max(40).default(""),
  industries: z.array(z.string().max(40)).max(12).default([]),
  noticePeriodDays: z.number().int().min(0).max(365).nullable().default(null),
  targetSkills: z.array(z.string().max(80)).max(80).default([]),
  excludedCompanies: z.array(z.string().max(160)).max(50).default([]),
  applicationMode: z.enum(["manual", "assisted", "automated"]).default("manual"),
  dailyApplicationLimit: z.number().int().min(1).max(25).default(5),
  minMatchScore: z.number().int().min(0).max(100).default(70),
});

export const settingsSchema = z.object({
  authorizeAutoSubmit: z.boolean().default(false),
  authorizeLegalDeclarations: z.boolean().default(false),
  allowedPlatforms: z.array(z.enum(["greenhouse"])).default([]),
  shareUsageAnalytics: z.boolean().default(false),
  weights: z.object({
    technicalSkills: z.number().min(0).max(1).optional(),
    experience: z.number().min(0).max(1).optional(),
    responsibilities: z.number().min(0).max(1).optional(),
    designation: z.number().min(0).max(1).optional(),
    education: z.number().min(0).max(1).optional(),
    location: z.number().min(0).max(1).optional(),
    preferences: z.number().min(0).max(1).optional(),
  }).default({}),
});

export const sourceSchema = z.object({
  kind: z.enum(["greenhouse", "lever", "ashby", "remoteok", "arbeitnow", "json", "jsonld"]),
  name: z.string().trim().min(1).max(120),
  enabled: z.boolean().default(true),
  config: z.record(z.unknown()).default({}),
  apiKey: z.string().max(500).optional(),
});

export const applicationPatchSchema = z.object({
  status: z.enum([
    "discovered", "shortlisted", "ready_to_apply", "pending_review", "applying",
    "applied", "application_failed", "assessment", "interview", "rejected",
    "offer_received", "withdrawn", "closed",
  ]).optional(),
  notes: z.string().max(5000).optional(),
  followUpAt: z.string().datetime().nullable().optional(),
  mode: z.enum(["manual", "assisted", "automated"]).optional(),
});

export type ProfileInput = z.infer<typeof profileSchema>;
export type PreferencesInput = z.infer<typeof preferencesSchema>;
export type SettingsInput = z.infer<typeof settingsSchema>;
