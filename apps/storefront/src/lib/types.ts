export type User = {
  id: string;
  email: string;
  name: string;
  role: string;
  emailVerified: boolean;
  onboardingCompleted: boolean;
};

export type PageMeta = { page: number; pageSize: number; total: number };

export type Experience = {
  company: string;
  title: string;
  location: string;
  startDate: string;
  endDate: string;
  current: boolean;
  description: string;
};

export type Education = {
  school: string;
  degree: string;
  field: string;
  startDate: string;
  endDate: string;
};

export type Skill = { name: string; category: "technical" | "soft" | string; level?: string };

export type Certification = { name: string; issuer: string; date: string };
export type Project = { name: string; description: string; url: string };

export type Profile = {
  email: string;
  fullName: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  designation: string;
  totalExperienceYears: number;
  summary: string;
  softSkills: string[];
  achievements: string[];
  experiences: Experience[];
  educations: Education[];
  skills: Skill[];
  certifications: Certification[];
  projects: Project[];
};

export type Preferences = {
  titles: string[];
  locations: string[];
  workModes: Array<"remote" | "hybrid" | "onsite">;
  minSalary: number | null;
  currency: string;
  employmentTypes: Array<"full_time" | "part_time" | "contract" | "internship">;
  experienceLevel: string;
  industries: string[];
  noticePeriodDays: number | null;
  targetSkills: string[];
  excludedCompanies: string[];
  applicationMode: "manual" | "assisted" | "automated";
  dailyApplicationLimit: number;
  minMatchScore: number;
};

export type Settings = {
  authorizeAutoSubmit: boolean;
  authorizeLegalDeclarations: boolean;
  allowedPlatforms: Array<"greenhouse">;
  shareUsageAnalytics: boolean;
  weights: {
    technicalSkills?: number;
    experience?: number;
    responsibilities?: number;
    designation?: number;
    education?: number;
    location?: number;
    preferences?: number;
  };
};

export type MatchAnalysis = {
  score?: number;
  unadjustedScore?: number;
  components?: Array<{ key: string; label: string; weight: number; raw: number; weighted: number; reasons?: string[] }>;
  missingSkills?: string[];
  matchedSkills?: string[];
  transferableSkills?: string[];
  disqualifiers?: string[];
  mandatory?: string[];
  preferred?: string[];
};

export type Job = {
  id: string;
  title: string;
  company: string;
  description: string;
  responsibilities: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  experienceText: string;
  location: string;
  salaryText: string;
  salaryMin: number | null;
  salaryMax: number | null;
  employmentType: string;
  workMode: string;
  source: string;
  originalUrl: string;
  applicationUrl: string;
  postedAt: string | null;
  discoveredAt: string;
  lastSeenAt: string;
  status: string;
  industry: string;
  match: { id: string; score: number; status: string; analysis: MatchAnalysis } | null;
  requirements?: Array<{ id: string; kind: string; text: string; skill: string }>;
};

export type Application = {
  id: string;
  jobId: string;
  job: Job;
  status: string;
  mode: string;
  resumeVersionId: string;
  coverLetterId: string;
  answers: Array<{ question?: string; answer?: string; questionKey?: string }>;
  applicationUrl: string;
  submissionStatus: string;
  submissionReference: string;
  notes: string;
  followUpAt: string | null;
  appliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  events: Array<{ id: string; type: string; message: string; createdAt: string }>;
};

export type Analytics = {
  totals: {
    catalogJobs: number;
    relevant: number;
    shortlisted: number;
    prepared: number;
    platformConfirmed: number;
    userConfirmed: number;
    failed: number;
    interviews: number;
    offers: number;
    rejected: number;
    successRate: number;
  };
  charts: {
    applicationsOverTime: Array<{ date: string; count: number }>;
    jobsByIndustry: Array<{ label: string; count: number }>;
    jobsByLocation: Array<{ label: string; count: number }>;
    matchScores: Array<{ label: string; count: number }>;
    statuses: Array<{ status: string; count: number }>;
    sources: Array<{ source: string; jobs: number; applications: number }>;
  };
  activity: Array<{ at: string; title: string; body: string; link: string }>;
};

export type ResumeRecord = {
  id: string;
  filename: string;
  mimeType: string;
  text: string;
  parsed: Record<string, unknown>;
  isPrimary: boolean;
  aiStatus: string;
  createdAt: string;
  updatedAt: string;
};

export type Source = {
  id: string;
  kind: string;
  name: string;
  config: Record<string, unknown>;
  enabled: boolean;
  shared: boolean;
  hasSecret: boolean;
  lastRunAt: string | null;
  lastStatus: string;
  lastError: string;
};

export type Provider = {
  name: string;
  enabled: boolean;
  model: string;
  baseUrl: string;
  priority: number;
  configured: boolean;
  keyHint: string;
};

export type Notice = {
  id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  link: string;
  createdAt: string;
};

export type Task = {
  id: string;
  type: string;
  status: string;
  attempts: number;
  lastError: string;
  result: Record<string, unknown>;
};

export const STATUSES = [
  "discovered",
  "shortlisted",
  "ready_to_apply",
  "pending_review",
  "applying",
  "applied",
  "application_failed",
  "assessment",
  "interview",
  "rejected",
  "offer_received",
  "withdrawn",
  "closed",
] as const;
