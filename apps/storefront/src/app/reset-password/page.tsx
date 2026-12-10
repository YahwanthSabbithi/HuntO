"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Banner } from "../../components/chrome";
import { api, messageOf } from "../../lib/api";

function ResetForm() {
  const params = useSearchParams();
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const token = params.get("token") ?? "";
  return (
    <form
      className="auth-card"
      onSubmit={(event) => {
        event.preventDefault();
        const password = String(new FormData(event.currentTarget).get("password") ?? "");
        api("/api/v1/auth/reset-password", { method: "POST", body: { token, password } })
          .then(() => setDone(true))
          .catch((caught) => setError(messageOf(caught)));
      }}
    >
      <Link className="brand" href="/">HuntO</Link>
      <h1>Choose a new password</h1>
      {error ? <Banner tone="bad">{error}</Banner> : null}
      {done ? <Banner>Password updated. Existing sessions were signed out. <Link href="/login">Log in</Link></Banner> : null}
      <label>New password<input name="password" type="password" required minLength={8} /></label>
      <button className="btn" type="submit" disabled={!token || done}>Update password</button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="auth">
      <Suspense fallback={<div className="boot">Loading…</div>}>
        <ResetForm />
      </Suspense>
    </main>
  );
}
