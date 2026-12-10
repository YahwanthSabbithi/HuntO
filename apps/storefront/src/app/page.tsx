"use client";

import Link from "next/link";
import { useSession } from "../lib/session";

export default function LandingPage() {
  const { user } = useSession();
  return (
    <main className="landing">
      <div className="brand-row">
        <Link className="brand" href="/">HuntO</Link>
        <div className="actions">
          {user ? <Link className="btn" href={user.onboardingCompleted ? "/dashboard" : "/onboarding"}>Open workspace</Link> : (
            <>
              <Link className="btn-ghost" href="/login">Log in</Link>
              <Link className="btn" href="/register">Create account</Link>
            </>
          )}
        </div>
      </div>
      <section className="hero">
        <div>
          <p className="kicker">Hunt opportunities</p>
          <h1>Find roles worth applying to, then prepare the application from facts you already own.</h1>
          <p className="lede">HuntO collects public job listings, scores them against your verified profile, and drafts resumes, cover letters, and answers without inventing experience.</p>
          <div className="steps">
            <div>1. Create a profile and upload the resume you already have.</div>
            <div>2. Review extracted experience before it is used.</div>
            <div>3. Discover public listings and read why each score was assigned.</div>
            <div>4. Prepare materials, then submit only where you have authorized it.</div>
          </div>
        </div>
        <aside className="panel">
          <h2>What stays under your control</h2>
          <p>Automatic submission is off until you allow a platform and a live employer key is configured. A failed submission is never shown as applied.</p>
          <p className="muted">Public Greenhouse, Lever, and Ashby boards can be added as sources. Default discovery uses public job feeds that do not require a key.</p>
        </aside>
      </section>
    </main>
  );
}
