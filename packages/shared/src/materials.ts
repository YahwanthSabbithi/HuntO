import type { MatchJob, MatchProfile } from "./matching";
import { extractSkillNames, skillsMatch } from "./skills";
import { jaccard, tokens } from "./text";

export interface MaterialProfile extends MatchProfile {
  fullName: string;
  email: string;
  phone: string;
  location: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  achievements: string[];
  educations: { school: string; degree: string; field: string; startDate?: string; endDate?: string }[];
  experiences: { title: string; company: string; description: string; startDate?: string; endDate?: string; current?: boolean }[];
  projects: { name: string; description: string; url?: string }[];
}

export interface TailoredResume {
  headline: string;
  summary: string;
  skills: string[];
  experiences: MaterialProfile["experiences"];
  projects: MaterialProfile["projects"];
  educations: MaterialProfile["educations"];
  achievements: string[];
  selectedBecause: string[];
}

export interface GeneratedAnswer {
  questionKey: string;
  question: string;
  answer: string;
}

export function buildTailoredResume(profile: MaterialProfile, job: MatchJob): TailoredResume {
  const jobText = `${job.title} ${job.description} ${job.requiredSkills.join(" ")} ${job.responsibilities.join(" ")}`;
  const rankedSkills = [...profile.skills].sort((left, right) => skillRank(right.name, job) - skillRank(left.name, job));
  const experiences = [...profile.experiences].sort(
    (left, right) => overlap(right.title + right.description, jobText) - overlap(left.title + left.description, jobText),
  );
  const projects = [...profile.projects].sort(
    (left, right) => overlap(right.name + right.description, jobText) - overlap(left.name + left.description, jobText),
  );
  const selectedBecause = [
    rankedSkills[0] ? `Skills are ordered around ${job.title}.` : "No skills were available to reorder.",
    experiences[0] ? `Experience is ordered by overlap with ${job.company}.` : "No experience entries were available.",
  ];
  return {
    headline: profile.designation || job.title,
    summary: profile.summary,
    skills: rankedSkills.map((skill) => skill.name),
    experiences,
    projects,
    educations: profile.educations,
    achievements: profile.achievements,
    selectedBecause,
  };
}

export function renderResumeText(profile: MaterialProfile, tailored: TailoredResume): string {
  const lines = [
    profile.fullName,
    [profile.email, profile.phone, profile.location].filter(Boolean).join(" | "),
    [profile.linkedinUrl, profile.githubUrl, profile.portfolioUrl].filter(Boolean).join(" | "),
    "",
    tailored.headline,
    tailored.summary,
    "",
    "Skills",
    tailored.skills.join(", "),
    "",
    "Experience",
    ...tailored.experiences.flatMap((item) => [
      `${item.title}${item.company ? ` | ${item.company}` : ""}`,
      [item.startDate, item.endDate || (item.current ? "Present" : "")].filter(Boolean).join(" - "),
      item.description,
      "",
    ]),
    "Projects",
    ...tailored.projects.flatMap((item) => [`${item.name}${item.url ? ` (${item.url})` : ""}`, item.description, ""]),
    "Education",
    ...tailored.educations.map((item) => [item.school, item.degree, item.field].filter(Boolean).join(" — ")),
    "",
    "Achievements",
    ...tailored.achievements.map((item) => `- ${item}`),
  ];
  return lines.filter((line, index, all) => line !== "" || all[index - 1] !== "").join("\n").trim();
}

export function buildCoverLetter(profile: MaterialProfile, job: MatchJob, matchedSkills: string[]): string {
  const name = profile.fullName || "Applicant";
  const recent = profile.experiences[0];
  const skills = matchedSkills.filter((skill) => profile.skills.some((owned) => skillsMatch(owned.name, skill))).slice(0, 6);
  const paragraphs = [`Dear ${job.company} hiring team,`];
  const intro = profile.summary
    ? profile.summary
    : profile.designation
      ? `I am a ${profile.designation}${profile.totalExperienceYears ? ` with ${profile.totalExperienceYears} years of experience` : ""}.`
      : "I am applying with the experience listed on my profile.";
  paragraphs.push(`I am applying for the ${job.title} role. ${intro}`);
  if (recent?.title && recent.company) {
    const sentence = firstSentence(recent.description);
    paragraphs.push(
      `In my work as ${recent.title} at ${recent.company}${sentence ? `, ${lowerFirst(sentence)}` : "."}`,
    );
  }
  if (skills.length) paragraphs.push(`The skills from my background that align with this role include ${skills.join(", ")}.`);
  const project = profile.projects[0];
  if (project?.name) {
    paragraphs.push(`A relevant project from my profile is ${project.name}. ${firstSentence(project.description)}`.trim());
  }
  paragraphs.push(`Thank you for considering my application.\n${name}`);
  return paragraphs.join("\n\n");
}

export function buildAnswers(
  profile: MaterialProfile,
  job: MatchJob,
  options: { minSalary: number | null; currency: string; noticePeriodDays: number | null },
): GeneratedAnswer[] {
  const skills = profile.skills.slice(0, 6).map((skill) => skill.name);
  const recent = profile.experiences[0];
  const about = [
    profile.designation ? `I am a ${profile.designation}.` : "",
    profile.summary,
    recent ? `My recent role was ${recent.title} at ${recent.company}.` : "",
  ].filter(Boolean).join(" ");
  return [
    { questionKey: "about", question: "Tell us about yourself.", answer: about || "I have included my background in the attached resume." },
    {
      questionKey: "why_role",
      question: "Why are you interested in this position?",
      answer: `I am interested in the ${job.title} role because it aligns with my experience${skills.length ? ` in ${skills.join(", ")}` : ""}.`,
    },
    {
      questionKey: "why_company",
      question: "Why do you want to work here?",
      answer: `I want to work at ${job.company} on the ${job.title} role. ${firstSentence(job.description)}`.trim(),
    },
    {
      questionKey: "experience",
      question: "What relevant experience do you have?",
      answer: recent
        ? `As ${recent.title} at ${recent.company}, ${firstSentence(recent.description) || "I worked on the responsibilities listed in my resume."}`
        : "My resume lists the experience I can verify.",
    },
    {
      questionKey: "strengths",
      question: "What are your strengths?",
      answer: skills.length ? `Strengths I can support from my profile include ${skills.join(", ")}.` : "I would rather discuss strengths that are documented on my resume.",
    },
    {
      questionKey: "salary",
      question: "What is your expected salary?",
      answer: options.minSalary
        ? `My minimum expected salary is ${options.minSalary} ${options.currency}.`
        : "I would like to understand the posted range before naming a figure.",
    },
    {
      questionKey: "notice",
      question: "What is your notice period?",
      answer: options.noticePeriodDays === null
        ? "I can confirm my notice period after we discuss timing."
        : `My notice period is ${options.noticePeriodDays} days.`,
    },
  ];
}

export function polishAccepted(original: string, polished: string, profile: MaterialProfile): { ok: boolean; problems: string[] } {
  const problems: string[] = [];
  const allowedYears = [profile.totalExperienceYears];
  for (const match of polished.matchAll(/(\d+(?:\.\d+)?)\s*\+?\s*years\b/gi)) {
    const years = Number(match[1]);
    if (Number.isFinite(years) && years > Math.max(...allowedYears, 0)) {
      problems.push(`The draft mentions ${years} years, which is greater than the profile.`);
    }
  }
  const allowed = profile.skills.map((skill) => skill.name);
  for (const skill of extractSkillNames(polished)) {
    if (!allowed.some((item) => skillsMatch(item, skill)) && !original.toLowerCase().includes(skill.toLowerCase())) {
      problems.push(`The draft introduces ${skill}, which is not on the profile.`);
    }
  }
  return { ok: problems.length === 0, problems };
}

function skillRank(skill: string, job: MatchJob): number {
  if (job.requiredSkills.some((item) => skillsMatch(item, skill))) return 3;
  if (job.preferredSkills.some((item) => skillsMatch(item, skill))) return 2;
  if (job.description.toLowerCase().includes(skill.toLowerCase())) return 1;
  return 0;
}

function overlap(text: string, jobText: string): number {
  return jaccard(tokens(text), tokens(jobText));
}

function firstSentence(text: string): string {
  const sentence = text.split(/(?<=[.!?])\s+/)[0]?.trim() ?? "";
  return sentence;
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
