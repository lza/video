# Enterprise Video Platform

TypeScript full-stack monorepo for the enterprise video upload, distributed transcoding, review, and delivery platform.

## Toolchain

- Node.js `26.15.0`
- pnpm `12.31.0`
- Container base: `node:26.15.0-bookworm-slim`

The root `package.json` pins pnpm through `packageManager`. CI and Docker verify the exact runtime versions. Use the same versions locally.

## Workspace

- `apps/web`: Next.js web application and future Route Handlers.
- `packages/shared`: cross-workspace shared primitives; domain contracts are introduced in the relevant later work package.
- `packages/db`: database runtime boundary; Drizzle schema and migrations are introduced in WP-02.
- `workers/transcoder`: isolated transcoder runtime boundary; implementation is reserved for WP-07.

The repository uses one root `pnpm-lock.yaml`. Do not create nested lockfiles.

## Development

```sh
npm install --global pnpm@12.31.0
pnpm install --frozen-lockfile
pnpm check:runtime
pnpm --filter @video/web dev
```

Common quality gates:

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm security:audit
pnpm security:licenses
pnpm build
```

Database integration tests, API tests, Playwright E2E, object-storage tests, and transcoder fault-injection suites are added with the work packages that introduce those runtime capabilities. Their absence in this bootstrap is not a coverage claim.

## Container

The multi-stage `Dockerfile` uses the exact Node.js 26.15.0 Bookworm slim image for dependency, build, and runtime stages. OCI build, SBOM, Trivy, multi-architecture publication, and deployment remain gated for the later production-readiness work package; ordinary PR CI does not publish images.
