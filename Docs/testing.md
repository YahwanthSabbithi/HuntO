# Testing

```bash
npm test
```

`packages/shared` covers resume parsing, normalization, duplicate detection, match scoring, and factual guards on generated text.

`apps/api` covers the HTTP server, PDF text export, and a workflow that registers a user, saves a profile, uploads a text resume, ingests a JSON source with a duplicate URL, scores the job, prepares an application, and checks that a manual submit is not platform-confirmed. A second case mocks Greenhouse: one clean post is confirmed, a duplicate is rejected, and a gender question holds the application without posting.

The workflow test sets `HUNTO_INLINE_WORKER=true` and points `DATABASE_URL` at a temporary SQLite file. It does not use the network except the mocked `fetch` inside that test.

There is no Playwright suite. Exercise the UI against the local API: register, onboard, upload, add a `json` source, discover, score, prepare, and confirm the dashboard counts changed.
