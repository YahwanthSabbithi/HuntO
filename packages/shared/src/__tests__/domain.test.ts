import { describe, expect, it } from "@jest/globals";
import {
  buildAnswers,
  buildCoverLetter,
  buildTailoredResume,
  canonicalUrl,
  duplicateReason,
  fieldsFromGreenhouse,
  fingerprint,
  fromGreenhouse,
  fromRemoteOk,
  htmlToText,
  mapApplicationFields,
  mergeResumes,
  normalizeJobDraft,
  parseModelJson,
  parseResumeText,
  polishAccepted,
  publicHttpUrl,
  robotsAllows,
  sanitizeModelResume,
  scoreMatch,
  validateResumeModel,
  type MatchJob,
  type MatchPreferences,
  type MatchProfile,
  type MaterialProfile,
} from "../index";

const RESUME = `
Ada Lovelace
ada@example.com
+1 415 555 0134
London, UK
https://linkedin.com/in/ada
https://github.com/ada
https://ada.example

Summary
Engineer focused on TypeScript and distributed systems.

Experience
Senior Software Engineer | Analytical Engines
Jan 2020 - Present
Built TypeScript services and React interfaces for data pipelines.

Software Engineer | Difference Ltd
Jun 2016 - Dec 2019
Developed Python APIs and PostgreSQL models.

Education
University of London
B.S. Mathematics
2012 - 2016

Skills
TypeScript, React, Node.js, PostgreSQL, Python, Communication

Projects
Analytical Console
A React dashboard for pipeline health.

Certifications
AWS Certified Developer
Amazon
2021

Achievements
Reduced deployment time for the core service.
`;

describe("resume extraction", () => {
  it("extracts grounded sections from text", () => {
    const parsed = parseResumeText(RESUME, new Date("2026-12-10T00:00:00Z"));
    expect(parsed.fullName).toBe("Ada Lovelace");
    expect(parsed.email).toBe("ada@example.com");
    expect(parsed.experiences).toHaveLength(2);
    expect(parsed.experiences[0]?.company).toBe("Analytical Engines");
    expect(parsed.designation).toBe("Senior Software Engineer");
    expect(parsed.totalExperienceYears).toBe(10);
    expect(parsed.skills.map((skill) => skill.name)).toEqual(expect.arrayContaining(["TypeScript", "React", "Python"]));
    expect(parsed.educations[0]?.school).toBe("University of London");
    expect(parsed.projects[0]?.name).toBe("Analytical Console");
    expect(parsed.certifications[0]?.name).toBe("AWS Certified Developer");
  });

  it("drops qualifications a model invented", () => {
    const grounded = sanitizeModelResume(
      {
        fullName: "Ada Lovelace",
        skills: [
          { name: "TypeScript", category: "technical" },
          { name: "Kubernetes", category: "technical" },
        ],
        experiences: [{ company: "Analytical Engines", title: "Senior Software Engineer", description: "Invented a Nobel prize." }],
        achievements: ["Reduced deployment time for the core service.", "Won a Fields Medal"],
      },
      RESUME,
    );
    expect(grounded.skills.map((skill) => skill.name)).toContain("TypeScript");
    expect(grounded.skills.map((skill) => skill.name)).not.toContain("Kubernetes");
    expect(grounded.achievements.join(" ")).not.toMatch(/Fields Medal/);
    const merged = mergeResumes(parseResumeText(RESUME), grounded);
    expect(merged.skills.some((skill) => skill.name === "Kubernetes")).toBe(false);
  });
});

describe("job normalization and duplicates", () => {
  it("normalizes greenhouse html into the common schema", () => {
    const draft = fromGreenhouse("acme", {
      id: 42,
      title: "Backend Engineer",
      absolute_url: "https://boards.greenhouse.io/acme/jobs/42?utm_source=test",
      location: { name: "Remote - Canada" },
      content: "<h2>Requirements</h2><li>5 years TypeScript</li><li>PostgreSQL</li><h2>Responsibilities</h2><li>Design APIs</li>",
      updated_at: "2026-01-01T00:00:00Z",
    });
    expect(draft?.source).toBe("greenhouse");
    expect(draft?.requiredSkills).toEqual(expect.arrayContaining(["TypeScript", "PostgreSQL"]));
    expect(draft?.responsibilities.join(" ")).toMatch(/Design APIs/);
    expect(draft?.workMode).toBe("remote");
    expect(draft?.experienceText).toBe("5 years");
    expect(draft?.canonicalUrl).not.toMatch(/utm_source/);
    expect(htmlToText("<p>Hello</p>")).toBe("Hello");
  });

  it("parses salary and ignores the remoteok legal header", () => {
    expect(fromRemoteOk({ legal: "please" })).toBeNull();
    const draft = normalizeJobDraft({
      source: "remoteok",
      title: "Data Engineer",
      company: "Northwind",
      description: "SQL and Python. Salary $140k-$180k. Hybrid in Austin.",
      location: "Austin",
    });
    expect(draft?.salaryMin).toBe(140000);
    expect(draft?.salaryMax).toBe(180000);
    expect(draft?.workMode).toBe("hybrid");
  });

  it("detects duplicates without merging different offices", () => {
    const base = {
      source: "greenhouse",
      sourceJobId: "1",
      canonicalUrl: canonicalUrl("https://example.com/jobs/1?utm_campaign=spring"),
      fingerprint: fingerprint(["acme", "engineer", "berlin", "build apis"]),
      companyKey: "acme",
      title: "Software Engineer",
      locationKey: "berlin",
      workMode: "onsite",
    };
    expect(duplicateReason(base, { ...base, sourceJobId: "1" })).toBe("source_id");
    expect(duplicateReason(base, { ...base, source: "lever", sourceJobId: "9", canonicalUrl: base.canonicalUrl })).toBe("canonical_url");
    expect(
      duplicateReason(base, {
        ...base,
        source: "lever",
        sourceJobId: "9",
        canonicalUrl: "https://other.example/jobs/9",
        fingerprint: "different",
        title: "Sr Software Engineer",
        locationKey: "paris",
      }),
    ).toBeNull();
    expect(
      duplicateReason(base, {
        ...base,
        source: "lever",
        sourceJobId: "8",
        canonicalUrl: "",
        fingerprint: "different",
        title: "Software Engineer",
      }),
    ).toBe("fuzzy");
  });

  it("blocks private scrape targets and honors robots rules", () => {
    expect(publicHttpUrl("http://127.0.0.1/jobs").ok).toBe(false);
    expect(publicHttpUrl("https://example.com/jobs").ok).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /", "/jobs")).toBe(false);
    expect(robotsAllows("User-agent: *\nDisallow: /\nAllow: /jobs", "/jobs")).toBe(true);
    expect(robotsAllows("User-agent: *\nDisallow: /private", "/jobs")).toBe(true);
  });
});

describe("match scoring", () => {
  const profile: MatchProfile = {
    designation: "Software Engineer",
    totalExperienceYears: 6,
    summary: "Builds TypeScript services.",
    skills: [
      { name: "TypeScript", category: "technical" },
      { name: "React", category: "technical" },
      { name: "PostgreSQL", category: "technical" },
      { name: "Docker", category: "technical" },
    ],
    experiences: [{ title: "Software Engineer", company: "Analytical Engines", description: "Built TypeScript services and APIs." }],
    educations: [{ school: "University of London", degree: "B.S. Mathematics", field: "Mathematics" }],
    projects: [],
  };
  const preferences: MatchPreferences = {
    titles: ["Software Engineer"],
    locations: ["Remote"],
    workModes: ["remote"],
    minSalary: 100000,
    employmentTypes: ["full_time"],
    industries: ["software"],
    targetSkills: ["TypeScript"],
    excludedCompanies: ["Blocked Co"],
  };
  const job: MatchJob = {
    title: "Senior Software Engineer",
    company: "Acme",
    description: "Requirements\n5 years TypeScript\nPostgreSQL\nResponsibilities\nDesign APIs",
    responsibilities: ["Design APIs"],
    requiredSkills: ["TypeScript", "PostgreSQL", "Kubernetes"],
    preferredSkills: ["React"],
    experienceText: "5 years",
    location: "Remote",
    workMode: "remote",
    employmentType: "full_time",
    salaryMin: 140000,
    salaryMax: 180000,
    industry: "software",
  };

  it("explains a partial skill match and does not treat title overlap as sufficient", () => {
    const analysis = scoreMatch(profile, job, preferences);
    expect(analysis.score).toBeGreaterThan(40);
    expect(analysis.score).toBeLessThan(100);
    expect(analysis.missingSkills).toContain("Kubernetes");
    expect(analysis.matchedSkills).toEqual(expect.arrayContaining(["TypeScript", "React"]));
    expect(analysis.components.find((item) => item.key === "technicalSkills")?.reasons.join(" ")).toMatch(/Missing required skills/);
    expect(analysis.transferableSkills.length).toBeGreaterThan(0);
  });

  it("zeroes excluded companies and respects custom weights", () => {
    const blocked = scoreMatch(profile, { ...job, company: "Blocked Co" }, preferences);
    expect(blocked.score).toBe(0);
    expect(blocked.disqualifiers[0]).toMatch(/excluded/);
    const skillsOnly = scoreMatch(profile, job, preferences, {
      technicalSkills: 1,
      experience: 0,
      responsibilities: 0,
      designation: 0,
      education: 0,
      location: 0,
      preferences: 0,
    });
    const skills = skillsOnly.components.find((item) => item.key === "technicalSkills");
    expect(skills?.weight).toBe(1);
    expect(skillsOnly.score).toBe(Math.round(skills?.weighted ?? 0));
  });
});

describe("materials and application mapping", () => {
  const profile: MaterialProfile = {
    fullName: "Ada Lovelace",
    email: "ada@example.com",
    phone: "123",
    location: "London",
    linkedinUrl: "",
    githubUrl: "",
    portfolioUrl: "",
    designation: "Software Engineer",
    totalExperienceYears: 6,
    summary: "Engineer focused on TypeScript.",
    achievements: [],
    skills: [{ name: "TypeScript", category: "technical" }],
    experiences: [{ title: "Software Engineer", company: "Analytical Engines", description: "Built TypeScript services." }],
    educations: [],
    projects: [],
  };
  const job: MatchJob = {
    title: "Backend Engineer",
    company: "Acme",
    description: "Build APIs with TypeScript.",
    responsibilities: [],
    requiredSkills: ["TypeScript"],
    preferredSkills: [],
    experienceText: "",
    location: "Remote",
    workMode: "remote",
    employmentType: "full_time",
    salaryMin: null,
    salaryMax: null,
    industry: "software",
  };

  it("keeps tailored resumes and cover letters inside the profile", () => {
    const tailored = buildTailoredResume(profile, job);
    expect(tailored.skills).toEqual(["TypeScript"]);
    const letter = buildCoverLetter(profile, job, ["TypeScript"]);
    expect(letter).toMatch(/Analytical Engines/);
    expect(letter).not.toMatch(/Kubernetes/);
    const rejected = polishAccepted(letter, `${letter}\nI have 20 years of Kubernetes experience.`, profile);
    expect(rejected.ok).toBe(false);
    const answers = buildAnswers(profile, job, { minSalary: null, currency: "USD", noticePeriodDays: 30 });
    expect(answers.find((item) => item.questionKey === "salary")?.answer).toMatch(/posted range/);
    expect(answers.find((item) => item.questionKey === "notice")?.answer).toMatch(/30 days/);
  });

  it("maps known fields and stops on sensitive or legal questions", () => {
    const fields = fieldsFromGreenhouse([
      { label: "First Name", required: true, fields: [{ name: "first_name", type: "input_text" }] },
      { label: "Email", required: true, fields: [{ name: "email", type: "input_text" }] },
      { label: "Gender", required: true, fields: [{ name: "gender", type: "multi_value_single_select" }] },
      { label: "I agree to the terms", required: true, fields: [{ name: "terms", type: "input_text" }] },
    ]);
    const mapped = mapApplicationFields(fields, {
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@example.com",
      phone: "",
      location: "London",
      linkedinUrl: "",
      githubUrl: "",
      portfolioUrl: "",
    }, { authorizeLegal: false });
    expect(mapped.values.first_name).toBe("Ada");
    expect(mapped.values.email).toBe("ada@example.com");
    expect(mapped.sensitiveFields.map((field) => field.id)).toContain("gender");
    expect(mapped.missingRequired.map((field) => field.id)).toEqual(expect.arrayContaining(["gender", "terms"]));
    expect(mapped.values.gender).toBeUndefined();
    expect(mapped.values.terms).toBeUndefined();
  });
});

describe("llm response validation", () => {
  it("accepts fenced JSON and rejects prose", () => {
    const parsed = parseModelJson("```json\n{\"fullName\":\"Ada\"}\n```");
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(validateResumeModel(parsed.value).ok).toBe(true);
    expect(parseModelJson("I cannot do that").ok).toBe(false);
    expect(validateResumeModel({ skills: "nope" }).ok).toBe(false);
  });
});
