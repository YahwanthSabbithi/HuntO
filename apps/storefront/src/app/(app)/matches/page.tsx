"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Banner, Empty, useBusy } from "../../../components/chrome";
import { api, messageOf, waitForTask } from "../../../lib/api";
import { useSession } from "../../../lib/session";
import type { Job } from "../../../lib/types";

export default function MatchesPage() {
  const { token } = useSession();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [minScore, setMinScore] = useState(1);
  const [onlyShort, setOnlyShort] = useState(false);
  const [error, setError] = useState("");
  const busy = useBusy();

  function load() {
    if (!token) return;
    const params = new URLSearchParams({ minScore: String(minScore), pageSize: "50" });
    if (onlyShort) params.set("status", "shortlisted");
    api<Job[]>(`/api/v1/matches?${params}`, { token }).then((result) => setJobs(result.data)).catch((caught) => setError(messageOf(caught)));
  }
  useEffect(load, [token, minScore, onlyShort]);

  return (
    <section className="page">
      <div className="spread">
        <div>
          <p className="kicker">Matching</p>
          <h1>Matched jobs</h1>
        </div>
        <button className="btn" type="button" disabled={busy.pending} onClick={() => busy.run(async () => {
          if (!token) return;
          const queued = await api<{ taskId: string }>("/api/v1/matches/run", { method: "POST", token });
          const task = await waitForTask(token, queued.data.taskId);
          if (task.status === "failed") throw new Error(task.lastError || "Matching failed.");
          load();
        })}>Score again</button>
      </div>
      <div className="filters">
        <label>Minimum score<input type="number" min={0} max={100} value={minScore} onChange={(event) => setMinScore(Number(event.target.value))} /></label>
        <label className="check"><input type="checkbox" checked={onlyShort} onChange={(event) => setOnlyShort(event.target.checked)} /> Shortlisted only</label>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {busy.error ? <Banner tone="bad">{busy.error}</Banner> : null}
      {jobs.length === 0 ? <Empty>No scored jobs yet. Discover listings, then score them.</Empty> : jobs.map((job) => (
        <article className="job" key={job.id}>
          <div className="spread">
            <div>
              <h3><Link href={`/jobs/${job.id}`}>{job.title}</Link></h3>
              <p>{job.company} · {job.location || "Location not listed"} · {job.match?.status}</p>
              <p className="muted">{(job.match?.analysis.missingSkills ?? []).slice(0, 6).join(", ") ? `Missing: ${(job.match?.analysis.missingSkills ?? []).slice(0, 6).join(", ")}` : "No missing skills listed."}</p>
            </div>
            <div className={job.match && job.match.score < 50 ? "score low" : "score"}>{job.match?.score ?? "—"}</div>
          </div>
          <div className="actions">
            {job.match ? <button className="btn" type="button" onClick={() => {
              if (!token || !job.match) return;
              api(`/api/v1/matches/${job.match.id}/shortlist`, { method: "POST", token }).then(load).catch((caught) => setError(messageOf(caught)));
            }}>Shortlist</button> : null}
            {job.match ? <button className="btn-ghost" type="button" onClick={() => {
              if (!token || !job.match) return;
              api(`/api/v1/matches/${job.match.id}/dismiss`, { method: "POST", token }).then(load).catch((caught) => setError(messageOf(caught)));
            }}>Dismiss</button> : null}
          </div>
        </article>
      ))}
    </section>
  );
}
