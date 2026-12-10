"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Banner, Empty, useBusy } from "../../../components/chrome";
import { api, messageOf, waitForTask } from "../../../lib/api";
import { labelize, money, when } from "../../../lib/format";
import { useSession } from "../../../lib/session";
import type { Job, PageMeta, Source } from "../../../lib/types";

export default function JobsPage() {
  const { token } = useSession();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [meta, setMeta] = useState<PageMeta | null>(null);
  const [sources, setSources] = useState<Source[]>([]);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [workMode, setWorkMode] = useState("");
  const [status, setStatus] = useState("active");
  const [source, setSource] = useState("");
  const [sort, setSort] = useState("new");
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<string[]>([]);
  const [compared, setCompared] = useState<Job[]>([]);
  const busy = useBusy();

  const load = useCallback((nextPage = page) => {
    if (!token) return;
    const params = new URLSearchParams({ page: String(nextPage), pageSize: "12", sort });
    if (q) params.set("q", q);
    if (workMode) params.set("workMode", workMode);
    if (status) params.set("status", status);
    if (source) params.set("source", source);
    api<Job[]>(`/api/v1/jobs?${params}`, { token })
      .then((result) => { setJobs(result.data); setMeta(result.meta ?? null); setError(""); })
      .catch((caught) => setError(messageOf(caught)));
  }, [page, q, sort, source, status, token, workMode]);
  useEffect(() => { load(page); }, [load, page]);
  useEffect(() => {
    if (!token) return;
    api<Source[]>("/api/v1/sources", { token }).then((result) => setSources(result.data)).catch(() => undefined);
  }, [token]);

  function toggle(id: string) {
    setPicked((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id].slice(-3));
  }

  return (
    <section className="page">
      <div className="spread">
        <div>
          <p className="kicker">Discover</p>
          <h1>Jobs</h1>
        </div>
        <button className="btn" type="button" disabled={busy.pending} onClick={() => busy.run(async () => {
          if (!token) return;
          const queued = await api<{ taskId: string }>("/api/v1/jobs/discover", { method: "POST", token, body: {} });
          const task = await waitForTask(token, queued.data.taskId);
          if (task.status === "failed") throw new Error(task.lastError || "Discovery failed.");
          load(1);
        })}>{busy.pending ? "Discovering…" : "Run discovery"}</button>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {busy.error ? <Banner tone="bad">{busy.error}</Banner> : null}
      <form className="filters" onSubmit={(event) => { event.preventDefault(); setPage(1); load(1); }}>
        <input placeholder="Search title, company, location" value={q} onChange={(event) => setQ(event.target.value)} />
        <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">Any freshness</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="closed">Closed</option>
        </select>
        <select value={workMode} onChange={(event) => { setWorkMode(event.target.value); setPage(1); }}>
          <option value="">Any work mode</option>
          <option value="remote">Remote</option>
          <option value="hybrid">Hybrid</option>
          <option value="onsite">Onsite</option>
        </select>
        <select value={source} onChange={(event) => { setSource(event.target.value); setPage(1); }}>
          <option value="">Any source</option>
          {sources.reduce<string[]>((kinds, item) => (kinds.includes(item.kind) ? kinds : [...kinds, item.kind]), []).map((kind) => <option key={kind} value={kind}>{kind}</option>)}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="new">Newest</option>
          <option value="title">Title</option>
        </select>
        <button className="btn-ghost" type="submit">Search</button>
      </form>
      {picked.length > 1 ? (
        <button className="btn-ghost" type="button" onClick={() => {
          if (!token) return;
          api<Job[]>(`/api/v1/jobs/compare?ids=${picked.join(",")}`, { token }).then((result) => setCompared(result.data)).catch((caught) => setError(messageOf(caught)));
        }}>Compare {picked.length}</button>
      ) : null}
      {compared.length ? (
        <div className="compare">
          {compared.map((job) => (
            <article className="panel" key={job.id}>
              <h3>{job.title}</h3>
              <p>{job.company} · {job.location || "Location not listed"}</p>
              <p>{money(job)} · {labelize(job.workMode || "unspecified")} · match {job.match ? `${job.match.score}` : "not scored"}</p>
              <p className="muted">{job.requiredSkills.slice(0, 8).join(", ") || "No required skills extracted."}</p>
            </article>
          ))}
        </div>
      ) : null}
      {jobs.length === 0 ? <Empty>No jobs match these filters. Run discovery or add a source in Settings.</Empty> : (
        <div className="grid-2">
          {jobs.map((job) => (
            <article className="job" key={job.id}>
              <div className="spread">
                <div>
                  <h3><Link href={`/jobs/${job.id}`}>{job.title}</Link></h3>
                  <p>{job.company}</p>
                </div>
                <div className={job.match && job.match.score < 50 ? "score low" : "score"}>{job.match ? job.match.score : "—"}</div>
              </div>
              <p className="meta">{job.location || "Location not listed"} · {labelize(job.workMode || "unspecified")} · {money(job)}</p>
              <p className="meta">{job.experienceText || "Experience not listed"} · {job.source} · posted {when(job.postedAt)} · {labelize(job.status)}</p>
              <div className="actions">
                <label className="check"><input type="checkbox" checked={picked.includes(job.id)} onChange={() => toggle(job.id)} /> Compare</label>
                <Link className="btn-ghost" href={`/jobs/${job.id}`}>Details</Link>
              </div>
            </article>
          ))}
        </div>
      )}
      {meta ? (
        <div className="actions">
          <button className="btn-ghost" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span className="muted">Page {meta.page} · {meta.total} jobs</span>
          <button className="btn-ghost" type="button" disabled={page * meta.pageSize >= meta.total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      ) : null}
    </section>
  );
}
