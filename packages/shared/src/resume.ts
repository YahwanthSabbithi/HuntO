import { z } from "zod";
import { extractSkillNames, skillCategory } from "./skills";
import { textIncludes, unique } from "./text";

const experienceSchema = z.object({
  company: z.string().default(""),
  title: z.string().default(""),
  location: z.string().default(""),
  startDate: z.string().default(""),
  endDate: z.string().default(""),
  current: z.boolean().default(false),
  description: z.string().default(""),
});

const educationSchema = z.object({
  school: z.string().default(""),
  degree: z.string().default(""),
  field: z.string().default(""),
  startDate: z.string().default(""),
  endDate: z.string().default(""),
});

const projectSchema = z.object({
  name: z.string().default(""),
  description: z.string().default(""),
  url: z.string().default(""),
});

const certificationSchema = z.object({
  name: z.string().default(""),
  issuer: z.string().default(""),
  date: z.string().default(""),
});

export const parsedResumeSchema = z.object({
  fullName: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().default(""),
  location: z.string().default(""),
  linkedinUrl: z.string().default(""),
  githubUrl: z.string().default(""),
  portfolioUrl: z.string().default(""),
  summary: z.string().default(""),
  designation: z.string().default(""),
  totalExperienceYears: z.number().default(0),
  skills: z.array(z.object({ name: z.string(), category: z.enum(["technical", "soft"]) })).default([]),
  experiences: z.array(experienceSchema).default([]),
  educations: z.array(educationSchema).default([]),
  projects: z.array(projectSchema).default([]),
  certifications: z.array(certificationSchema).default([]),
  achievements: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
});

export type ParsedResume = z.infer<typeof parsedResumeSchema>;
export type ParsedExperience = z.infer<typeof experienceSchema>;

const HEADINGS: { key: SectionKey; pattern: RegExp }[] = [
  { key: "summary", pattern: /^(summary|professional summary|profile|objective)\b/i },
  { key: "experience", pattern: /^(experience|work experience|professional experience|employment|work history)\b/i },
  { key: "education", pattern: /^(education|academic background|academics)\b/i },
  { key: "skills", pattern: /^(skills|technical skills|core competencies|technologies)\b/i },
  { key: "projects", pattern: /^(projects|personal projects|selected projects)\b/i },
  { key: "certifications", pattern: /^(certifications|certificates|licenses)\b/i },
  { key: "achievements", pattern: /^(achievements|awards|honors)\b/i },
];

type SectionKey = "summary" | "experience" | "education" | "skills" | "projects" | "certifications" | "achievements";

const RANGE =
  /((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?((?:19|20)\d{2})\s*(?:-|–|—|to)\s*(present|current|now|((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+)?((?:19|20)\d{2}))/i;

export function emptyResume(): ParsedResume {
  return parsedResumeSchema.parse({});
}

export function parseResumeText(text: string, now = new Date()): ParsedResume {
  const warnings: string[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  const sections: Record<SectionKey, string[]> = {
    summary: [],
    experience: [],
    education: [],
    skills: [],
    projects: [],
    certifications: [],
    achievements: [],
  };
  const header: string[] = [];
  let current: SectionKey | "header" = "header";
  for (const raw of lines) {
    const line = raw.trim();
    const heading = HEADINGS.find((item) => item.pattern.test(line));
    if (heading && line.length < 40) {
      current = heading.key;
      continue;
    }
    if (current === "header") header.push(line);
    else sections[current].push(line);
  }

  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? "";
  const phone = text.match(/\+?\d[\d\s().-]{7,}\d/)?.[0]?.trim() ?? "";
  const urls = text.match(/https?:\/\/[^\s)]+/gi) ?? [];
  const linkedinUrl = urls.find((url) => /linkedin\.com/i.test(url)) ?? "";
  const githubUrl = urls.find((url) => /github\.com/i.test(url)) ?? "";
  const portfolioUrl = urls.find((url) => !/linkedin\.com|github\.com/i.test(url)) ?? "";
  const fullName = header.find((line) => line && !line.includes("@") && !/^https?:/i.test(line) && !/\d{3}/.test(line) && line.split(" ").length <= 5) ?? "";
  const location = header.find((line) => line.includes(",") && !line.includes("@") && !/^https?:/i.test(line)) ?? "";
  const experiences = parseExperiences(sections.experience.join("\n"));
  const educations = parseEducation(sections.education.join("\n"));
  const projects = parseProjects(sections.projects.join("\n"));
  const certifications = parseCertifications(sections.certifications.join("\n"));
  const listedSkills = splitSkillLines(sections.skills.join("\n"));
  const detected = extractSkillNames(text);
  const skills = unique([...listedSkills, ...detected]).map((name) => ({
    name,
    category: skillCategory(name),
  }));
  const achievements = sections.achievements.map((line) => line.replace(/^[-*•]\s*/, "").trim()).filter(Boolean);
  const summary = sections.summary.join(" ").replace(/\s+/g, " ").trim();
  const designation = experiences.find((item) => item.title)?.title ?? "";
  const totalExperienceYears = estimateYears(experiences, now.getUTCFullYear());
  if (!sections.experience.length) warnings.push("No experience section was detected.");
  if (!skills.length) warnings.push("No skills were detected. You can add them manually.");
  if (!email) warnings.push("No email address was detected.");

  return {
    fullName,
    email,
    phone,
    location,
    linkedinUrl,
    githubUrl,
    portfolioUrl,
    summary,
    designation,
    totalExperienceYears,
    skills,
    experiences,
    educations,
    projects,
    certifications,
    achievements,
    warnings,
  };
}

export function sanitizeModelResume(value: unknown, sourceText: string): ParsedResume {
  const parsed = parsedResumeSchema.safeParse(value);
  const candidate = parsed.success ? parsed.data : emptyResume();
  const keep = (field: string) => (field && textIncludes(sourceText, field) ? field : "");
  const experiences = candidate.experiences
    .map((item) => ({
      ...item,
      company: keep(item.company),
      title: keep(item.title),
      location: keep(item.location),
      description: item.description
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => sentence && textIncludes(sourceText, sentence.slice(0, 80)))
        .join(" "),
      startDate: dateIfGrounded(item.startDate, sourceText),
      endDate: /present|current/i.test(item.endDate) && textIncludes(sourceText, "present") ? item.endDate : dateIfGrounded(item.endDate, sourceText),
    }))
    .filter((item) => item.company || item.title);
  const skills = candidate.skills.filter((skill) => textIncludes(sourceText, skill.name));
  return {
    ...emptyResume(),
    fullName: keep(candidate.fullName),
    email: keep(candidate.email),
    phone: keep(candidate.phone),
    location: keep(candidate.location),
    linkedinUrl: keep(candidate.linkedinUrl),
    githubUrl: keep(candidate.githubUrl),
    portfolioUrl: keep(candidate.portfolioUrl),
    summary: candidate.summary && textIncludes(sourceText, candidate.summary.slice(0, 80)) ? candidate.summary : "",
    designation: keep(candidate.designation),
    skills,
    experiences,
    educations: candidate.educations.filter((item) => keep(item.school) || keep(item.degree)).map((item) => ({
      ...item,
      school: keep(item.school),
      degree: keep(item.degree),
      field: keep(item.field),
    })),
    projects: candidate.projects.filter((item) => keep(item.name)).map((item) => ({ ...item, name: keep(item.name) })),
    certifications: candidate.certifications.filter((item) => keep(item.name)).map((item) => ({ ...item, name: keep(item.name), issuer: keep(item.issuer) })),
    achievements: candidate.achievements.filter((item) => textIncludes(sourceText, item)),
    totalExperienceYears: 0,
    warnings: ["Model output was limited to phrases present in the original resume."],
  };
}

export function mergeResumes(base: ParsedResume, extra: ParsedResume): ParsedResume {
  const skills = unique([...base.skills.map((skill) => skill.name), ...extra.skills.map((skill) => skill.name)]).map(
    (name) => ({ name, category: skillCategory(name) }),
  );
  const experiences = [...base.experiences];
  for (const item of extra.experiences) {
    const exists = experiences.some(
      (current) => current.company.toLowerCase() === item.company.toLowerCase() && current.title.toLowerCase() === item.title.toLowerCase(),
    );
    if (!exists && (item.company || item.title)) experiences.push(item);
  }
  return {
    ...base,
    fullName: base.fullName || extra.fullName,
    email: base.email || extra.email,
    phone: base.phone || extra.phone,
    location: base.location || extra.location,
    linkedinUrl: base.linkedinUrl || extra.linkedinUrl,
    githubUrl: base.githubUrl || extra.githubUrl,
    portfolioUrl: base.portfolioUrl || extra.portfolioUrl,
    summary: base.summary || extra.summary,
    designation: base.designation || extra.designation,
    skills,
    experiences,
    educations: base.educations.length ? base.educations : extra.educations,
    projects: base.projects.length ? base.projects : extra.projects,
    certifications: base.certifications.length ? base.certifications : extra.certifications,
    achievements: unique([...base.achievements, ...extra.achievements]),
    warnings: unique([...base.warnings, ...extra.warnings]),
  };
}

function parseExperiences(section: string): ParsedExperience[] {
  const lines = section.split("\n").map((line) => line.trim()).filter(Boolean);
  const blocks: ParsedExperience[] = [];
  let current: ParsedExperience | null = null;
  for (const line of lines) {
    const range = line.match(RANGE);
    if (range && current) {
      current.startDate = range[2] ?? "";
      current.current = /present|current|now/i.test(range[3] ?? "");
      current.endDate = current.current ? "Present" : range[5] ?? "";
      continue;
    }
    if (isRoleHeader(line)) {
      if (current) blocks.push(current);
      const parts = splitRole(line);
      current = {
        company: parts.company,
        title: parts.title,
        location: "",
        startDate: "",
        endDate: "",
        current: false,
        description: "",
      };
      continue;
    }
    if (current) current.description = `${current.description} ${line.replace(/^[-*•]\s*/, "")}`.trim();
  }
  if (current) blocks.push(current);
  return blocks;
}

function isRoleHeader(line: string): boolean {
  if (line.length > 120 || RANGE.test(line)) return false;
  return /\s(\||@|\bat\b)\s/.test(line);
}

function splitRole(line: string): { title: string; company: string } {
  if (line.includes("|")) {
    const [title, company] = line.split("|").map((part) => part.trim());
    return { title: title ?? "", company: company ?? "" };
  }
  const at = line.split(/\s+at\s+|\s+@\s+/i);
  return { title: at[0]?.trim() ?? line, company: at[1]?.trim() ?? "" };
}

function parseEducation(section: string): ParsedResume["educations"] {
  const blocks = section.split(/\n\s*\n/).map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean));
  const rows = blocks.length ? blocks : [section.split("\n").map((line) => line.trim()).filter(Boolean)];
  return rows
    .map((lines) => {
      const dates = lines.find((line) => RANGE.test(line) || /^(19|20)\d{2}/.test(line)) ?? "";
      const degreeLine = lines.find((line) => /bachelor|master|ph\.?d|b\.s|b\.sc|m\.s|mba|b\.tech|associate|diploma/i.test(line)) ?? "";
      const school = lines.find((line) => line !== dates && line !== degreeLine) ?? "";
      const range = dates.match(RANGE);
      return {
        school,
        degree: degreeLine,
        field: degreeLine.replace(/bachelor(?:'s)?(?: of [a-z]+)?|master(?:'s)?|ph\.?d|b\.s\.?|b\.sc|m\.s\.?|mba|b\.tech|associate|diploma/i, "").trim(),
        startDate: range?.[2] ?? "",
        endDate: range?.[5] ?? "",
      };
    })
    .filter((item) => item.school || item.degree);
}

function parseProjects(section: string): ParsedResume["projects"] {
  const lines = section.split("\n").map((line) => line.trim()).filter(Boolean);
  const projects: ParsedResume["projects"] = [];
  let current: ParsedResume["projects"][number] | null = null;
  for (const line of lines) {
    const bullet = /^[-*•]/.test(line);
    if (!bullet && line.length <= 80) {
      if (current) projects.push(current);
      current = { name: line, description: "", url: line.match(/https?:\/\/\S+/)?.[0] ?? "" };
      continue;
    }
    if (current) current.description = `${current.description} ${line.replace(/^[-*•]\s*/, "")}`.trim();
  }
  if (current) projects.push(current);
  return projects.filter((project) => project.name);
}

function parseCertifications(section: string): ParsedResume["certifications"] {
  const lines = section.split("\n").map((line) => line.trim()).filter(Boolean);
  const items: ParsedResume["certifications"] = [];
  let current: ParsedResume["certifications"][number] | null = null;
  for (const line of lines) {
    if (/^(19|20)\d{2}$/.test(line) && current) {
      current.date = line;
      continue;
    }
    if (!current || current.issuer) {
      if (current) items.push(current);
      current = { name: line, issuer: "", date: "" };
      continue;
    }
    current.issuer = line;
  }
  if (current) items.push(current);
  return items.filter((item) => item.name);
}

function splitSkillLines(section: string): string[] {
  return unique(
    section
      .split(/[\n,|•·]/)
      .map((part) => part.replace(/^[-*]\s*/, "").trim())
      .filter((part) => part.length >= 2 && part.length <= 40 && part.split(" ").length <= 5),
  );
}

function estimateYears(experiences: ParsedExperience[], nowYear: number): number {
  const years = experiences.flatMap((item) => {
    const start = Number(item.startDate.match(/((?:19|20)\d{2})/)?.[1]);
    const end = item.current ? nowYear : Number(item.endDate.match(/((?:19|20)\d{2})/)?.[1]);
    return Number.isFinite(start) && Number.isFinite(end) ? [start, end] : [];
  });
  if (years.length < 2) return 0;
  return Math.max(0, Math.max(...years) - Math.min(...years));
}

function dateIfGrounded(value: string, sourceText: string): string {
  const year = value.match(/((?:19|20)\d{2})/)?.[1];
  if (!year || !sourceText.includes(year)) return "";
  return value;
}
