import { sameSkillFamily, skillsMatch } from "./skills";
import { jaccard, parseYearsRequirement, tokens } from "./text";

export const DEFAULT_WEIGHTS = {
  technicalSkills: 0.3,
  experience: 0.2,
  responsibilities: 0.15,
  designation: 0.1,
  education: 0.1,
  location: 0.1,
  preferences: 0.05,
} as const;

export type WeightKey = keyof typeof DEFAULT_WEIGHTS;

export interface MatchProfile {
  designation: string;
  totalExperienceYears: number;
  summary: string;
  skills: { name: string; category: "technical" | "soft" }[];
  experiences: { title: string; company: string; description: string }[];
  educations: { school: string; degree: string; field: string }[];
  projects: { name: string; description: string }[];
}

export interface MatchJob {
  title: string;
  company: string;
  description: string;
  responsibilities: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  experienceText: string;
  location: string;
  workMode: string;
  employmentType: string;
  salaryMin: number | null;
  salaryMax: number | null;
  industry: string;
}

export interface MatchPreferences {
  titles: string[];
  locations: string[];
  workModes: string[];
  minSalary: number | null;
  employmentTypes: string[];
  industries: string[];
  targetSkills: string[];
  excludedCompanies: string[];
}

export interface ScoreComponent {
  key: WeightKey;
  label: string;
  weight: number;
  raw: number;
  weighted: number;
  reasons: string[];
}

export interface MatchAnalysis {
  score: number;
  unadjustedScore: number;
  components: ScoreComponent[];
  missingSkills: string[];
  matchedSkills: string[];
  transferableSkills: string[];
  disqualifiers: string[];
  mandatory: { skill: string; met: boolean }[];
  preferred: { skill: string; met: boolean }[];
}

const LABELS: Record<WeightKey, string> = {
  technicalSkills: "Skills",
  experience: "Experience",
  responsibilities: "Responsibilities",
  designation: "Designation",
  education: "Education and qualifications",
  location: "Location and work mode",
  preferences: "Other preferences",
};

export function resolveWeights(input?: Partial<Record<WeightKey, number>> | null): Record<WeightKey, number> {
  const merged: Record<WeightKey, number> = { ...DEFAULT_WEIGHTS };
  for (const key of Object.keys(DEFAULT_WEIGHTS) as WeightKey[]) {
    const value = input?.[key];
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) merged[key] = value;
  }
  const sum = Object.values(merged).reduce((total, value) => total + value, 0);
  if (sum <= 0) return { ...DEFAULT_WEIGHTS };
  for (const key of Object.keys(merged) as WeightKey[]) merged[key] = merged[key] / sum;
  return merged;
}

export function scoreMatch(
  profile: MatchProfile,
  job: MatchJob,
  preferences: MatchPreferences,
  weightsInput?: Partial<Record<WeightKey, number>> | null,
): MatchAnalysis {
  const weights = resolveWeights(weightsInput);
  const userSkills = profile.skills.map((skill) => skill.name);
  const required = job.requiredSkills;
  const preferred = job.preferredSkills;
  const mandatory = required.map((skill) => ({ skill, met: hasSkill(userSkills, skill) }));
  const preferredRows = preferred.map((skill) => ({ skill, met: hasSkill(userSkills, skill) }));
  const matchedSkills = uniqueNames([
    ...mandatory.filter((item) => item.met).map((item) => item.skill),
    ...preferredRows.filter((item) => item.met).map((item) => item.skill),
  ]);
  const missingSkills = mandatory.filter((item) => !item.met).map((item) => item.skill);
  const transferableSkills = missingSkills.filter((skill) =>
    userSkills.some((owned) => sameSkillFamily(owned, skill)),
  );

  const skills = scoreSkills(userSkills, required, preferred, job.description, matchedSkills, missingSkills);
  const experience = scoreExperience(profile.totalExperienceYears, job);
  const responsibilities = scoreResponsibilities(profile, job);
  const designation = scoreDesignation(profile, job, preferences);
  const education = scoreEducation(profile, job);
  const location = scoreLocation(job, preferences);
  const preferenceScore = scorePreferences(job, preferences);

  const parts: Record<WeightKey, { raw: number; reasons: string[] }> = {
    technicalSkills: skills,
    experience,
    responsibilities,
    designation,
    education,
    location: { raw: location.raw, reasons: location.reasons },
    preferences: preferenceScore,
  };

  const components: ScoreComponent[] = (Object.keys(weights) as WeightKey[]).map((key) => {
    const raw = clamp01(parts[key].raw);
    return {
      key,
      label: LABELS[key],
      weight: weights[key],
      raw,
      weighted: round1(raw * weights[key] * 100),
      reasons: parts[key].reasons,
    };
  });
  const unadjustedScore = clampScore(Math.round(components.reduce((sum, item) => sum + item.weighted, 0)));
  const disqualifiers = [...location.disqualifiers];
  if (isExcludedCompany(job.company, preferences.excludedCompanies)) {
    disqualifiers.push(`${job.company} is on your excluded company list.`);
  }
  return {
    score: disqualifiers.length ? 0 : unadjustedScore,
    unadjustedScore,
    components,
    missingSkills,
    matchedSkills,
    transferableSkills,
    disqualifiers,
    mandatory,
    preferred: preferredRows,
  };
}

function scoreSkills(
  userSkills: string[],
  required: string[],
  preferred: string[],
  description: string,
  matched: string[],
  missing: string[],
): { raw: number; reasons: string[] } {
  if (userSkills.length === 0) {
    return { raw: 0.2, reasons: ["Add skills to your profile before this score can be meaningful."] };
  }
  if (required.length === 0 && preferred.length === 0) {
    const mentioned = userSkills.filter((skill) => description.toLowerCase().includes(skill.toLowerCase()));
    const raw = Math.min(1, mentioned.length / Math.min(userSkills.length, 5));
    return {
      raw: mentioned.length ? raw : 0.35,
      reasons: mentioned.length
        ? [`The posting does not list structured skills. It mentions ${mentioned.slice(0, 5).join(", ")}.`]
        : ["The posting does not list structured skills, and none of your skills appear in the text."],
    };
  }
  const requiredRatio = required.length ? required.filter((skill) => hasSkill(userSkills, skill)).length / required.length : 1;
  const preferredRatio = preferred.length
    ? preferred.filter((skill) => hasSkill(userSkills, skill)).length / preferred.length
    : requiredRatio;
  const reasons: string[] = [];
  if (matched.length) reasons.push(`Matched skills: ${matched.slice(0, 8).join(", ")}.`);
  if (missing.length) reasons.push(`Missing required skills: ${missing.slice(0, 8).join(", ")}.`);
  if (!matched.length && !missing.length) reasons.push("Skill lists were compared with no direct overlaps.");
  return { raw: requiredRatio * 0.75 + preferredRatio * 0.25, reasons };
}

function scoreExperience(years: number, job: MatchJob): { raw: number; reasons: string[] } {
  const required = parseYearsRequirement(`${job.experienceText} ${job.title} ${job.description}`) ?? seniorityFloor(job.title);
  if (required === null) {
    return {
      raw: years > 0 ? 0.75 : 0.55,
      reasons: ["No explicit years-of-experience requirement was found."],
    };
  }
  if (years >= required) {
    return { raw: 1, reasons: [`Your ${formatYears(years)} meets the ${formatYears(required)} indicated for this role.`] };
  }
  const raw = required === 0 ? 1 : years / required;
  return {
    raw,
    reasons: [`This role indicates about ${formatYears(required)}. Your profile lists ${formatYears(years)}.`],
  };
}

function scoreResponsibilities(profile: MatchProfile, job: MatchJob): { raw: number; reasons: string[] } {
  const evidence = [
    profile.summary,
    ...profile.experiences.map((item) => `${item.title} ${item.description}`),
    ...profile.projects.map((item) => `${item.name} ${item.description}`),
  ].join("\n");
  const target = job.responsibilities.length ? job.responsibilities.join("\n") : job.description.slice(0, 2000);
  const jobTokens = tokens(target).filter((token) => token.length > 3);
  const userTokens = new Set(tokens(evidence));
  if (jobTokens.length === 0 || userTokens.size === 0) {
    return { raw: 0.4, reasons: ["There is not enough responsibility or experience text to compare."] };
  }
  const hits = uniqueNames(jobTokens.filter((token) => userTokens.has(token)));
  return {
    raw: hits.length / jobTokens.length,
    reasons: hits.length
      ? [`Responsibility wording overlaps on ${hits.slice(0, 6).join(", ")}.`]
      : ["Your experience text does not overlap the listed responsibilities."],
  };
}

function scoreDesignation(profile: MatchProfile, job: MatchJob, preferences: MatchPreferences): { raw: number; reasons: string[] } {
  const targets = [profile.designation, ...preferences.titles].filter(Boolean);
  if (targets.length === 0) {
    return { raw: 0.5, reasons: ["Add a designation or preferred titles to compare roles."] };
  }
  const best = Math.max(...targets.map((title) => jaccard(tokens(title), tokens(job.title))));
  const closest = targets
    .map((title) => ({ title, score: jaccard(tokens(title), tokens(job.title)) }))
    .sort((a, b) => b.score - a.score)[0];
  return {
    raw: best,
    reasons: [
      closest && closest.score > 0
        ? `Closest title match is "${closest.title}" against "${job.title}".`
        : `None of your titles overlap "${job.title}".`,
    ],
  };
}

function scoreEducation(profile: MatchProfile, job: MatchJob): { raw: number; reasons: string[] } {
  const required = degreeRank(`${job.title} ${job.description}`);
  const owned = Math.max(0, ...profile.educations.map((item) => degreeRank(`${item.degree} ${item.field}`)), 0);
  if (required === 0) return { raw: 0.8, reasons: ["No degree requirement was detected."] };
  if (owned >= required) {
    return { raw: 1, reasons: ["Your education meets the degree level mentioned in the posting."] };
  }
  if (owned === 0) return { raw: 0.25, reasons: ["The posting mentions a degree and your profile has no education entries."] };
  return { raw: 0.45, reasons: ["The posting mentions a higher degree level than the one on your profile."] };
}

function scoreLocation(
  job: MatchJob,
  preferences: MatchPreferences,
): { raw: number; reasons: string[]; disqualifiers: string[] } {
  const allowed = preferences.workModes;
  const disqualifiers: string[] = [];
  if (job.workMode !== "unknown" && allowed.length > 0 && !allowed.includes(job.workMode)) {
    disqualifiers.push(`Work mode "${job.workMode}" is outside your preferences.`);
  }
  if (job.workMode === "remote" && (allowed.length === 0 || allowed.includes("remote"))) {
    return { raw: 1, reasons: ["Remote work matches your preferences."], disqualifiers };
  }
  if (preferences.locations.length === 0) {
    return { raw: 0.7, reasons: ["No preferred locations are set."], disqualifiers };
  }
  const location = job.location.toLowerCase();
  const matched = preferences.locations.find((item) => {
    const preferred = item.toLowerCase();
    return location.includes(preferred) || preferred.includes(location);
  });
  if (matched) return { raw: 1, reasons: [`Location matches your preference "${matched}".`], disqualifiers };
  return { raw: 0.25, reasons: ["The job location does not match your preferred locations."], disqualifiers };
}

function scorePreferences(job: MatchJob, preferences: MatchPreferences): { raw: number; reasons: string[] } {
  const reasons: string[] = [];
  let employment = 0.7;
  if (job.employmentType && preferences.employmentTypes.length) {
    employment = preferences.employmentTypes.includes(job.employmentType) ? 1 : 0.2;
    reasons.push(
      employment === 1
        ? `Employment type ${job.employmentType.replaceAll("_", " ")} matches.`
        : `Employment type ${job.employmentType.replaceAll("_", " ")} differs from your preferences.`,
    );
  }
  let salary = 0.6;
  if (preferences.minSalary && job.salaryMax && job.salaryMax < preferences.minSalary) {
    salary = 0.15;
    reasons.push(`Listed pay is below your minimum of ${preferences.minSalary}.`);
  } else if (preferences.minSalary && job.salaryMin && job.salaryMin >= preferences.minSalary) {
    salary = 1;
    reasons.push("Listed pay meets your minimum.");
  } else if (preferences.minSalary) {
    reasons.push("The posting does not list enough salary data to compare.");
  }
  let industry = 0.7;
  if (preferences.industries.length) {
    if (preferences.industries.includes(job.industry)) {
      industry = 1;
      reasons.push(`Industry "${job.industry}" is one you prefer.`);
    } else if (job.industry === "other") {
      industry = 0.55;
      reasons.push("Industry could not be classified confidently.");
    } else {
      industry = 0.3;
      reasons.push(`Industry "${job.industry}" is outside your preferred industries.`);
    }
  }
  const targetHits = preferences.targetSkills.filter((skill) =>
    [...job.requiredSkills, ...job.preferredSkills].some((listed) => skillsMatch(skill, listed)),
  );
  let target = 0.6;
  if (targetHits.length) {
    target = 1;
    reasons.push(`The role lists skills you want to target: ${targetHits.slice(0, 5).join(", ")}.`);
  }
  if (reasons.length === 0) reasons.push("No extra preference conflicts were found.");
  return { raw: (employment + salary + industry + target) / 4, reasons };
}

function seniorityFloor(title: string): number | null {
  const text = title.toLowerCase();
  if (/\bintern\b/.test(text)) return 0;
  if (/\bjunior\b|\bjr\b|\bentry\b/.test(text)) return 1;
  if (/\blead\b/.test(text)) return 4;
  if (/\bsenior\b|\bsr\b|\bstaff\b/.test(text)) return 5;
  if (/\bprincipal\b|\bdirector\b|\bhead\b/.test(text)) return 8;
  return null;
}

function degreeRank(text: string): number {
  const value = text.toLowerCase();
  if (/ph\.?d|doctorate/.test(value)) return 4;
  if (/master|mba|m\.s\b|msc|m\.sc/.test(value)) return 3;
  if (/bachelor|b\.s\b|b\.tech|bsc|b\.sc|undergraduate/.test(value)) return 2;
  if (/associate|diploma/.test(value)) return 1;
  return 0;
}

function hasSkill(userSkills: string[], skill: string): boolean {
  return userSkills.some((owned) => skillsMatch(owned, skill));
}

function isExcludedCompany(company: string, excluded: string[]): boolean {
  const key = company.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return excluded.some((item) => item.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === key);
}

function formatYears(years: number): string {
  return `${years} year${years === 1 ? "" : "s"}`;
}

function uniqueNames(values: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(value);
  }
  return result;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function clampScore(value: number): number {
  return Math.min(100, Math.max(0, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
