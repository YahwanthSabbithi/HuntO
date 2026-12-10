# Development

Install dependencies from the repository root with npm. Build `@hunto/shared` once so the API can resolve its types:

```bash
npm install
npm run build --workspace=@hunto/shared
```

Start every dev server:

```bash
npm run dev
```

Or start the two HuntO apps:

```bash
npm run dev --workspace=api
npm run dev --workspace=web
```

The API applies Prisma migrations on boot, creates the default public sources, and starts the worker unless `WORKER_ENABLED=false`.

Useful checks:

```bash
npm test
npm run check-types
npm run lint
npm run build
```

Shared domain tests live in `packages/shared`. API workflow tests live in `apps/api/src/__tests__` and use a temporary database. The web package is the Next.js workspace named `web` in `apps/storefront`.

Change job-source, matching, and resume rules in `packages/shared` and rebuild that package before expecting the API build to see them. Jest maps `@hunto/shared` to the TypeScript source, so API tests do not need the shared build.
