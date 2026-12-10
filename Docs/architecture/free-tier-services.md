# Free-tier services

HuntO runs without a paid account. External APIs are optional and selected with environment variables. Quotas and “free” labels change. Confirm the provider’s current terms before storing a key.

| Service | Purpose | Free-tier limitations | API key | Usage in HuntO | Self-host alternative | Possible later cost |
| --- | --- | --- | --- | --- | --- | --- |
| SQLite via Prisma | Database, queue, sessions | One writer. Not a multi-server database. File must be on persistent disk. | None | Default `DATABASE_URL` | Postgres you operate yourself | Hosted Postgres if you outgrow one machine |
| Local disk | Resumes and mail outbox | Disk size of the machine | None | `apps/api/data` | Any volume you mount | Storage on a host |
| Google Gemini | Optional extraction and writing | AI Studio free tier has changing rate and daily limits. Not unlimited. | `GEMINI_API_KEY` | Gateway provider `gemini` | OpenAI-compatible local model | Paid Gemini if you exceed the free tier |
| Groq | Optional model calls | Free tier rate limits published by Groq. Models can be retired. | `GROQ_API_KEY` | OpenAI-compatible provider | Same local gateway | Paid Groq tier |
| OpenRouter | Optional model calls | Only model ids that are actually free (often `:free`) stay at no charge. Other ids are billed. | `OPENROUTER_API_KEY` | Provider `openrouter` | Local gateway | Per-token billing on paid models |
| Cerebras | Optional model calls | Free inference limits change and can require an account review. | `CEREBRAS_API_KEY` | OpenAI-compatible provider | Local gateway | Paid inference |
| NVIDIA inference | Optional model calls | Keys from the NVIDIA build portal may be trial-limited rather than a permanent free tier. Verify before use. | `NVIDIA_API_KEY` | OpenAI-compatible provider | Local gateway | Paid NVIDIA endpoints |
| Self-hosted OpenAI-compatible gateway | Bring any free or local model, including an aggregator you run | You pay for the machine and electricity. | `OPENAI_COMPAT_API_KEY` plus base URL | Provider `openai-compatible` | This is the self-host path | Hardware, or a paid upstream if you point it at one |
| SMTP | Email verification and password reset | Your mail host’s limits | `SMTP_USER` / `SMTP_PASS` | Optional | Read `apps/api/data/outbox.log` | A mailbox |
| Greenhouse Job Board API | Read public jobs. POST an application only with the employer’s key | Public reads are unauthenticated. Writes need the employer’s board API key. | Source `apiKey` | Adapter `greenhouse` | Manual apply | None for public reads |
| Lever Postings API | Read public jobs | Public JSON for a company site. No applicant write in HuntO. | None for reads | Adapter `lever` | Manual apply | None |
| Ashby job board API | Read public jobs | Public posting JSON. No applicant write in HuntO. | None for reads | Adapter `ashby` | Manual apply | None |
| Remote OK | Public job feed | Public API, rate limits, and their terms. Not a full snapshot of the market. | None | Default source | Disable the source | None |
| Arbeitnow | Public job feed | Public API and their terms. Listings expire after they disappear from view for 21 days. | None | Default source | Disable the source | None |
| Public JSON-LD pages | Read `JobPosting` markup from a URL you configure | HuntO fetches the URL once, checks robots.txt, and refuses private hosts. | None | Adapter `jsonld` | Paste jobs into a `json` source | None |

No service in this list is hard-coded with a credential. Clearing a key in Settings, or leaving the env var empty, disables that provider. Rule-based matching does not need any of the model rows.
