# API

Base URL: `http://localhost:5001/api/v1`

Success responses are `{ "ok": true, "data": ..., "meta": { "page", "pageSize", "total" } }`. Errors are `{ "ok": false, "error": { "code", "message", "details" } }`. List endpoints accept `page` and `pageSize` (max 100).

Send `Authorization: Bearer <token>` after register or login. The token is the raw session secret.

## Auth

| Method | Path | Auth |
| --- | --- | --- |
| POST | `/auth/register` | Public. Body: `name`, `email`, `password` (min 8). |
| POST | `/auth/login` | Public. |
| POST | `/auth/forgot-password` | Public. Always accepts unknown emails. |
| POST | `/auth/reset-password` | Public. `token`, `password`. |
| POST | `/auth/verify-email` | Public. `token`. |
| POST | `/auth/logout` | Bearer. |
| GET | `/auth/me` | Bearer. |
| POST | `/auth/resend-verification` | Bearer. |

## Profile and account

| Method | Path | Notes |
| --- | --- | --- |
| GET, PUT | `/profile` | PUT replaces the profile and its child rows. |
| POST | `/onboarding/complete` | Requires a non-empty name. |
| GET, PUT | `/preferences` | Full preferences object. |
| GET, PUT | `/settings` | Automation consent, legal authorization, Greenhouse allow-list, weights. |
| DELETE | `/settings/account` | Deletes the user. |

## Resumes and jobs

| Method | Path | Notes |
| --- | --- | --- |
| GET, POST | `/resumes` | POST is multipart, max 8MB, PDF, DOCX, or TXT. |
| GET, PUT, DELETE | `/resumes/:id` | PUT saves the corrected parsed JSON. |
| POST | `/resumes/:id/apply` | Copies verified extraction onto the profile. |
| GET | `/resumes/:id/file` | Original bytes. |
| POST | `/resumes/tailor` | Body `{ "jobId" }`. |
| GET | `/resume-versions` and `/resume-versions/:id` | Tailored versions. |
| GET | `/resume-versions/:id/download?format=pdf\|txt` | File download, not JSON. |
| GET, POST | `/sources` | POST body uses `sourceSchema`. |
| PATCH, DELETE | `/sources/:id` | Shared sources are owner-only. |
| GET | `/sources/:id/logs` | Latest scrape logs. |
| GET | `/jobs` | Filters: `q`, `status`, `workMode`, `source`, `location`, `sort=title`. |
| GET | `/jobs/compare?ids=a,b` | Up to three jobs. |
| GET | `/jobs/:id` | Includes requirements and the user’s match. |
| POST | `/jobs/discover` | Returns `202` and `{ taskId, status }`. Optional `sourceId`. |

## Matches, applications, assistant

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/matches` | `minScore`, `status=shortlisted`. |
| POST | `/matches/run` | Queues scoring. |
| POST | `/matches/:id/shortlist` and `/dismiss` | Shortlist also opens an application. |
| GET, POST | `/applications` | POST body `{ jobId, mode? }`. |
| GET, PATCH | `/applications/:id` | PATCH status, notes, follow-up, mode. |
| POST | `/applications/:id/prepare` | Builds materials. |
| POST | `/applications/:id/submit` | Returns `{ submitted, status, submissionStatus, message, reference }`. |
| POST | `/ai/cover-letter` and `/ai/answers` | Body `{ jobId }`. |
| GET | `/ai/answers` | Optional `jobId`. |
| PUT | `/ai/answers/:id` | Body `{ answer }`. |
| GET | `/cover-letters/:id` | Letter text and origin. |
| GET, PUT | `/ai/providers` and `/ai/providers/:name` | PUT is owner-only. |
| GET | `/ai/usage` | Owner-only. |
| GET | `/ai/tasks/:id` | Poll until `completed` or `failed`. |
| GET | `/analytics` | Totals, charts, activity. |
| GET | `/notifications` | Latest 50. |
| POST | `/notifications/read-all` and `/notifications/:id/read` | |
| GET | `/system` | Database, worker, live-apply flag, configured provider count, role. |

`GET /status` on the API host, outside `/api/v1`, returns `{ "ok": true }`.
