"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Banner, useBusy } from "../../../../components/chrome";
import { api, messageOf } from "../../../../lib/api";
import { labelize, money, when } from "../../../../lib/format";
import { useSession } from "../../../../lib/session";
import type { Application, Job } from "../../../../lib/types";

export default function JobDetailPage() {
  const params = useParams<{ id: string }>();
  const { token } = useSession();
  const router = useRouter();
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState("");
  const busy = useBusy();

  useEffect(() => {
    if (!token) return;
    api<Job>(`/api/v1/jobs/${params.id}`, { token }).then((result) => setJob(result.data)).catch((caught) => setError(messageOf(caught)));
  }, [token, params.id]);

  const analysis = job?.match?.analysis;
  if (!job && !error) return <p className="muted">Loading job…</p>;
  return (
    <section className="page">
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {busy.error ? <Banner tone="bad">{busy.error}</Banner> : null}
      {job ? (
        <>
          <div className="spread">
            <div>
              <p className="kicker">{job.company}</p>
              <h1>{job.title}</h1>
              <p className="muted">{job.location || "Location not listed"} · {labelize(job.workMode || "unspecified")} · {labelize(job.employmentType || "unspecified")} · {money(job)}</p>
              <p className="muted">{job.experienceText || "Experience not listed"} · {job.source} · posted {when(job.postedAt)} · {labelize(job.status)}</p>
            </div>
            <div className={job.match && job.match.score < 50 ? "score low" : "score"}>{job.match ? job.match.score : "—"}</div>
          </div>
          <div className="actions">
            {job.applicationUrl ? <a className="btn-ghost" href={job.applicationUrl} target="_blank" rel="noreferrer">Original application</a> : null}
            {job.match ? (
              <button className="btn-ghost" type="button" disabled={busy.pending} onClick={() => busy.run(async () => {
                if (!token || !job.match) return;
                await api(`/api/v1/matches/${job.match.id}/shortlist`, { method: "POST", token });
                router.push("/applications");
              })}>Shortlist</button>
            ) : null}
            <button className="btn" type="button" disabled={busy.pending} onClick={() => busy.run(async () => {
              if (!token) return;
              const created = await api<Application>("/api/v1/applications", { method: "POST", token, body: { jobId: job.id } });
              await api(`/api/v1/applications/${created.data.id}/prepare`, { method: "POST", token });
              router.push(`/applications/${created.data.id}`);
            })}>Prepare application</button>
          </div>
          <div className="grid-2">
            <article className="panel">
              <h2>Description</h2>
              <div className="prose">{job.description || "No description was captured."}</div>
              {job.responsibilities.length ? (
                <>
                  <h3>Responsibilities</h3>
                  <ul>{job.responsibilities.map((item) => <li key={item}>{item}</li>)}</ul>
                </>
              ) : null}
            </article>
            <article className="panel">
              <h2>Match analysis</h2>
              {analysis ? (
                <>
                  {(analysis.disqualifiers ?? []).length ? <Banner tone="warn">{analysis.disqualifiers?.join(" ")}</Banner> : null}
                  {(analysis.components ?? []).map((part) => (
                    <p key={part.key}><b>{part.label}</b> · {Math.round(part.raw)} raw · weight {Math.round(part.weight * 100)}%<br /><span className="muted">{(part.reasons ?? []).join(" ")}</span></p>
                  ))}
                  <h3>Skills</h3>
                  <p>Matched: {(analysis.matchedSkills ?? []).join(", ") || "None"}</p>
                  <p>Missing: {(analysis.missingSkills ?? []).join(", ") || "None"}</p>
                  <p>Transferable: {(analysis.transferableSkills ?? []).join(", ") || "None"}</p>
                </>
              ) : <p className="muted">Run scoring from the dashboard or Matched Jobs to explain this role.</p>}
              <h3>Required</h3>
              <div className="chips">{job.requiredSkills.map((skill) => <span className="chip" key={skill}>{skill}</span>)}</div>
              <h3>Preferred</h3>
              <div className="chips">{job.preferredSkills.map((skill) => <span className="chip" key={skill}>{skill}</span>)}</div>
              {job.requirements?.length ? <p className="muted">{job.requirements.length} extracted requirements stored.</p> : null}
              <p><Link href="/matches">All matches</Link></p>
            </article>
          </div>
        </>
      ) : null}
    </section>
  );
}
