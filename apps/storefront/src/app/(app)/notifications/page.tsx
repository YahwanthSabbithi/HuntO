"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Banner, Empty } from "../../../components/chrome";
import { api, messageOf } from "../../../lib/api";
import { when } from "../../../lib/format";
import { useSession } from "../../../lib/session";
import type { Notice } from "../../../lib/types";

export default function NotificationsPage() {
  const { token } = useSession();
  const [rows, setRows] = useState<Notice[]>([]);
  const [error, setError] = useState("");
  function load() {
    if (!token) return;
    api<Notice[]>("/api/v1/notifications", { token }).then((result) => setRows(result.data)).catch((caught) => setError(messageOf(caught)));
  }
  useEffect(load, [token]);
  return (
    <section className="page">
      <div className="spread">
        <div>
          <p className="kicker">Inbox</p>
          <h1>Notifications</h1>
        </div>
        <button className="btn-ghost" type="button" onClick={() => {
          if (!token) return;
          api("/api/v1/notifications/read-all", { method: "POST", token }).then(load).catch((caught) => setError(messageOf(caught)));
        }}>Mark all read</button>
      </div>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {rows.length === 0 ? <Empty>No notifications yet. Discovery, high matches, submissions, and follow-ups show up here.</Empty> : rows.map((row) => (
        <article className="panel" key={row.id}>
          <div className="spread">
            <div>
              <b>{row.title}</b>
              <p>{row.body}</p>
              <span className="muted">{when(row.createdAt)}{row.read ? " · read" : ""}</span>
            </div>
            <div className="actions">
              {row.link ? <Link href={row.link}>Open</Link> : null}
              {!row.read ? <button className="btn-ghost" type="button" onClick={() => {
                if (!token) return;
                api(`/api/v1/notifications/${row.id}/read`, { method: "POST", token }).then(load).catch((caught) => setError(messageOf(caught)));
              }}>Mark read</button> : null}
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}
