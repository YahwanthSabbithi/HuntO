import { execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import supertest from "supertest";

const directory = mkdtempSync(path.join(tmpdir(), "hunto-"));
process.env.DATABASE_URL = `file:${path.join(directory, "test.db").replace(/\\/g, "/")}`;
process.env.JWT_SECRET = "test-secret-value";
process.env.NODE_ENV = "test";
process.env.HUNTO_ALLOW_LIVE_APPLY = "true";
process.env.HUNTO_INLINE_WORKER = "true";
process.env.WORKER_ENABLED = "false";
process.env.WEB_ORIGIN = "http://localhost:3002";

const resume = `Ada Lovelace
ada@example.com
London, UK

Summary
Engineer focused on TypeScript.

Experience
Software Engineer | Analytical Engines
Jan 2020 - Present
Built TypeScript services.

Skills
TypeScript, PostgreSQL
`;

describe("HuntO workflow", () => {
  let request: ReturnType<typeof supertest>;
  let token = "";
  const originalFetch = global.fetch;

  beforeAll(async () => {
    execSync("npx prisma migrate deploy", {
      cwd: path.resolve("."),
      env: process.env,
      stdio: "pipe",
    });
    const { createServer } = await import("../server");
    request = supertest(createServer());
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it("registers, verifies, and rejects missing credentials", async () => {
    const response = await request.post("/api/v1/auth/register").send({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "correct-horse",
    });
    expect(response.status).toBe(201);
    token = response.body.data.token;
    expect(response.body.data.user.role).toBe("owner");
    const verificationUrl = new URL(response.body.data.verificationUrl);
    const verified = await request.post("/api/v1/auth/verify-email").send({ token: verificationUrl.searchParams.get("token") });
    expect(verified.body.data.emailVerified).toBe(true);
    const missing = await request.get("/api/v1/profile");
    expect(missing.status).toBe(401);
  });

  it("stores a profile, resume, discovered jobs, and an explainable match", async () => {
    const auth = { Authorization: `Bearer ${token}` };
    const profile = await request.put("/api/v1/profile").set(auth).send({
      fullName: "Ada Lovelace",
      location: "London",
      designation: "Software Engineer",
      totalExperienceYears: 6,
      summary: "Engineer focused on TypeScript.",
      skills: [{ name: "TypeScript", category: "technical" }, { name: "PostgreSQL", category: "technical" }, { name: "Docker", category: "technical" }],
      experiences: [{ company: "Analytical Engines", title: "Software Engineer", description: "Built TypeScript services and APIs.", current: true, startDate: "2020" }],
    });
    expect(profile.status).toBe(200);
    await request.put("/api/v1/preferences").set(auth).send({
      titles: ["Software Engineer"],
      locations: ["Remote"],
      workModes: ["remote"],
      employmentTypes: ["full_time"],
      industries: ["software"],
      targetSkills: ["TypeScript"],
      excludedCompanies: ["Blocked Co"],
      minMatchScore: 40,
    });
    const onboarded = await request.post("/api/v1/onboarding/complete").set(auth);
    expect(onboarded.body.data.onboardingCompleted).toBe(true);

    const uploaded = await request.post("/api/v1/resumes").set(auth).attach("resume", Buffer.from(resume), "resume.txt");
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.data.parsed.email).toBe("ada@example.com");
    expect(uploaded.body.data.aiStatus).toBe("rules");

    const source = await request.post("/api/v1/sources").set(auth).send({
      kind: "json",
      name: "Fixture board",
      enabled: true,
      config: {
        jobs: [
          { id: "1", title: "Backend Engineer", company: "Acme", location: "Remote", url: "https://example.com/jobs/1", description: "Requirements\nTypeScript\nPostgreSQL\n5 years\nResponsibilities\nDesign APIs" },
          { id: "1b", title: "Backend Engineer", company: "Acme", location: "Remote", url: "https://example.com/jobs/1?utm_source=test", description: "Requirements\nTypeScript\nPostgreSQL\n5 years\nResponsibilities\nDesign APIs" },
        ],
      },
    });
    expect(source.status).toBe(201);
    const discovered = await request.post("/api/v1/jobs/discover").set(auth).send({ sourceId: source.body.data.id });
    expect(discovered.status).toBe(202);
    const task = await request.get(`/api/v1/ai/tasks/${discovered.body.data.taskId}`).set(auth);
    expect(task.body.data.status).toBe("completed");
    const jobs = await request.get("/api/v1/jobs?q=backend").set(auth);
    expect(jobs.body.meta.total).toBe(1);

    await request.post("/api/v1/matches/run").set(auth);
    const matches = await request.get("/api/v1/matches?minScore=1").set(auth);
    expect(matches.body.data[0].match.score).toBeGreaterThan(0);
    expect(matches.body.data[0].match.analysis.missingSkills.length + matches.body.data[0].match.analysis.matchedSkills.length).toBeGreaterThan(0);
    const shortlist = await request.post(`/api/v1/matches/${matches.body.data[0].match.id}/shortlist`).set(auth);
    expect(shortlist.status).toBe(200);
    const prepared = await request.post(`/api/v1/applications/${shortlist.body.data.applicationId}/prepare`).set(auth);
    expect(prepared.status).toBe(200);
    expect(prepared.body.data.coverLetterId).toBeTruthy();
    expect(prepared.body.data.answers.length).toBeGreaterThan(0);
    const manual = await request.post(`/api/v1/applications/${shortlist.body.data.applicationId}/submit`).set(auth);
    expect(manual.body.data.submitted).toBe(false);
    expect(manual.body.data.submissionStatus).not.toBe("platform_confirmed");

    const analytics = await request.get("/api/v1/analytics").set(auth);
    expect(analytics.body.data.totals.catalogJobs).toBeGreaterThan(0);
    expect(analytics.body.data.charts.matchScores).toHaveLength(5);
  });

  it("submits only when the employer endpoint confirms", async () => {
    const auth = { Authorization: `Bearer ${token}` };
    await request.put("/api/v1/settings").set(auth).send({
      authorizeAutoSubmit: false,
      authorizeLegalDeclarations: false,
      allowedPlatforms: ["greenhouse"],
      shareUsageAnalytics: false,
      weights: { technicalSkills: 1 },
    });
    const source = await request.post("/api/v1/sources").set(auth).send({
      kind: "greenhouse",
      name: "Acme board",
      enabled: false,
      config: { board: "acme" },
      apiKey: "board-key",
    });
    const { getDb } = await import("../db");
    const job = await getDb().job.create({
      data: {
        sourceId: source.body.data.id,
        source: "greenhouse",
        sourceJobId: "99",
        title: "Platform Engineer",
        company: "Acme",
        companyKey: "acme",
        titleKey: "platform engineer",
        description: "TypeScript platform work",
        fingerprint: "greenhouse-99",
        canonicalUrl: "https://boards.greenhouse.io/acme/jobs/99",
        originalUrl: "https://boards.greenhouse.io/acme/jobs/99",
        applicationUrl: "https://boards.greenhouse.io/acme/jobs/99",
        applyMetaJson: JSON.stringify({ greenhouse: { board: "acme", jobId: "99" } }),
        status: "active",
        workMode: "remote",
        location: "Remote",
        locationKey: "remote",
        requiredSkillsJson: JSON.stringify(["TypeScript"]),
      },
    });
    const posts: string[] = [];
    global.fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (method === "POST") posts.push(url);
      if (method === "GET") {
        return new Response(JSON.stringify({
          questions: [
            { label: "First Name", required: true, fields: [{ name: "first_name", type: "input_text" }] },
            { label: "Email", required: true, fields: [{ name: "email", type: "input_text" }] },
          ],
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ success: true, id: "gh_1" }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const created = await request.post("/api/v1/applications").set(auth).send({ jobId: job.id, mode: "assisted" });
    await request.post(`/api/v1/applications/${created.body.data.id}/prepare`).set(auth);
    const submitted = await request.post(`/api/v1/applications/${created.body.data.id}/submit`).set(auth);
    expect(submitted.body.data.submitted).toBe(true);
    expect(submitted.body.data.submissionStatus).toBe("platform_confirmed");
    expect(submitted.body.data.reference).toBe("gh_1");
    expect(posts).toHaveLength(1);
    const duplicate = await request.post(`/api/v1/applications/${created.body.data.id}/submit`).set(auth);
    expect(duplicate.status).toBe(409);

    global.fetch = async (_input, init) => {
      if ((init?.method ?? "GET") === "POST") posts.push("blocked");
      return new Response(JSON.stringify({
        questions: [
          { label: "Gender", required: true, fields: [{ name: "gender", type: "select" }] },
          { label: "Email", required: true, fields: [{ name: "email", type: "input_text" }] },
        ],
      }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const sensitiveJob = await getDb().job.create({
      data: {
        sourceId: source.body.data.id,
        source: "greenhouse",
        sourceJobId: "100",
        title: "Support Engineer",
        company: "Acme",
        companyKey: "acme",
        titleKey: "support engineer",
        description: "Help customers",
        fingerprint: "greenhouse-100",
        canonicalUrl: "https://boards.greenhouse.io/acme/jobs/100",
        originalUrl: "https://boards.greenhouse.io/acme/jobs/100",
        applicationUrl: "https://boards.greenhouse.io/acme/jobs/100",
        applyMetaJson: JSON.stringify({ greenhouse: { board: "acme", jobId: "100" } }),
        status: "active",
        location: "Remote",
        locationKey: "remote",
        workMode: "remote",
      },
    });
    const second = await request.post("/api/v1/applications").set(auth).send({ jobId: sensitiveJob.id, mode: "assisted" });
    await request.post(`/api/v1/applications/${second.body.data.id}/prepare`).set(auth);
    const held = await request.post(`/api/v1/applications/${second.body.data.id}/submit`).set(auth);
    expect(held.body.data.submitted).toBe(false);
    expect(held.body.data.status).toBe("pending_review");
    expect(posts.filter((item) => item === "blocked")).toHaveLength(0);
    const marked = await request.patch(`/api/v1/applications/${second.body.data.id}`).set(auth).send({ status: "applied" });
    expect(marked.body.data.submissionStatus).toBe("user_confirmed");
  });
});
