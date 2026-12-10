"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Banner } from "../../components/chrome";
import { api, messageOf } from "../../lib/api";
import { useSession } from "../../lib/session";

function Verify() {
  const params = useSearchParams();
  const { refresh } = useSession();
  const token = params.get("token") ?? "";
  const [message, setMessage] = useState(token ? "Confirming your email…" : "This verification link is missing its token.");
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!token) return;
    api("/api/v1/auth/verify-email", { method: "POST", body: { token } })
      .then(async () => {
        setOk(true);
        setMessage("Email verified.");
        await refresh().catch(() => undefined);
      })
      .catch((caught) => setMessage(messageOf(caught)));
  }, [token, refresh]);
  return (
    <div className="auth-card">
      <Link className="brand" href="/">HuntO</Link>
      <h1>Email verification</h1>
      <Banner tone={ok ? undefined : "warn"}>{message}</Banner>
      <Link className="btn" href="/dashboard">Continue</Link>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <main className="auth">
      <Suspense fallback={<div className="boot">Loading…</div>}>
        <Verify />
      </Suspense>
    </main>
  );
}
