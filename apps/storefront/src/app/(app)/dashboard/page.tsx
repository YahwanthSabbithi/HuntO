"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Banner, useBusy } from "../../../components/chrome";
import { api, messageOf, waitForTask } from "../../../lib/api";
import { when } from "../../../lib/format";
import { useSession } from "../../../lib/session";
import type { Analytics } from "../../../lib/types";

export default function DashboardPage() {
  const { token, user } = useSession();
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const [health, setHealth] = useState("");
  const busy = useBusy();

  function load() {
    if (!token) return;
    api<Analytics>("/api/v1/analytics", { token }).then((result) => setData(result.data)).catch((caught) => setError(messageOf(caught)));
    api<{ database: string; worker: boolean; liveApply: boolean; llmProviders: number }>("/api/v1/system", { token })
      .then((result) => setHealth(`${result.data.database} database · worker ${result.data.worker ? "on" : "off"} · ${result.data.llmProviders} model provider${result.data.llmProviders === 1 ? "" : "s"} · live apply ${result.data.liveApply ? "enabled" : "off"}`))
      .catch(() => setHealth(""));
  }
  useEffect(load, [token]);

  const totals = data?.totals;
  const cards = totals ? [
    ["Catalog jobs", totals.catalogJobs, "Shared listings stored on this server"],
    ["Relevant", totals.relevant, "Matches at or above your minimum"],
    ["Shortlisted", totals.shortlisted, "Opportunities you kept"],
    ["Prepared", totals.prepared, "Ready or waiting for review"],
    ["Submitted", totals.platformConfirmed, "Confirmed by the employer platform"],
    ["Interviews", totals.interviews, "Marked in your tracker"],
    ["Offers", totals.offers, "Marked in your tracker"],
    ["Failed", totals.failed, "Submissions the platform rejected"],
  ] : [];

  return (
    <section className="page">
      <div className="spread">
        <div>
          <p className="kicker">Workspace</p>
          <h1>Hello, {user?.name || "there"}</h1>
        </div>
        <div className="actions">
          <button className="btn-ghost" type="button" disabled={busy.pending} onClick={() => busy.run(async () => {
            if (!token) return;
            const queued = await api<{ taskId: string }>("/api/v1/jobs/discover", { method: "POST", token, body: {} });
            const task = await waitForTask(token, queued.data.taskId);
            if (task.status === "failed") throw new Error(task.lastError || "Discovery failed.");
            load();
          })}>Discover jobs</button>
          <button className="btn" type="button" disabled={busy.pending} onClick={() => busy.run(async () => {
            if (!token) return;
            const queued = await api<{ taskId: string }>("/api/v1/matches/run", { method: "POST", token });
            const task = await waitForTask(token, queued.data.taskId);
            if (task.status === "failed") throw new Error(task.lastError || "Matching failed.");
            load();
          })}>Score matches</button>
        </div>
      </div>
      {!user?.emailVerified ? <Banner tone="warn">Your email is not verified yet. Open the link from registration, or resend it from Settings.</Banner> : null}
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {busy.error ? <Banner tone="bad">{busy.error}</Banner> : null}
      {health ? <p className="muted">{health}</p> : null}
      <div className="grid-4">
        {cards.map(([label, value, hint]) => (
          <article className="stat" key={String(label)}>
            <span>{label}</span>
            <b>{value}</b>
            <small>{hint}</small>
          </article>
        ))}
      </div>
      <div className="grid-2">
        <article className="panel">
          <h2>Recent activity</h2>
          {data?.activity.length ? data.activity.map((item) => (
            <p key={`${item.at}-${item.title}`}><Link href={item.link}>{item.title}</Link> · {item.body} <span className="muted">{when(item.at)}</span></p>
          )) : <p className="muted">Activity appears after you prepare or update an application.</p>}
        </article>
        <article className="panel">
          <h2>Success rate</h2>
          <b>{totals ? `${Math.round(totals.successRate * 100)}%` : "—"}</b>
          <p className="muted">Offers divided by applications the employer platform confirmed. Your own status updates are tracked separately ({totals?.userConfirmed ?? 0}).</p>
          <Link href="/analytics">Open analytics</Link>
        </article>
      </div>
    </section>
  );
}
