"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner } from "../../components/chrome";
import { api, messageOf } from "../../lib/api";
import { useSession } from "../../lib/session";
import type { User } from "../../lib/types";

export default function LoginPage() {
  const { signIn } = useSession();
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <main className="auth">
      <form
        className="auth-card"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setPending(true);
          setError("");
          api<{ token: string; user: User }>("/api/v1/auth/login", {
            method: "POST",
            body: { email: form.get("email"), password: form.get("password") },
          })
            .then((result) => {
              signIn(result.data.token, result.data.user);
              router.push(result.data.user.onboardingCompleted ? "/dashboard" : "/onboarding");
            })
            .catch((caught) => setError(messageOf(caught)))
            .finally(() => setPending(false));
        }}
      >
        <Link className="brand" href="/">HuntO</Link>
        <h1>Welcome back</h1>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        <label>Email<input name="email" type="email" required autoComplete="email" /></label>
        <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
        <button className="btn" disabled={pending} type="submit">{pending ? "Signing in…" : "Log in"}</button>
        <p><Link href="/forgot-password">Forgot password</Link> · <Link href="/register">Create an account</Link></p>
      </form>
    </main>
  );
}
