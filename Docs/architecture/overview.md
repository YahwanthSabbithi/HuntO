# Architecture

HuntO is an npm Turborepo.

```text
apps/storefront   Next.js UI (package name: web) on port 3002
apps/api          Express API and worker on port 5001
packages/shared   Zod schemas, parsing, scoring, dedupe, materials
packages/ui       Shared UI primitives from the starter (not required by HuntO screens)
packages/logger   Logger used by the API
```

The API owns authentication, persistence, discovery, matching, material generation, and submission. The web app calls `/api/v1` with a bearer token and does not embed business rules.

## Request path

1. Opaque session tokens are stored as SHA-256 hashes. Passwords use bcrypt.
2. Profile, preferences, and settings are validated with Zod in `@hunto/shared`.
3. Discovery adapters return drafts. Shared code normalizes and fingerprints them.
4. The worker persists jobs, expires stale snapshot listings, and scores users.
5. Match scores are computed in code. A model can help extract or phrase text. It cannot set the score.
6. Application preparation writes a resume version, cover letter, and answers.
7. Submission either stops for review or, for an authorized Greenhouse board, POSTs and records the employer response.

## Data

Prisma models cover users, sessions, profiles, resumes, preferences, sources, jobs, requirements, matches, tasks, letters, answers, applications, events, notifications, providers, usage, scrape logs, and automation logs. User-owned rows use `userId`. Shared job sources have a null `userId` and only the instance owner can edit them.

JSON columns are stored as strings because the default database is SQLite.

## Failure behavior

If every model provider is down or unconfigured, discovery, storage, rule-based scoring, and template letters continue. Model work that was queued is retried with backoff. A provider error does not crash the process.
