"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Banner } from "../../components/chrome";
import { api, messageOf } from "../../lib/api";
import { useSession } from "../../lib/session";
import type { User } from "../../lib/types";

export default function RegisterPage() {
  const { signIn } = useSession();
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [verificationUrl, setVerificationUrl] = useState("");

  return (
    <main className="auth">
      <form
        className="auth-card"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setPending(true);
          setError("");
          api<{ token: string; user: User; verificationUrl?: string }>("/api/v1/auth/register", {
            method: "POST",
            body: { name: form.get("name"), email: form.get("email"), password: form.get("password") },
          })
            .then((result) => {
              signIn(result.data.token, result.data.user);
              if (result.data.verificationUrl) setVerificationUrl(result.data.verificationUrl);
              router.push("/onboarding");
            })
            .catch((caught) => setError(messageOf(caught)))
            .finally(() => setPending(false));
        }}
      >
        <Link className="brand" href="/">HuntO</Link>
        <h1>Create your account</h1>
        <p>The first account on this server becomes the owner and can configure model providers.</p>
        {error ? <Banner tone="bad">{error}</Banner> : null}
        {verificationUrl ? <Banner>Email delivery is local. Verification link: {verificationUrl}</Banner> : null}
        <label>Full name<input name="name" required minLength={1} /></label>
        <label>Email<input name="email" type="email" required /></label>
        <label>Password<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
        <button className="btn" disabled={pending} type="submit">{pending ? "Creating…" : "Continue"}</button>
        <p>Already registered? <Link href="/login">Log in</Link></p>
      </form>
    </main>
  );
}
