# Security

- Passwords are hashed with bcrypt. Sessions are random secrets stored as SHA-256 hashes and expire after 30 days.
- Password reset and email verification tokens are stored as hashes and expire.
- Login attempts are limited to 10 per email per 15 minutes.
- Routes under `/api/v1` except register, login, forgot, reset, verify, and the API index require a bearer token.
- Queries for resumes, applications, matches, and notifications include `userId`.
- Provider and source secrets are encrypted at rest. Responses never return the key, only `hasSecret` or a short hint for the owner.
- Logs passed through `safeError` redact bearer tokens and key-like strings. Model usage rows do not store prompts.
- The JSON-LD fetcher blocks private hosts and honors robots.txt.
- Discovery does not retry 401 or 403 with a different identity.
- Live apply cannot be turned on by the browser. It is a server environment flag.
- Account deletion removes the user row and stored resume files. Jobs discovered for everyone stay in the catalog.
- Production must set `JWT_SECRET`. Non-production responses may include verification and reset URLs because local mail often has no SMTP server.

The first registered user is the owner and is the only role that can edit shared sources and provider keys.
