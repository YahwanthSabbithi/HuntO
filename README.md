# HuntO

HuntO (Hunt Opportunities) is a self-hosted job discovery and application workspace. It stores a verified profile, collects public job listings, scores them with an explainable rules engine, and prepares application materials from facts the user already provided.

The web app runs at `http://localhost:3002`. The API runs at `http://localhost:5001`.

## What you can do

- Register, sign in, reset a password, and verify email.
- Complete onboarding and keep the professional profile editable.
- Upload a PDF, DOCX, or TXT resume, correct the extraction, and save versions.
- Add public job sources, discover listings, and hide duplicates.
- Read a 0–100 match score and the reasons behind it.
- Draft a tailored resume, cover letter, and application answers.
- Track every application from discovery through offer or rejection.
- Review dashboard numbers that come from the database.

Automatic submission is limited on purpose. HuntO prepares every application. It submits to Greenhouse only when the user has authorized that platform, the server flag `HUNTO_ALLOW_LIVE_APPLY` is true, and the board has an employer API key. It does not bypass CAPTCHA, login walls, or paywalls, and it does not mark a failed submission as applied.

## Stack

| Piece | Choice |
| --- | --- |
| Monorepo | npm workspaces and Turborepo |
| Web | Next.js app in `apps/storefront` (package name `web`) |
| API | Express in `apps/api`, routes under `/api/v1` |
| Database | Prisma with SQLite by default |
| Queue | Database-backed tasks and a worker in the API process |
| Models | Optional free-tier providers behind one gateway |
| Shared rules | `@hunto/shared` |

Redis, NestJS, and browser automation are not required.

## Run it locally

```bash
npm install
npm run build --workspace=@hunto/shared
cp apps/api/.env.example apps/api/.env
cp apps/storefront/.env.example apps/storefront/.env.local
npm run dev
```

On Windows PowerShell, copy the example files with `Copy-Item` instead of `cp`. Set `JWT_SECRET` before any production start. Leave model keys empty to use rule-based matching and template letters.

## Tests

```bash
npm test
```

Tests use a temporary SQLite database and a mocked Greenhouse response. They do not submit real applications.

## Documentation

- [Installation](Docs/getting-started/installation.md)
- [Environment variables](Docs/getting-started/environment.md)
- [Development](Docs/getting-started/development.md)
- [Deployment](Docs/getting-started/deployment.md)
- [Architecture](Docs/architecture/overview.md)
- [Free-tier services](Docs/architecture/free-tier-services.md)
- [API](Docs/api.md)
- [Implementation status](Docs/implementation-status.md)
