# GateFlow

A personal API gateway portfolio project. **Current delivery: project foundation.** Authentication, user routes, API keys, gateway forwarding, rate limiting, and traffic analytics are the next feature phase; they are not implemented or simulated in this shell.

The overall MVP target is 8–12 focused hours, not a guarantee. This repository prioritizes a small working vertical slice and retains credential security, ownership, trusted destinations, validation, payload/time limits, and atomic Redis operations. Advanced telemetry, scheduled retention, quotas, extensive health monitoring, and production infrastructure are deferred.

## What works now

- npm workspaces with Next.js App Router, React, Tailwind v4, source-owned shadcn-style primitives/configuration, and a strict TypeScript Express backend.
- A responsive dark workspace that fetches actual backend/dependency status through same-origin Next rewrites.
- PostgreSQL/Prisma configuration, generated ESM client, User/Session schema, and a reviewed baseline SQL migration. Authentication endpoints are not implemented yet.
- Real Redis client with connection state and bounded readiness checks; no in-memory substitute.
- Loopback-bound controlled sample upstream with clearly labeled fictional product data, bounded delay, and controlled status responses.
- Structured Pino metadata, safe error envelopes, server-generated request IDs, management JSON limits, and liveness/readiness endpoints.
- Local Compose configuration, random local credential setup, foundation tests, and an explicit real-services check.

No system packages, cloud resources, or deployments are included. There is no login yet; keep the foundation local. No Git commit or remote is created automatically.

## Project structure

```text
apps/
  api/
    prisma/                 schema and baseline migration
    src/
      config/               environment validation
      db/                   real Prisma/pg client
      lib/                  errors, logging, readiness, Redis
      middleware/           safe request context/logging
      app.ts                testable Express app factory
      server.ts             listener, clients, shutdown
    tests/                  foundation HTTP/security-boundary tests
  web/
    src/app/                App Router shell and design tokens
    src/components/         live status panel and UI primitives
    src/lib/                validated API client and class utility
    components.json         shadcn/ui configuration
packages/contracts/         shared safe Zod response contracts
examples/upstream/          controlled local sample HTTP service
infra/compose.yaml          PostgreSQL and Redis
scripts/                    env generation and real service check
```

The six planning documents remain at the root. Their new reduced-scope sections take precedence over the older expanded design. Installed versions and npm's lockfile are authoritative; earlier candidate version tables are not installation instructions.

## Requirements and package decisions

Use the existing **Node 22.17.0 and npm 11.4.2** on this machine. Package engines/peers were read from the npm registry before installation; there is no required Node upgrade. TypeScript 5.9 is deliberate: the selected typescript-eslint peer range excludes TypeScript 7. Prisma 7.10.1 is deliberate: the registry's Prisma 8 release candidate requires a newer Node and is outside this scope. React and React DOM use matching 19.3.1 versions. Exact direct versions and resolved transitive versions are recorded in package.json/package-lock.json; engine-strict is enabled.

The frontend follows shadcn's [manual installation workflow](https://ui.shadcn.com/docs/installation/manual): local components.json, semantic CSS variables, cn utility, CVA variants, and Radix Slot. No large template or CLI-driven project replacement is needed. Fonts use the system, with no build-time font download. Recharts/proxy middleware will be added with the features that need them.

Lint uses supported ESLint 10 with typescript-eslint, Next's plugin, and React Hooks directly. The all-in-one eslint-config-next package was omitted because its React/JSX-accessibility plugin peer ranges still exclude ESLint 10. No --force/--legacy-peer-deps workaround is used. Keyboard/accessibility checks remain part of manual UI review.

A narrowly scoped npm override moves typescript-eslint's minimatch dependency to 11.0.8 to address GHSA-g3hv-75wg-m249. Its use of minimatch(filePath, pattern, { dot: true }) was inspected for API compatibility; the chosen release already satisfies this Node runtime in ESLint's dependency tree. This applies to development lint tooling, not gateway request handling. Recheck/remove the override when upstream updates its dependency.

Docker is optional for frontend/backend foundation checks but required for the supplied local database/Redis setup. The application can show honest unavailable-service states without it. Supplying existing real PostgreSQL/Redis connection URLs is also supported; never use a production database for development migrations/tests.

## Run now, even without Docker

From PowerShell:

```powershell
cd C:\Users\amana\OneDrive\Desktop\GateFlow
npm.cmd ci
npm.cmd run setup:env
npm.cmd run dev
```

`npm ci` is for a fresh checkout or reproducing the locked install; dependencies already installed during this assignment do not need reinstalling. setup:env creates an ignored root .env with random local credentials and never overwrites an existing file or prints secrets. Dev first builds contracts and generates Prisma Client, then starts all three applications. Keep this terminal open; Ctrl+C stops the development processes.

Open **http://localhost:3000**. Default ports:

| URL | Expected behavior without Docker |
| --- | --- |
| http://localhost:3000 | Foundation workspace; backend connected, PostgreSQL/Redis not connected |
| http://127.0.0.1:4000/healthz/live | HTTP 200 with alive status |
| http://127.0.0.1:4000/healthz/ready | HTTP 503 with down dependency states |
| http://localhost:3000/api/v1/status | Actual Express status via Next rewrite; HTTP 503 while dependencies are down |
| http://127.0.0.1:4100/health | Sample upstream healthy response |
| http://127.0.0.1:4100/products | Fictional sample products with sample=true |
| http://127.0.0.1:4100/status/500 | Intentional sample HTTP 500 |
| http://127.0.0.1:4100/delay/1000 | Intentional one-second sample delay |

Readiness 503 is an expected diagnostic result, not a successful database check. The public status response contains no connection URLs or credentials. API defaults to loopback; no permissive CORS is configured. Next rewrites only to the local API port, never a user-supplied destination. No gateway endpoint exists yet.

## Install and configure Docker on Windows (user action)

Docker was not found on PATH or the checked standard system/per-user paths. Nothing was installed or changed at OS level.

1. Check your Windows edition/build using `winver`, virtualization in Task Manager → Performance → CPU, and `wsl --version`. The inspected build is 19045; edition, hardware support, and servicing eligibility remain unverified. Compare these with [Docker's current Windows prerequisites](https://docs.docker.com/desktop/setup/install/windows-install/), including WSL 2.1.5+ and Microsoft's servicing requirement. Do not assume the build number alone guarantees support.
2. If the machine is eligible and you choose to enable/install WSL, open an administrator PowerShell and run `wsl --install`; restart when requested. For existing WSL use `wsl --update`, then `wsl --set-default-version 2`. These are system changes for you to approve/run, not actions performed by this project.
3. Download Docker Desktop from that official page, run its installer, select the WSL 2 backend, and restart if prompted. Start Docker Desktop and wait for its engine. Use Linux containers, not Windows containers.
4. Open a new terminal and verify `docker --version`, `docker compose version`, and `docker info`. If your Windows installation is not supported, use an approved supported machine/environment; do not install an obsolete Docker release merely to bypass prerequisites.

Then, from the repository root:

```powershell
npm.cmd run setup:env
npm.cmd run infra:up
npm.cmd run infra:status
npm.cmd run db:migrate:deploy
npm.cmd run test:services
npm.cmd run dev
```

Compose binds PostgreSQL/Redis to 127.0.0.1, requires generated passwords, persists PostgreSQL in a named volume, and uses Redis noeviction with a 64 MiB memory cap. Redis counters are intentionally ephemeral. Images follow PostgreSQL 17/Redis 8 major tags; exact digests have not been verified without Docker and should be recorded on the first successful container run. This is a local setup, not a hardened production deployment.

Use `npm.cmd run infra:down` to stop containers while preserving the database volume. Do not add `-v` unless you intentionally want to destroy local data. Changing .env's database password after the volume was initialized does not change PostgreSQL's stored password automatically.

## Checks and builds

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run db:validate
npm.cmd run build
npm.cmd run test:services
```

The normal unit/HTTP tests inject probe functions to test error handling and timeouts. They do **not** claim that a PostgreSQL server or Redis Lua operation succeeded. test:services connects to real services, queries the migrated User table, and runs Lua against a unique expiring Redis key. It fails when dependencies/migrations are absent; it never creates a mock substitute or flushes shared Redis data.

For production-mode local smoke testing after build, run these in three separate terminals:

```powershell
npm.cmd run start -w @gateflow/api
npm.cmd run start -w @gateflow/web
npm.cmd run start -w @gateflow/sample-upstream
```

Do not run dev and production servers simultaneously on the same ports. After changing shared contracts, restart root dev so it rebuilds them. After editing schema.prisma, run db:generate; apply a new migration only with an available disposable development database.

## Foundation verification record

Verification is in progress. Final results and environment blockers will be recorded here after checks complete. No real database/Redis pass or migration execution is claimed without evidence.

## How the foundation works

The browser fetches /api/v1/status on its own origin. Next forwards that fixed path to Express. Express checks PostgreSQL with a bounded query and Redis with a real PING, then returns a shared validated contract. The UI distinguishes an unreachable API from reachable API/dependency failures. /healthz/live skips dependencies so process health can be distinguished from readiness.

Every Express request receives a generated UUID. Logging writes only approved method/endpoint labels, response status, completion, and duration. Query values, dynamic paths, bodies, credentials, and raw exceptions are omitted. Management JSON parsing is limited to 64 KiB and does not consume future proxy streams. Unexpected failures return a stable error code/request ID instead of a stack trace. Prisma/Redis clients are constructed only in the server lifecycle, allowing meaningful HTTP unit tests without fake production clients.

## Troubleshooting

| Symptom | First step |
| --- | --- |
| npm.ps1 cannot run | Use npm.cmd / npx.cmd; do not change execution policy |
| Engine mismatch | Check node --version against package.json; do not use --force or disable engine-strict |
| Missing DATABASE_URL / REDIS_URL | Run setup:env from the root; it does not print values |
| Redis warnings / readiness 503 | Start Docker/services, check .env locally, then test:services |
| Prisma table missing | Run db:migrate:deploy after PostgreSQL is reachable |
| P1001 / connection refused | Confirm container health and configured loopback ports |
| Address already in use | Stop your previous dev processes; API_PORT/SAMPLE_PORT are configurable in .env |
| Locked files/EPERM in node_modules | Close processes using the files, retry once; OneDrive/antivirus can interfere. Do not disable security software or move the project automatically |
| Web shows backend unavailable | Confirm Express is listening and /healthz/live responds, then Refresh status |

Study next: npm workspaces, ESM vs TypeScript compilation, Express middleware, runtime validation vs static types, liveness vs readiness, Docker volumes, Prisma migrations, and dependency-isolated tests. Next implementation task: authentication and the protected dashboard, then owned route/key management and the gateway vertical slice.
