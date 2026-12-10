"use client";

import Link from "next/link";
import { useState } from "react";
import { Banner } from "../../components/chrome";
import { api, messageOf } from "../../lib/api";

export default function ForgotPasswordPage() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [resetUrl, setResetUrl] = useState("");
  return (
    <main className="auth">
      <form
        className="auth-card"
        onSubmit={(event) => {
          event.preventDefault();
          const email = new FormData(event.currentTarget).get("email");
          setError("");
          api<{ resetUrl?: string }>("/api/v1/auth/forgot-password", { method: "POST", body: { email } })
            .then((result) => {
              setMessage("If that email has an account, a reset link was created.");
              setResetUrl(result.data.resetUrl ?? "");
            })
            .catch((caught) => setError(messageOf(caught)));
        }}
      >
        <Link className="brand" href="/">HuntO</Link>
        <h1>Reset your password</h1>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        {message ? <Banner>{message}</Banner> : null}
        {resetUrl ? <Banner>Local mail is off. Use this link: <Link href={resetUrl.replace(/^https?:\/\/[^/]+/, "")}>{resetUrl}</Link></Banner> : null}
        <label>Email<input name="email" type="email" required /></label>
        <button className="btn" type="submit">Send reset link</button>
        <p><Link href="/login">Back to login</Link></p>
      </form>
    </main>
  );
}
