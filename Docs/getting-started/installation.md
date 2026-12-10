# Installation Guide

> **Last Updated:** July 17, 2026
> **Version:** v1.0.0
> **Status:** Stable

---

# Overview

This guide walks you through setting up **HuntO** on your local machine for development.

HuntO is built as a **Turborepo monorepo**, allowing multiple applications and shared packages to be developed, tested, and deployed from a single repository.

By the end of this guide, you'll have:

- The HuntO repository cloned locally
- All project dependencies installed
- Environment variables configured
- Development servers running successfully

---

# Prerequisites

Ensure the following software is installed before beginning.

| Software          | Recommended Version | Required |
| ----------------- | ------------------: | :------: |
| Node.js           |   22.x LTS or newer |    ✅    |
| npm               |       10.x or newer |    ✅    |
| Git               |              Latest |    ✅    |
| Docker (Optional) |              Latest | Optional |

> **Note**
>
> HuntO uses **npm Workspaces** together with **Turborepo** for dependency management and task orchestration.

---

# Clone the Repository

Clone the repository from GitHub.

```bash
git clone https://github.com/<your-org>/HuntO.git

cd HuntO
```

Replace `<your-org>` with your GitHub organization or username.

---

# Install Dependencies

Install all dependencies for every workspace.

```bash
npm install
```

This command installs dependencies for:

- Applications
- Shared packages
- Development tooling
- Build utilities

Since HuntO uses **npm Workspaces**, no additional installation is required for individual packages.

---

# Verify Installation

Confirm that Turborepo is available.

```bash
npx turbo --version
```

Example output:

```text
2.x.x
```

---

# Repository Structure

After installation, your project should resemble:

```text
HuntO/
├── apps/
├── packages/
├── docs/
├── package.json
├── turbo.json
└── README.md
```

---

# Install Environment Variables

Before starting the application, configure the required environment variables.

Refer to:

- `docs/getting-started/environment.md`

for a complete explanation of every environment variable.

---

# Start Development

Run all applications simultaneously.

```bash
npm run dev
```

or

```bash
npx turbo dev
```

Turborepo will automatically:

- Detect affected workspaces
- Build shared packages
- Start development servers
- Cache build outputs
- Watch for file changes

---

# Build the Project

Create production builds for all applications.

```bash
npm run build
```

or

```bash
npx turbo build
```

---

# Run Tests

Execute every configured test suite.

```bash
npm test
```

or

```bash
npx turbo test
```

---

# Lint the Repository

Check the codebase for linting issues.

```bash
npm run lint
```

---

# Format the Code

Automatically format the repository.

```bash
npm run format
```

---

# Clean Cached Builds

Clear Turborepo caches and generated artifacts.

```bash
npx turbo clean
```

If required, remove installed dependencies.

```bash
rm -rf node_modules
rm package-lock.json

npm install
```

---

# Updating Dependencies

To update project dependencies:

```bash
npm update
```

To install a new dependency in a specific workspace:

```bash
npm install <package-name> --workspace=<workspace-name>
```

Example:

```bash
npm install axios --workspace=web
```

---

# Troubleshooting

## Installation fails

Delete cached dependencies and reinstall.

```bash
rm -rf node_modules
rm package-lock.json

npm install
```

---

## Turborepo command not found

Use:

```bash
npx turbo dev
```

instead of relying on a globally installed Turborepo.

---

## Environment variable errors

Ensure your `.env` files are correctly configured.

See:

- `docs/getting-started/environment.md`

---

## Build cache issues

Clear the Turborepo cache.

```bash
npx turbo clean
```

Then rebuild.

```bash
npm run build
```

---

# Next Steps

After completing the installation:

1. Configure environment variables.
2. Review the development workflow.
3. Start the local development server.
4. Explore the project architecture.

Recommended reading:

- `environment.md`
- `development.md`
- `docs/architecture/overview.md`

---

# Related Documentation

- `README.md`
- `docs/getting-started/environment.md`
- `docs/getting-started/development.md`
- `docs/getting-started/deployment.md`
- `docs/architecture/overview.md`
