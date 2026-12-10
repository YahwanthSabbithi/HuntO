"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Banner, Empty } from "../../../components/chrome";
import { api, messageOf } from "../../../lib/api";
import { labelize, when } from "../../../lib/format";
import { useSession } from "../../../lib/session";
import { STATUSES, type Application } from "../../../lib/types";

const COLUMNS = ["shortlisted", "ready_to_apply", "pending_review", "applied", "interview", "offer_received", "rejected", "application_failed"] as const;

export default function ApplicationsPage() {
  const { token } = useSession();
  const [rows, setRows] = useState<Application[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [board, setBoard] = useState(false);
  const [error, setError] = useState("");

  function load() {
    if (!token) return;
    const params = new URLSearchParams({ pageSize: "100" });
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    api<Application[]>(`/api/v1/applications?${params}`, { token }).then((result) => setRows(result.data)).catch((caught) => setError(messageOf(caught)));
  }
  useEffect(load, [token, status, q]);

  return (
    <section className="page">
      <div className="spread">
        <div>
          <p className="kicker">Tracker</p>
          <h1>Applications</h1>
        </div>
        <button className="btn-ghost" type="button" onClick={() => setBoard(!board)}>{board ? "Table" : "Board"}</button>
      </div>
      <form className="filters" onSubmit={(event) => { event.preventDefault(); load(); }}>
        <input placeholder="Search title or company" value={q} onChange={(event) => setQ(event.target.value)} />
        <select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((item) => <option key={item} value={item}>{labelize(item)}</option>)}
        </select>
        <button className="btn-ghost" type="submit">Search</button>
      </form>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {rows.length === 0 ? <Empty>No applications yet. Shortlist a match or open a job and prepare one.</Empty> : board ? (
        <div className="kanban">
          {COLUMNS.map((column) => (
            <div className="column" key={column}>
              <b>{labelize(column)}</b>
              {rows.filter((row) => row.status === column).map((row) => (
                <Link key={row.id} href={`/applications/${row.id}`} className="panel">
                  <strong>{row.job.title}</strong>
                  <div className="muted">{row.job.company}</div>
                </Link>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="panel">
          <table className="table">
            <thead>
              <tr><th>Role</th><th>Status</th><th>Submission</th><th>Updated</th><th>Follow-up</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td><Link href={`/applications/${row.id}`}>{row.job.title}</Link><div className="muted">{row.job.company}</div></td>
                  <td>{labelize(row.status)}</td>
                  <td>{labelize(row.submissionStatus)}</td>
                  <td>{when(row.updatedAt)}</td>
                  <td>{when(row.followUpAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
