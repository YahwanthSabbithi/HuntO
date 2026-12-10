# Environment variables

Copy `apps/api/.env.example` to `apps/api/.env` and `apps/storefront/.env.example` to `apps/storefront/.env.local`. Never commit real keys. The API reads `.env` and `.env.local` without overriding variables that are already set.

## API

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | No | Prisma database URL. Defaults to `file:../data/hunto.db` (SQLite beside the API). |
| `JWT_SECRET` | Production | Signs password-reset and credential encryption when `CREDENTIALS_KEY` is empty. Required when `NODE_ENV=production`. |
| `CREDENTIALS_KEY` | No | Separate key for AES-256-GCM provider and source secrets. Falls back to `JWT_SECRET`. |
| `PORT` | No | API port. Default `5001`. |
| `WEB_ORIGIN` | No | Browser origin allowed by CORS and used in email links. Default `http://localhost:3002`. |
| `NODE_ENV` | No | `production` hides reset and verification URLs from JSON responses. |
| `HUNTO_ALLOW_LIVE_APPLY` | No | Must be the exact string `true` before any employer POST is attempted. |
| `WORKER_ENABLED` | No | Set `false` to disable the background worker. |
| `HUNTO_INLINE_WORKER` | No | Set `true` to finish queued work inside the request. Used by tests. |
| `SCRAPE_INTERVAL_MS` | No | How often the worker schedules discovery. Default 6 hours. |
| `HUNTO_USER_AGENT` | No | Descriptive user agent sent to public job sources. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | No | Google Gemini. |
| `GROQ_API_KEY`, `GROQ_MODEL` | No | Groq OpenAI-compatible endpoint. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | No | OpenRouter. Prefer a model id that ends in `:free`. |
| `CEREBRAS_API_KEY`, `CEREBRAS_MODEL` | No | Cerebras OpenAI-compatible endpoint. |
| `NVIDIA_API_KEY`, `NVIDIA_MODEL` | No | NVIDIA OpenAI-compatible endpoint. Confirm the key is still free before relying on it. |
| `OPENAI_COMPAT_API_KEY`, `OPENAI_COMPAT_BASE_URL`, `OPENAI_COMPAT_MODEL` | No | Any OpenAI-compatible gateway, including a self-hosted aggregator. |
| `LLM_MODEL_{PROVIDER}_{TASK}` | No | Optional model override for one provider and task. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | No | Email. Without `SMTP_HOST`, messages are appended to `apps/api/data/outbox.log`. |

Task names used in model overrides: `resume_extraction`, `job_extraction`, `job_classification`, `job_matching`, `cover_letter`, `resume_tailoring`, `application_answers`, `duplicate_analysis`, `profile_assistance`. Provider names in the variable are uppercased with hyphens turned into underscores, for example `LLM_MODEL_OPENAI_COMPATIBLE_COVER_LETTER`.

## Web

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | API origin. Default in code is `http://localhost:5001`. |

The browser stores the session token in `localStorage` under `hunto_token` and sends `Authorization: Bearer`.
