import { extractSkillNames, skillCategory } from "./skills";
import {
  asIsoDate,
  canonicalUrl,
  classifyIndustry,
  fingerprint,
  htmlToText,
  inferWorkMode,
  normalizeEmployment,
  normalizeKey,
  parseSalary,
  parseYearsRequirement,
  unique,
} from "./text";

export interface JobDraft {
  source: string;
  sourceJobId: string;
  title: string;
  company: string;
  companyKey: string;
  titleKey: string;
  description: string;
  responsibilities: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  experienceText: string;
  location: string;
  locationKey: string;
  salaryText: string;
  salaryMin: number | null;
  salaryMax: number | null;
  employmentType: string;
  workMode: string;
  originalUrl: string;
  applicationUrl: string;
  canonicalUrl: string;
  fingerprint: string;
  industry: string;
  postedAt: string | null;
  status: "active" | "expired" | "closed";
  applyMeta: Record<string, unknown>;
}

export interface JobDraftInput {
  source: string;
  sourceJobId?: string;
  title: string;
  company: string;
  description?: string;
  location?: string;
  salaryText?: string;
  salaryMin?: number | null;
  salaryMax?: number | null;
  employmentType?: string;
  workMode?: string;
  originalUrl?: string;
  applicationUrl?: string;
  postedAt?: string | null;
  status?: JobDraft["status"];
  requiredSkills?: string[];
  preferredSkills?: string[];
  responsibilities?: string[];
  applyMeta?: Record<string, unknown>;
}

const REQUIRED_HEADING = /^(requirements|qualifications|what you.?ll need|must have|required|who you are)\b/i;
const PREFERRED_HEADING = /^(preferred|nice to have|bonus|plus)\b/i;
const RESPONSIBILITY_HEADING = /^(responsibilities|what you.?ll do|the role|about the role|duties)\b/i;

export function analyzeDescription(description: string): {
  requiredSkills: string[];
  preferredSkills: string[];
  responsibilities: string[];
  experienceText: string;
} {
  let mode: "required" | "preferred" | "resp" | "none" = "none";
  const requiredLines: string[] = [];
  const preferredLines: string[] = [];
  const responsibilities: string[] = [];
  for (const raw of description.split("\n")) {
    const line = raw.trim().replace(/^[-*•]\s*/, "");
    if (!line) continue;
    if (REQUIRED_HEADING.test(line)) {
      mode = "required";
      continue;
    }
    if (PREFERRED_HEADING.test(line)) {
      mode = "preferred";
      continue;
    }
    if (RESPONSIBILITY_HEADING.test(line)) {
      mode = "resp";
      continue;
    }
    if (mode === "resp") responsibilities.push(line);
    else if (mode === "preferred") preferredLines.push(line);
    else if (mode === "required") requiredLines.push(line);
  }
  const requiredSkills = unique([
    ...extractSkillNames(requiredLines.join("\n")),
    ...splitLooseSkills(requiredLines),
  ]);
  const preferredSkills = unique([
    ...extractSkillNames(preferredLines.join("\n")),
    ...splitLooseSkills(preferredLines),
  ]).filter((skill) => !requiredSkills.some((required) => required.toLowerCase() === skill.toLowerCase()));
  const years = parseYearsRequirement(description);
  return {
    requiredSkills,
    preferredSkills,
    responsibilities: responsibilities.slice(0, 12),
    experienceText: years === null ? "" : `${years} years`,
  };
}

function splitLooseSkills(lines: string[]): string[] {
  return lines
    .flatMap((line) => line.split(/[,|/•·]/))
    .map((part) => part.trim())
    .filter((part) => part.length >= 2 && part.length <= 40 && part.split(" ").length <= 4 && !/\d/.test(part));
}

export function normalizeJobDraft(input: JobDraftInput): JobDraft | null {
  const title = clean(input.title);
  const company = clean(input.company);
  if (!title || !company) return null;
  const description = htmlToText(input.description ?? "").slice(0, 20000);
  const analyzed = analyzeDescription(description);
  const salary = parseSalary(`${input.salaryText ?? ""} ${description}`);
  const requiredSkills = unique([...(input.requiredSkills ?? []), ...analyzed.requiredSkills]).filter(isUsefulSkill);
  const preferredSkills = unique([...(input.preferredSkills ?? []), ...analyzed.preferredSkills])
    .filter(isUsefulSkill)
    .filter((skill) => !requiredSkills.some((required) => required.toLowerCase() === skill.toLowerCase()));
  if (requiredSkills.length === 0) {
    const discovered = extractSkillNames(description).filter((skill) => skillCategory(skill) === "technical");
    requiredSkills.push(...discovered.slice(0, 12));
  }
  const location = clean(input.location ?? "");
  const workMode = input.workMode && input.workMode !== "unknown"
    ? input.workMode
    : inferWorkMode(location, description);
  const originalUrl = (input.originalUrl ?? "").trim();
  const applicationUrl = (input.applicationUrl ?? originalUrl).trim();
  const canonical = canonicalUrl(applicationUrl || originalUrl);
  const responsibilities = unique([...(input.responsibilities ?? []), ...analyzed.responsibilities]).slice(0, 12);
  const employmentType = normalizeEmployment(input.employmentType ?? description);
  return {
    source: input.source,
    sourceJobId: (input.sourceJobId ?? "").trim(),
    title,
    company,
    companyKey: normalizeKey(company),
    titleKey: normalizeKey(title),
    description,
    responsibilities,
    requiredSkills,
    preferredSkills,
    experienceText: analyzed.experienceText,
    location,
    locationKey: normalizeKey(location),
    salaryText: input.salaryText?.trim() || salary.text,
    salaryMin: input.salaryMin ?? salary.min,
    salaryMax: input.salaryMax ?? salary.max,
    employmentType,
    workMode,
    originalUrl,
    applicationUrl,
    canonicalUrl: canonical,
    fingerprint: fingerprint([company, title, location, description.slice(0, 500)]),
    industry: classifyIndustry(`${title} ${company} ${description.slice(0, 1500)}`),
    postedAt: asIsoDate(input.postedAt ?? null),
    status: input.status ?? "active",
    applyMeta: input.applyMeta ?? {},
  };
}

function isUsefulSkill(value: string): boolean {
  return value.trim().length >= 2 && value.trim().length <= 40 && !/^(and|or|the|with|a|an)$/i.test(value.trim());
}

function clean(value: string): string {
  return htmlToText(value).replace(/\s+/g, " ").trim();
}

function str(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function fromGreenhouse(board: string, input: unknown): JobDraft | null {
  const job = record(input);
  if (!job) return null;
  const location = record(job.location);
  return normalizeJobDraft({
    source: "greenhouse",
    sourceJobId: str(job.id),
    title: str(job.title),
    company: str(job.company_name) || board,
    description: str(job.content),
    location: location ? str(location.name) : str(job.location),
    originalUrl: str(job.absolute_url),
    applicationUrl: str(job.absolute_url),
    postedAt: str(job.first_published) || str(job.updated_at) || null,
    applyMeta: { greenhouse: { board, jobId: str(job.id) } },
  });
}

export function fromLever(site: string, input: unknown): JobDraft | null {
  const job = record(input);
  if (!job) return null;
  const categories = record(job.categories);
  const lists = Array.isArray(job.lists) ? job.lists : [];
  const extra = lists
    .map((item) => {
      const row = record(item);
      if (!row) return "";
      return `${str(row.text)}\n${htmlToText(str(row.content))}`;
    })
    .join("\n");
  return normalizeJobDraft({
    source: "lever",
    sourceJobId: str(job.id),
    title: str(job.text),
    company: site,
    description: `${str(job.descriptionPlain) || htmlToText(str(job.description))}\n${extra}`,
    location: categories ? str(categories.location) : "",
    employmentType: categories ? str(categories.commitment) : "",
    workMode: categories ? str(categories.workplaceType) : "",
    originalUrl: str(job.hostedUrl),
    applicationUrl: str(job.applyUrl) || str(job.hostedUrl),
    postedAt: str(job.createdAt) || null,
    applyMeta: { lever: { site, jobId: str(job.id) } },
  });
}

export function fromAshby(board: string, input: unknown): JobDraft | null {
  const job = record(input);
  if (!job) return null;
  if (job.isListed === false) {
    return normalizeJobDraft({
      source: "ashby",
      sourceJobId: str(job.id),
      title: str(job.title),
      company: board,
      description: str(job.descriptionPlain) || str(job.descriptionHtml),
      location: str(job.location),
      employmentType: str(job.employmentType),
      originalUrl: str(job.jobUrl),
      applicationUrl: str(job.applyUrl) || str(job.jobUrl),
      postedAt: str(job.publishedAt) || null,
      status: "closed",
      applyMeta: { ashby: { board, jobId: str(job.id) } },
    });
  }
  const secondary = Array.isArray(job.secondaryLocations)
    ? job.secondaryLocations.map((item) => str(record(item)?.location)).filter(Boolean)
    : [];
  return normalizeJobDraft({
    source: "ashby",
    sourceJobId: str(job.id),
    title: str(job.title),
    company: str(job.departmentName) ? `${board}` : board,
    description: str(job.descriptionPlain) || str(job.descriptionHtml),
    location: [str(job.location), ...secondary].filter(Boolean).join(", "),
    employmentType: str(job.employmentType),
    originalUrl: str(job.jobUrl),
    applicationUrl: str(job.applyUrl) || str(job.jobUrl),
    postedAt: str(job.publishedAt) || null,
    applyMeta: { ashby: { board, jobId: str(job.id) } },
  });
}

export function fromRemoteOk(input: unknown): JobDraft | null {
  const job = record(input);
  if (!job || !str(job.position)) return null;
  const tags = Array.isArray(job.tags) ? job.tags.map((tag) => str(tag)).filter(Boolean) : [];
  return normalizeJobDraft({
    source: "remoteok",
    sourceJobId: str(job.id),
    title: str(job.position),
    company: str(job.company),
    description: str(job.description),
    location: str(job.location) || "Remote",
    workMode: "remote",
    salaryMin: typeof job.salary_min === "number" ? job.salary_min : null,
    salaryMax: typeof job.salary_max === "number" ? job.salary_max : null,
    originalUrl: str(job.url) || (str(job.id) ? `https://remoteok.com/remote-jobs/${str(job.id)}` : ""),
    applicationUrl: str(job.apply_url) || str(job.url),
    postedAt: str(job.date) || (typeof job.epoch === "number" ? String(job.epoch) : null),
    requiredSkills: tags,
  });
}

export function fromArbeitnow(input: unknown): JobDraft | null {
  const job = record(input);
  if (!job) return null;
  const tags = Array.isArray(job.tags) ? job.tags.map((tag) => str(tag)).filter(Boolean) : [];
  const types = Array.isArray(job.job_types) ? job.job_types.map((item) => str(item)).join(" ") : "";
  return normalizeJobDraft({
    source: "arbeitnow",
    sourceJobId: str(job.slug) || str(job.url),
    title: str(job.title),
    company: str(job.company_name),
    description: str(job.description),
    location: str(job.location),
    workMode: job.remote === true ? "remote" : "",
    employmentType: types,
    originalUrl: str(job.url),
    applicationUrl: str(job.url),
    postedAt: str(job.created_at) || null,
    requiredSkills: tags,
  });
}

export function fromManual(input: unknown, sourceName: string): JobDraft | null {
  const job = record(input);
  if (!job) return null;
  return normalizeJobDraft({
    source: "json",
    sourceJobId: str(job.id) || str(job.url),
    title: str(job.title),
    company: str(job.company) || sourceName,
    description: str(job.description),
    location: str(job.location),
    salaryText: str(job.salary),
    employmentType: str(job.employmentType),
    workMode: str(job.workMode),
    originalUrl: str(job.url),
    applicationUrl: str(job.applicationUrl) || str(job.url),
    postedAt: str(job.postedAt) || null,
    requiredSkills: Array.isArray(job.skills) ? job.skills.map((skill) => str(skill)) : [],
  });
}

export function fromJsonLd(input: unknown, pageUrl: string): JobDraft[] {
  const nodes = flattenJsonLd(input);
  const drafts: JobDraft[] = [];
  for (const node of nodes) {
    const type = node["@type"];
    const types = Array.isArray(type) ? type.map((item) => str(item)) : [str(type)];
    if (!types.some((item) => item.toLowerCase() === "jobposting")) continue;
    const org = record(node.hiringOrganization);
    const location = jsonLdLocation(node.jobLocation);
    const salary = jsonLdSalary(node.baseSalary);
    const draft = normalizeJobDraft({
      source: "jsonld",
      sourceJobId: str(node.identifier) || str(node.url) || pageUrl,
      title: str(node.title),
      company: org ? str(org.name) : "",
      description: str(node.description),
      location,
      employmentType: Array.isArray(node.employmentType)
        ? node.employmentType.map((item) => str(item)).join(" ")
        : str(node.employmentType),
      originalUrl: str(node.url) || pageUrl,
      applicationUrl: str(node.url) || pageUrl,
      postedAt: str(node.datePosted) || null,
      salaryMin: salary.min,
      salaryMax: salary.max,
      salaryText: salary.text,
      status: /closed|filled/i.test(str(node.jobImmediateStart)) ? "active" : "active",
    });
    if (draft) drafts.push(draft);
  }
  return drafts;
}

function flattenJsonLd(input: unknown): Record<string, unknown>[] {
  if (Array.isArray(input)) return input.flatMap((item) => flattenJsonLd(item));
  const node = record(input);
  if (!node) return [];
  const graph = Array.isArray(node["@graph"]) ? node["@graph"].flatMap((item) => flattenJsonLd(item)) : [];
  return [node, ...graph];
}

function jsonLdLocation(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map((item) => jsonLdLocation(item)).filter(Boolean).join(", ");
  const node = record(value);
  if (!node) return "";
  const address = record(node.address);
  if (!address) return str(node.name);
  return [str(address.addressLocality), str(address.addressRegion), str(address.addressCountry)]
    .filter(Boolean)
    .join(", ");
}

function jsonLdSalary(value: unknown): { text: string; min: number | null; max: number | null } {
  const node = record(value);
  if (!node) return { text: "", min: null, max: null };
  const amount = record(node.value);
  if (!amount) return { text: "", min: null, max: null };
  const min = typeof amount.minValue === "number" ? amount.minValue : typeof amount.value === "number" ? amount.value : null;
  const max = typeof amount.maxValue === "number" ? amount.maxValue : min;
  const currency = str(node.currency);
  const text = min && max ? `${currency} ${min}-${max}`.trim() : "";
  return { text, min, max };
}

export const SOURCE_KINDS = {
  greenhouse: { fullSnapshot: true, label: "Greenhouse board" },
  lever: { fullSnapshot: true, label: "Lever board" },
  ashby: { fullSnapshot: true, label: "Ashby board" },
  remoteok: { fullSnapshot: false, label: "Remote OK" },
  arbeitnow: { fullSnapshot: false, label: "Arbeitnow" },
  json: { fullSnapshot: true, label: "Manual JSON list" },
  jsonld: { fullSnapshot: true, label: "Public page JSON-LD" },
} as const;

export type SourceKind = keyof typeof SOURCE_KINDS;
