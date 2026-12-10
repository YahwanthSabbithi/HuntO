"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Banner, useBusy } from "../../../components/chrome";
import { api, messageOf, waitForTask } from "../../../lib/api";
import { joinList, splitList } from "../../../lib/format";
import { useSession } from "../../../lib/session";
import type { Preferences, Profile, Provider, Settings, Source } from "../../../lib/types";

const TABS = ["Profile", "Preferences", "Automation", "Sources", "Models", "Privacy"] as const;

const emptyProfile = (): Profile => ({
  email: "", fullName: "", phone: "", location: "", linkedinUrl: "", githubUrl: "", portfolioUrl: "",
  designation: "", totalExperienceYears: 0, summary: "", softSkills: [], achievements: [],
  experiences: [], educations: [], skills: [], certifications: [], projects: [],
});

export default function SettingsPage() {
  const { token, user, refresh, signOut } = useSession();
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Profile");
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [usage, setUsage] = useState<Array<{ id: string; provider: string; task: string; createdAt: string }>>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = useBusy();
  const [kind, setKind] = useState("greenhouse");
  const [sourceName, setSourceName] = useState("");
  const [board, setBoard] = useState("");
  const [jobsJson, setJobsJson] = useState("[{\"id\":\"1\",\"title\":\"Engineer\",\"company\":\"Example\",\"description\":\"TypeScript and React\",\"location\":\"Remote\",\"url\":\"https://example.com/jobs/1\"}]");
  const [apiKey, setApiKey] = useState("");

  function load() {
    if (!token) return;
    api<Profile>("/api/v1/profile", { token }).then((result) => setProfile(result.data)).catch((caught) => setError(messageOf(caught)));
    api<Preferences>("/api/v1/preferences", { token }).then((result) => setPreferences(result.data)).catch((caught) => setError(messageOf(caught)));
    api<Settings>("/api/v1/settings", { token }).then((result) => setSettings(result.data)).catch((caught) => setError(messageOf(caught)));
    api<Source[]>("/api/v1/sources", { token }).then((result) => setSources(result.data)).catch(() => undefined);
    api<Provider[]>("/api/v1/ai/providers", { token }).then((result) => setProviders(result.data)).catch(() => undefined);
    if (user?.role === "owner") api<Array<{ id: string; provider: string; task: string; createdAt: string }>>("/api/v1/ai/usage", { token }).then((result) => setUsage(result.data)).catch(() => undefined);
  }
  useEffect(load, [token, user?.role]);

  function saveProfile() {
    if (!token) return;
    busy.run(async () => {
      const technical = profile.skills.filter((skill) => skill.category !== "soft" && skill.name.trim());
      await api("/api/v1/profile", {
        method: "PUT",
        token,
        body: {
          ...profile,
          skills: technical.map((skill) => ({ name: skill.name, category: "technical", level: skill.level ?? "" })),
          experiences: profile.experiences.filter((item) => item.company && item.title),
          educations: profile.educations.filter((item) => item.school),
          projects: profile.projects.filter((item) => item.name),
          certifications: profile.certifications.filter((item) => item.name),
        },
      });
      setNotice("Profile saved.");
      await refresh();
    });
  }

  return (
    <section className="page">
      <div>
        <p className="kicker">Settings</p>
        <h1>Account</h1>
      </div>
      <div className="tabs">
        {TABS.map((item) => <button key={item} className={item === tab ? "btn" : "btn-ghost"} type="button" onClick={() => setTab(item)}>{item}</button>)}
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {busy.error ? <Banner tone="bad">{busy.error}</Banner> : null}
      {notice ? <Banner>{notice}</Banner> : null}

      {tab === "Profile" ? (
        <div className="panel stack">
          <label>Full name<input value={profile.fullName} onChange={(event) => setProfile({ ...profile, fullName: event.target.value })} /></label>
          <label>Phone<input value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></label>
          <label>Location<input value={profile.location} onChange={(event) => setProfile({ ...profile, location: event.target.value })} /></label>
          <label>LinkedIn<input value={profile.linkedinUrl} onChange={(event) => setProfile({ ...profile, linkedinUrl: event.target.value })} /></label>
          <label>GitHub<input value={profile.githubUrl} onChange={(event) => setProfile({ ...profile, githubUrl: event.target.value })} /></label>
          <label>Portfolio<input value={profile.portfolioUrl} onChange={(event) => setProfile({ ...profile, portfolioUrl: event.target.value })} /></label>
          <label>Designation<input value={profile.designation} onChange={(event) => setProfile({ ...profile, designation: event.target.value })} /></label>
          <label>Years<input type="number" min={0} value={profile.totalExperienceYears} onChange={(event) => setProfile({ ...profile, totalExperienceYears: Number(event.target.value) })} /></label>
          <label>Summary<textarea value={profile.summary} onChange={(event) => setProfile({ ...profile, summary: event.target.value })} /></label>
          <label>Technical skills<textarea value={profile.skills.filter((skill) => skill.category !== "soft").map((skill) => skill.name).join(", ")} onChange={(event) => setProfile({ ...profile, skills: splitList(event.target.value).map((name) => ({ name, category: "technical", level: "" })) })} /></label>
          <label>Soft skills<input value={joinList(profile.softSkills)} onChange={(event) => setProfile({ ...profile, softSkills: splitList(event.target.value) })} /></label>
          <label>Achievements, one per line<textarea value={profile.achievements.join("\n")} onChange={(event) => setProfile({ ...profile, achievements: event.target.value.split("\n").map((item) => item.trim()).filter(Boolean) })} /></label>
          <h3>Experience</h3>
          {profile.experiences.map((item, index) => (
            <div className="stack" key={`${item.company}-${index}`}>
              <input placeholder="Company" value={item.company} onChange={(event) => setProfile({ ...profile, experiences: profile.experiences.map((row, i) => i === index ? { ...row, company: event.target.value } : row) })} />
              <input placeholder="Title" value={item.title} onChange={(event) => setProfile({ ...profile, experiences: profile.experiences.map((row, i) => i === index ? { ...row, title: event.target.value } : row) })} />
              <textarea placeholder="Description" value={item.description} onChange={(event) => setProfile({ ...profile, experiences: profile.experiences.map((row, i) => i === index ? { ...row, description: event.target.value } : row) })} />
            </div>
          ))}
          <button className="btn-ghost" type="button" onClick={() => setProfile({ ...profile, experiences: [...profile.experiences, { company: "", title: "", location: "", startDate: "", endDate: "", current: false, description: "" }] })}>Add role</button>
          <h3>Education</h3>
          {profile.educations.map((item, index) => (
            <input key={`${item.school}-${index}`} placeholder="School" value={item.school} onChange={(event) => setProfile({ ...profile, educations: profile.educations.map((row, i) => i === index ? { ...row, school: event.target.value } : row) })} />
          ))}
          <button className="btn-ghost" type="button" onClick={() => setProfile({ ...profile, educations: [...profile.educations, { school: "", degree: "", field: "", startDate: "", endDate: "" }] })}>Add school</button>
          <button className="btn" type="button" disabled={busy.pending} onClick={saveProfile}>Save profile</button>
          {!user?.emailVerified ? <button className="btn-ghost" type="button" onClick={() => busy.run(async () => {
            if (!token) return;
            const result = await api<{ verificationUrl?: string }>("/api/v1/auth/resend-verification", { method: "POST", token });
            setNotice(result.data.verificationUrl ? `Verification link: ${result.data.verificationUrl}` : "Verification email queued.");
          })}>Resend verification</button> : <p className="muted">Email verified.</p>}
        </div>
      ) : null}

      {tab === "Preferences" && preferences ? (
        <form className="panel stack" onSubmit={(event) => {
          event.preventDefault();
          if (!token) return;
          busy.run(async () => {
            const saved = await api<Preferences>("/api/v1/preferences", { method: "PUT", token, body: preferences });
            setPreferences(saved.data);
            setNotice("Preferences saved.");
          });
        }}>
          <label>Titles<input value={joinList(preferences.titles)} onChange={(event) => setPreferences({ ...preferences, titles: splitList(event.target.value) })} /></label>
          <label>Locations<input value={joinList(preferences.locations)} onChange={(event) => setPreferences({ ...preferences, locations: splitList(event.target.value) })} /></label>
          <label>Industries<input value={joinList(preferences.industries)} onChange={(event) => setPreferences({ ...preferences, industries: splitList(event.target.value) })} /></label>
          <label>Target skills<input value={joinList(preferences.targetSkills)} onChange={(event) => setPreferences({ ...preferences, targetSkills: splitList(event.target.value) })} /></label>
          <label>Excluded companies<input value={joinList(preferences.excludedCompanies)} onChange={(event) => setPreferences({ ...preferences, excludedCompanies: splitList(event.target.value) })} /></label>
          <label>Minimum salary<input type="number" value={preferences.minSalary ?? ""} onChange={(event) => setPreferences({ ...preferences, minSalary: event.target.value ? Number(event.target.value) : null })} /></label>
          <label>Notice period days<input type="number" value={preferences.noticePeriodDays ?? ""} onChange={(event) => setPreferences({ ...preferences, noticePeriodDays: event.target.value ? Number(event.target.value) : null })} /></label>
          <label>Experience level<input value={preferences.experienceLevel} onChange={(event) => setPreferences({ ...preferences, experienceLevel: event.target.value })} /></label>
          <label>Minimum match score<input type="number" min={0} max={100} value={preferences.minMatchScore} onChange={(event) => setPreferences({ ...preferences, minMatchScore: Number(event.target.value) })} /></label>
          <label>Daily application limit<input type="number" min={1} max={25} value={preferences.dailyApplicationLimit} onChange={(event) => setPreferences({ ...preferences, dailyApplicationLimit: Number(event.target.value) })} /></label>
          <label>Application mode
            <select value={preferences.applicationMode} onChange={(event) => setPreferences({ ...preferences, applicationMode: event.target.value as Preferences["applicationMode"] })}>
              <option value="manual">Manual</option>
              <option value="assisted">Assisted</option>
              <option value="automated">Authorized automation</option>
            </select>
          </label>
          {(["remote", "hybrid", "onsite"] as const).map((mode) => (
            <label className="check" key={mode}><input type="checkbox" checked={preferences.workModes.includes(mode)} onChange={(event) => setPreferences({ ...preferences, workModes: event.target.checked ? [...preferences.workModes, mode] : preferences.workModes.filter((item) => item !== mode) })} /> {mode}</label>
          ))}
          <button className="btn" type="submit" disabled={busy.pending}>Save preferences</button>
        </form>
      ) : null}

      {tab === "Automation" && settings ? (
        <form className="panel stack" onSubmit={(event) => {
          event.preventDefault();
          if (!token) return;
          busy.run(async () => {
            const saved = await api<Settings>("/api/v1/settings", { method: "PUT", token, body: settings });
            setSettings(saved.data);
            setNotice("Automation settings saved.");
          });
        }}>
          <p>Authorized automation submits only when this account allows it, the server has live apply enabled, and the Greenhouse board has an employer API key. Unexpected or sensitive fields stop for review.</p>
          <label className="check"><input type="checkbox" checked={settings.authorizeAutoSubmit} onChange={(event) => setSettings({ ...settings, authorizeAutoSubmit: event.target.checked })} /> Allow automatic submission</label>
          <label className="check"><input type="checkbox" checked={settings.authorizeLegalDeclarations} onChange={(event) => setSettings({ ...settings, authorizeLegalDeclarations: event.target.checked })} /> I explicitly authorize legal declarations on supported forms</label>
          <label className="check"><input type="checkbox" checked={settings.allowedPlatforms.includes("greenhouse")} onChange={(event) => setSettings({ ...settings, allowedPlatforms: event.target.checked ? ["greenhouse"] : [] })} /> Allow Greenhouse</label>
          <h3>Match weights</h3>
          {(["technicalSkills", "experience", "responsibilities", "designation", "education", "location", "preferences"] as const).map((key) => (
            <label key={key}>{key}<input type="number" min={0} max={1} step={0.05} value={settings.weights[key] ?? ""} placeholder="default" onChange={(event) => setSettings({ ...settings, weights: { ...settings.weights, [key]: event.target.value === "" ? undefined : Number(event.target.value) } })} /></label>
          ))}
          <button className="btn" type="submit">Save automation</button>
        </form>
      ) : null}

      {tab === "Sources" ? (
        <div className="stack">
          <form className="panel stack" onSubmit={(event) => {
            event.preventDefault();
            if (!token) return;
            busy.run(async () => {
              const config: Record<string, unknown> = {};
              if (kind === "json") config.jobs = JSON.parse(jobsJson);
              else if (kind === "jsonld") config.url = board;
              else if (kind === "lever") config.site = board;
              else if (kind === "greenhouse" || kind === "ashby") config.board = board;
              await api("/api/v1/sources", { method: "POST", token, body: { kind, name: sourceName, enabled: true, config, apiKey: apiKey || undefined } });
              setSourceName("");
              setApiKey("");
              setNotice("Source added.");
              load();
            });
          }}>
            <h2>Add a source</h2>
            <label>Name<input value={sourceName} onChange={(event) => setSourceName(event.target.value)} required /></label>
            <label>Kind
              <select value={kind} onChange={(event) => setKind(event.target.value)}>
                {["greenhouse", "lever", "ashby", "remoteok", "arbeitnow", "json", "jsonld"].map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
            {kind === "json" ? <label>Jobs JSON<textarea value={jobsJson} onChange={(event) => setJobsJson(event.target.value)} /></label> : kind === "remoteok" || kind === "arbeitnow" ? null : (
              <label>{kind === "jsonld" ? "Public page URL" : kind === "lever" ? "Lever site" : "Board token"}<input value={board} onChange={(event) => setBoard(event.target.value)} /></label>
            )}
            <label>Employer API key, only for live Greenhouse submit<input value={apiKey} onChange={(event) => setApiKey(event.target.value)} type="password" autoComplete="off" /></label>
            <button className="btn" type="submit">Add source</button>
          </form>
          {sources.map((source) => (
            <article className="panel" key={source.id}>
              <div className="spread">
                <div>
                  <b>{source.name}</b>
                  <p className="muted">{source.kind} · {source.enabled ? "enabled" : "paused"} · {source.shared ? "shared" : "yours"} · last {source.lastStatus || "never run"}{source.hasSecret ? " · key stored" : ""}</p>
                  {source.lastError ? <p>{source.lastError}</p> : null}
                </div>
                <div className="actions">
                  <button className="btn" type="button" onClick={() => {
                    if (!token) return;
                    busy.run(async () => {
                      const queued = await api<{ taskId: string }>("/api/v1/jobs/discover", { method: "POST", token, body: { sourceId: source.id } });
                      const task = await waitForTask(token, queued.data.taskId);
                      if (task.status === "failed") throw new Error(task.lastError || "Discovery failed.");
                      setNotice(`${source.name} discovery ${task.status}.`);
                      load();
                    });
                  }}>Discover</button>
                  <button className="btn-ghost" type="button" onClick={() => {
                    if (!token) return;
                    api(`/api/v1/sources/${source.id}`, { method: "PATCH", token, body: { enabled: !source.enabled } }).then(load).catch((caught) => setError(messageOf(caught)));
                  }}>{source.enabled ? "Pause" : "Enable"}</button>
                  <button className="btn-danger" type="button" onClick={() => {
                    if (!token) return;
                    api(`/api/v1/sources/${source.id}`, { method: "DELETE", token }).then(load).catch((caught) => setError(messageOf(caught)));
                  }}>Delete</button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : null}

      {tab === "Models" ? (
        <div className="stack">
          <p className="muted">Keys stay encrypted on the server. Only the owner can change them. Matching still runs with rules when every provider is empty.</p>
          {providers.map((provider) => (
            <form key={provider.name} className="panel stack" onSubmit={(event) => {
              event.preventDefault();
              if (!token || user?.role !== "owner") return;
              const form = new FormData(event.currentTarget);
              busy.run(async () => {
                await api(`/api/v1/ai/providers/${provider.name}`, {
                  method: "PUT",
                  token,
                  body: {
                    enabled: form.get("enabled") === "on",
                    model: form.get("model"),
                    baseUrl: form.get("baseUrl"),
                    ...(String(form.get("apiKey") ?? "") ? { apiKey: form.get("apiKey") } : {}),
                  },
                });
                setNotice(`${provider.name} updated.`);
                load();
              });
            }}>
              <b>{provider.name}</b>
              <p className="muted">{provider.configured ? `Key ending ${provider.keyHint || "saved"}` : "No key"} · priority {provider.priority}</p>
              <label className="check"><input name="enabled" type="checkbox" defaultChecked={provider.enabled} disabled={user?.role !== "owner"} /> Enabled</label>
              <label>Model<input name="model" defaultValue={provider.model} disabled={user?.role !== "owner"} /></label>
              <label>Base URL<input name="baseUrl" defaultValue={provider.baseUrl} disabled={user?.role !== "owner"} /></label>
              {user?.role === "owner" ? <label>Replace API key<input name="apiKey" type="password" autoComplete="off" /></label> : null}
              {user?.role === "owner" ? <button className="btn" type="submit">Save provider</button> : <p className="muted">Ask the server owner to change provider keys.</p>}
            </form>
          ))}
          {user?.role === "owner" ? (
            <article className="panel">
              <h3>Recent usage</h3>
              {usage.length === 0 ? <p className="muted">No model calls recorded.</p> : usage.slice(0, 12).map((row) => <p key={row.id}>{row.provider} · {row.task} · {row.createdAt}</p>)}
            </article>
          ) : null}
        </div>
      ) : null}

      {tab === "Privacy" && settings ? (
        <div className="panel stack">
          <label className="check"><input type="checkbox" checked={settings.shareUsageAnalytics} onChange={(event) => setSettings({ ...settings, shareUsageAnalytics: event.target.checked })} /> Record that this account allows anonymous product analytics flags</label>
          <button className="btn" type="button" onClick={() => {
            if (!token) return;
            busy.run(async () => {
              await api("/api/v1/settings", { method: "PUT", token, body: settings });
              setNotice("Privacy choice saved.");
            });
          }}>Save privacy</button>
          <p>Deleting the account removes the profile, resumes, matches, and applications stored for this user.</p>
          <button className="btn-danger" type="button" onClick={() => {
            if (!token || !window.confirm("Delete this account and its stored data?")) return;
            busy.run(async () => {
              await api("/api/v1/settings/account", { method: "DELETE", token });
              await signOut();
              router.push("/");
            });
          }}>Delete account</button>
        </div>
      ) : null}
    </section>
  );
}
