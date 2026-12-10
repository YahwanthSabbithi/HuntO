# Implementation status

Checked against the product workflow. This list describes the code in the repository, not a roadmap of unfinished screens.

| Area | State |
| --- | --- |
| Register, login, logout, sessions, forgot and reset password, email verification | Implemented. Mail uses SMTP or `apps/api/data/outbox.log`. |
| Onboarding, profile, preferences, settings | Implemented in the API and the web app. |
| Resume upload, extraction, correction, versions, tailoring | Implemented for PDF, DOCX, and TXT. Tailored PDFs are plain text, not a designed template. |
| Job sources, normalization, dedupe, freshness, worker | Implemented for the adapters in the job-discovery doc. |
| Explainable match scores | Implemented in code with configurable weights. |
| Model gateway with fallback | Implemented. Empty keys keep rule-based matching. |
| Cover letters and answers | Implemented. Users can edit saved answers. |
| Application tracker and analytics | Implemented from database rows. |
| In-app notifications | Implemented. |
| Greenhouse submit | Implemented behind user consent, an employer key, and `HUNTO_ALLOW_LIVE_APPLY`. |
| Lever and Ashby submit | Not implemented. Those adapters read public postings. Users apply manually. |
| Browser scraping and CAPTCHA bypass | Not implemented, and not planned as a bypass. |
| Multi-process worker | Not implemented. Run one API process. |

Tests cover the shared rules and the API workflow, including a mocked Greenhouse submit. A local browser pass registered a user, finished onboarding, discovered a JSON source plus the public Arbeitnow feed, showed an explainable match, prepared a manual application, and confirmed the dashboard counts came from those records.
