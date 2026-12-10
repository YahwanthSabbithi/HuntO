"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, messageOf } from "../lib/api";
import { useSession } from "../lib/session";
import type { Notice } from "../lib/types";

const NAV = [
  ["/dashboard", "Dashboard"],
  ["/jobs", "Discover Jobs"],
  ["/matches", "Matched Jobs"],
  ["/applications", "Applications"],
  ["/resume", "Resume Studio"],
  ["/assistant", "AI Assistant"],
  ["/analytics", "Analytics"],
  ["/settings", "Settings"],
] as const;

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, signOut } = useSession();
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const token = localStorage.getItem("hunto_token");
    if (!token) return;
    api<Notice[]>("/api/v1/notifications", { token })
      .then((result) => setUnread(result.data.filter((item) => !item.read).length))
      .catch(() => setUnread(0));
  }, [pathname]);
  return (
    <div className="shell">
      <aside className="side">
        <Link className="brand" href="/dashboard">HuntO</Link>
        <nav className="nav">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className={pathname === href || pathname.startsWith(`${href}/`) ? "active" : ""}>{label}</Link>
          ))}
        </nav>
        <div className="stack">
          <Link className="side-link" href="/notifications">Notifications{unread ? ` (${unread})` : ""}</Link>
          <button className="btn-ghost" type="button" onClick={() => { void signOut().then(() => router.push("/")); }}>Log out</button>
          <small className="muted">{user?.email}</small>
        </div>
      </aside>
      <div className="main">{children}</div>
    </div>
  );
}

export function Banner({ tone, children }: { tone?: "warn" | "bad"; children: React.ReactNode }) {
  return <div className={tone ? `banner ${tone}` : "banner"}>{children}</div>;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="panel muted">{children}</div>;
}

export function Bars({ rows }: { rows: Array<{ label: string; count: number }> }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  if (!rows.length) return <p className="muted">No records yet.</p>;
  return (
    <div className="bars">
      {rows.map((row) => (
        <div className="bar" key={row.label}>
          <span>{row.label}</span>
          <span><i style={{ width: `${Math.max(4, (row.count / max) * 100)}%` }} /></span>
          <b>{row.count}</b>
        </div>
      ))}
    </div>
  );
}

export function useBusy() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  async function run(work: () => Promise<void>) {
    setPending(true);
    setError("");
    try {
      await work();
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setPending(false);
    }
  }
  return { error, pending, run, setError };
}
