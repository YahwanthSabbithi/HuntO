# Deployment

HuntO is a Node process plus a Next.js server. The default database is a SQLite file, which is appropriate for a single instance. Put `apps/api/data` on persistent disk. That directory holds the database, uploaded resumes, and the mail outbox.

## Production API

1. Set `NODE_ENV=production`.
2. Set a long random `JWT_SECRET` and a separate `CREDENTIALS_KEY`.
3. Set `WEB_ORIGIN` to the public web origin.
4. Leave `HUNTO_ALLOW_LIVE_APPLY` unset unless you intend to POST applications.
5. Build and start:

```bash
npm run build --workspace=@hunto/shared
npm run build --workspace=api
npm run start --workspace=api
```

`npm run start --workspace=api` runs `node dist/index.cjs`. Boot runs `prisma migrate deploy`.

## Production web

Set `NEXT_PUBLIC_API_URL` to the public API origin at build time, then:

```bash
npm run build --workspace=web
npm run start --workspace=web
```

## Moving off SQLite

The Prisma schema is SQLite today. A Postgres move means changing the datasource provider, regenerating the migration, and pointing `DATABASE_URL` at that database. Do not treat a hosted Postgres trial as required infrastructure. SQLite needs no external account.

Run one API process while the worker is enabled. The queue lock is in-process, so two API servers would both try to process tasks.
