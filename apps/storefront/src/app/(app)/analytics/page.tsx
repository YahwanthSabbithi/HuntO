"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Banner, Bars } from "../../../components/chrome";
import { api, messageOf } from "../../../lib/api";
import { labelize, when } from "../../../lib/format";
import { useSession } from "../../../lib/session";
import type { Analytics } from "../../../lib/types";

export default function AnalyticsPage() {
  const { token } = useSession();
  const [data, setData] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!token) return;
    api<Analytics>("/api/v1/analytics", { token }).then((result) => setData(result.data)).catch((caught) => setError(messageOf(caught)));
  }, [token]);
  const totals = data?.totals;
  return (
    <section className="page">
      <div>
        <p className="kicker">Analytics</p>
        <h1>Records from this account</h1>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      <div className="grid-4">
        {totals ? [
          ["Catalog jobs", totals.catalogJobs],
          ["Relevant matches", totals.relevant],
          ["Prepared", totals.prepared],
          ["Platform confirmed", totals.platformConfirmed],
          ["Marked by you", totals.userConfirmed],
          ["Interviews", totals.interviews],
          ["Offers", totals.offers],
          ["Rejections", totals.rejected],
        ].map(([label, value]) => (
          <article className="stat" key={String(label)}><span>{label}</span><b>{value}</b></article>
        )) : null}
      </div>
      {data ? (
        <div className="grid-2">
          <article className="panel"><h2>Applications over 30 days</h2><Bars rows={data.charts.applicationsOverTime.map((row) => ({ label: row.date.slice(5), count: row.count }))} /></article>
          <article className="panel"><h2>Match scores</h2><Bars rows={data.charts.matchScores.map((row) => ({ label: row.label, count: row.count }))} /></article>
          <article className="panel"><h2>Jobs by industry</h2><Bars rows={data.charts.jobsByIndustry} /></article>
          <article className="panel"><h2>Jobs by location</h2><Bars rows={data.charts.jobsByLocation} /></article>
          <article className="panel"><h2>Your statuses</h2><Bars rows={data.charts.statuses.map((row) => ({ label: labelize(row.status), count: row.count }))} /></article>
          <article className="panel"><h2>Sources</h2><Bars rows={data.charts.sources.map((row) => ({ label: row.source, count: row.jobs }))} /><p className="muted">Bar length is stored jobs. Applications from that source: {data.charts.sources.map((row) => `${row.source} ${row.applications}`).join(", ") || "none"}.</p></article>
        </div>
      ) : null}
      <article className="panel">
        <h2>Activity</h2>
        {data?.activity.length ? data.activity.map((item) => <p key={`${item.at}-${item.body}`}><Link href={item.link}>{item.title}</Link> · {item.body} · {when(item.at)}</p>) : <p className="muted">No application events yet.</p>}
        <p className="muted">Success rate uses offers divided by platform-confirmed submissions: {totals ? `${Math.round(totals.successRate * 100)}%` : "—"}.</p>
      </article>
    </section>
  );
}
