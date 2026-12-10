# Job discovery

Discovery is a queued task (`discover_jobs`), not work done inside the browser. Adapters live behind one draft shape in `@hunto/shared`.

| Kind | What it calls | Config |
| --- | --- | --- |
| `greenhouse` | `https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true` | `{ "board": "token" }` |
| `lever` | `https://api.lever.co/v0/postings/{site}?mode=json` | `{ "site": "token" }` |
| `ashby` | `https://api.ashbyhq.com/posting-api/job-board/{board}` | `{ "board": "token" }` |
| `remoteok` | Public Remote OK JSON | `{}` |
| `arbeitnow` | Public Arbeitnow JSON | `{}` |
| `json` | Jobs you paste. Used by tests and manual lists. | `{ "jobs": [ { "id", "title", "company", "description", "location", "url" } ] }` |
| `jsonld` | One public page, `JobPosting` JSON-LD only | `{ "url": "https://..." }` |

Each run retries HTTP 429 and 5xx, refuses 401 and 403, limits response size, and writes a scrape log. JSON-LD fetches check `robots.txt` and reject private or loopback targets after redirects. The client identifies itself as `HuntO/1.0`. It does not solve CAPTCHAs or pretend to be a browser.

A successful Greenhouse, Lever, Ashby, JSON, or JSON-LD snapshot marks jobs from that source that were not seen as expired. Empty snapshots do not expire anything. Remote OK and Arbeitnow are feeds, not full snapshots; their jobs expire after 21 days unseen.

Duplicates collapse when the source id matches, the canonical URL matches, or the company, title, and location are nearly the same. At most 80 jobs are stored per source per run.

Default sources are Remote OK and Arbeitnow. They are shared. Add company boards from Settings.
