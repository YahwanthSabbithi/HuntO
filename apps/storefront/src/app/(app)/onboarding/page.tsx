"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner } from "../../../components/chrome";
import { api, messageOf } from "../../../lib/api";
import { splitList } from "../../../lib/format";
import { useSession } from "../../../lib/session";

export default function OnboardingPage() {
  const { token, refresh, signOut } = useSession();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [designation, setDesignation] = useState("");
  const [years, setYears] = useState(0);
  const [skills, setSkills] = useState("");
  const [softSkills, setSoftSkills] = useState("");
  const [company, setCompany] = useState("");
  const [title, setTitle] = useState("");
  const [school, setSchool] = useState("");
  const [degree, setDegree] = useState("");
  const [titles, setTitles] = useState("");
  const [locations, setLocations] = useState("");
  const [remote, setRemote] = useState(true);
  const [hybrid, setHybrid] = useState(true);
  const [onsite, setOnsite] = useState(true);
  const [salary, setSalary] = useState("");
  const [notice, setNotice] = useState("");
  const [excluded, setExcluded] = useState("");

  async function finish() {
    if (!token) return;
    setPending(true);
    setError("");
    try {
      await api("/api/v1/profile", {
        method: "PUT",
        token,
        body: {
          fullName,
          phone,
          location,
          linkedinUrl,
          githubUrl,
          portfolioUrl,
          designation,
          totalExperienceYears: years,
          summary: "",
          softSkills: splitList(softSkills),
          achievements: [],
          skills: splitList(skills).map((name) => ({ name, category: "technical", level: "" })),
          experiences: company && title ? [{ company, title, location, startDate: "", endDate: "", current: true, description: "" }] : [],
          educations: school ? [{ school, degree, field: "", startDate: "", endDate: "" }] : [],
          certifications: [],
          projects: [],
        },
      });
      const modes = [remote ? "remote" : "", hybrid ? "hybrid" : "", onsite ? "onsite" : ""].filter(Boolean);
      await api("/api/v1/preferences", {
        method: "PUT",
        token,
        body: {
          titles: splitList(titles),
          locations: splitList(locations),
          workModes: modes.length ? modes : ["remote"],
          minSalary: salary ? Number(salary) : null,
          currency: "USD",
          employmentTypes: ["full_time"],
          experienceLevel: "",
          industries: [],
          noticePeriodDays: notice ? Number(notice) : null,
          targetSkills: splitList(skills),
          excludedCompanies: splitList(excluded),
          applicationMode: "manual",
          dailyApplicationLimit: 5,
          minMatchScore: 60,
        },
      });
      await api("/api/v1/onboarding/complete", { method: "POST", token });
      await refresh();
      router.push("/dashboard");
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth-card">
        <div className="spread">
          <span className="brand">HuntO</span>
          <button className="btn-ghost" type="button" onClick={() => { void signOut().then(() => router.push("/")); }}>Log out</button>
        </div>
        <p className="kicker">Step {step + 1} of 3</p>
        <h1>{["About you", "Work so far", "What you want next"][step]}</h1>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        {step === 0 ? (
          <div className="stack">
            <label>Full name<input value={fullName} onChange={(event) => setFullName(event.target.value)} required /></label>
            <label>Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <label>Location<input value={location} onChange={(event) => setLocation(event.target.value)} /></label>
            <label>LinkedIn URL<input value={linkedinUrl} onChange={(event) => setLinkedinUrl(event.target.value)} placeholder="https://" /></label>
            <label>GitHub URL<input value={githubUrl} onChange={(event) => setGithubUrl(event.target.value)} placeholder="https://" /></label>
            <label>Portfolio URL<input value={portfolioUrl} onChange={(event) => setPortfolioUrl(event.target.value)} placeholder="https://" /></label>
          </div>
        ) : null}
        {step === 1 ? (
          <div className="stack">
            <label>Current designation<input value={designation} onChange={(event) => setDesignation(event.target.value)} /></label>
            <label>Years of experience<input type="number" min={0} max={60} value={years} onChange={(event) => setYears(Number(event.target.value))} /></label>
            <label>Technical skills, comma separated<textarea value={skills} onChange={(event) => setSkills(event.target.value)} /></label>
            <label>Soft skills, comma separated<input value={softSkills} onChange={(event) => setSoftSkills(event.target.value)} /></label>
            <label>Recent company<input value={company} onChange={(event) => setCompany(event.target.value)} /></label>
            <label>Recent title<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label>School<input value={school} onChange={(event) => setSchool(event.target.value)} /></label>
            <label>Degree<input value={degree} onChange={(event) => setDegree(event.target.value)} /></label>
          </div>
        ) : null}
        {step === 2 ? (
          <div className="stack">
            <label>Preferred titles, comma separated<input value={titles} onChange={(event) => setTitles(event.target.value)} /></label>
            <label>Preferred locations<input value={locations} onChange={(event) => setLocations(event.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={remote} onChange={(event) => setRemote(event.target.checked)} /> Remote</label>
            <label className="check"><input type="checkbox" checked={hybrid} onChange={(event) => setHybrid(event.target.checked)} /> Hybrid</label>
            <label className="check"><input type="checkbox" checked={onsite} onChange={(event) => setOnsite(event.target.checked)} /> Onsite</label>
            <label>Minimum salary<input type="number" min={0} value={salary} onChange={(event) => setSalary(event.target.value)} /></label>
            <label>Notice period in days<input type="number" min={0} value={notice} onChange={(event) => setNotice(event.target.value)} /></label>
            <label>Companies to exclude<input value={excluded} onChange={(event) => setExcluded(event.target.value)} /></label>
          </div>
        ) : null}
        <div className="actions">
          {step > 0 ? <button className="btn-ghost" type="button" onClick={() => setStep(step - 1)}>Back</button> : null}
          {step < 2 ? <button className="btn" type="button" onClick={() => setStep(step + 1)} disabled={step === 0 && !fullName.trim()}>Continue</button> : (
            <button className="btn" type="button" disabled={pending || !fullName.trim()} onClick={() => { void finish(); }}>{pending ? "Saving…" : "Finish"}</button>
          )}
        </div>
      </div>
    </main>
  );
}
