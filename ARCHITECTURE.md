# GateFlow — Architecture

## Hosted registration correction

Production registration is operator-controlled, default off. `parseEnv` validates the optional true/false string; `registrationEnvironment` carries the effective policy to API and Next children; `server.ts` uses `isRegistrationEnabled` for `createApp.auth.registrationEnabled`; `createApp` passes it to `createAuthHttp`, which enforces it after existing abuse/input guards. The login page reads the flag dynamically at runtime. This supersedes earlier mandatory-disabled signup claims without changing ingress, secrets, cookie, Origin or ownership boundaries.

## Phase 10 — single-service Render preparation

This section supersedes earlier deployment prerequisites and stop instructions. Implemented topology: Render TLS → public Node ingress (`0.0.0.0:PORT`) → loopback Express API/gateway, loopback Next UI, loopback controlled sample. Production Next has no API/probe rewrites. The launcher validates production HTTPS origin, distinct ports, disabled registration and verified Neon/Upstash TLS, starts direct Node children with explicit environment allowlists/heap caps, waits for bounded private readiness, supervises unexpected exits and drains/kills on shutdown. No cloud deployment is performed.

Ingress preserves raw path/query, Origin, auth and management headers, cookies and streaming backpressure to Express, strips hop-by-hop/spoofed forwarding headers, rejects ambiguous targets/upgrades/CONNECT/TRACE/Expect, and exposes only minimal liveness. Express never trusts forwarded identity; visitors and SSR share existing socket-IP auth/management allowances. Production status requires authentication. Limits: 64 ingress sockets, 16 active requests/4 gateway streams, 8 active API requests, one production scrypt job at unchanged KDF parameters. Existing stream/deadline/destination/security policies remain.

Atomic existing Redis INCR/expiry guards enforce deployment-wide 120 gateway attempts/minute and 2,000/day before lookup, then 60 attempts/minute and 1,000/day per valid route UUID before lookup; denials count in first-attempt-anchored windows. Global budgets bound random route counter allocation. These ceilings are shared across keys; the separate existing Redis-clock per-key quota is unchanged. Pre-lookup rejections are excluded from analytics; no schema migration. Redis errors fail closed. Budget exhaustion is a controlled availability loss, not DDoS protection.

See [RENDER.md](RENDER.md) for exact configuration, resource estimates, migrations, release gates and rollback. 512 MB runtime viability, patched hosted Node 22.23.5, actual Render HTTPS/signal/cold-start and load behavior remain unverified until hosting. Earlier verification records are historical.

## Phase 8 — reviewed local architecture (2026-11-17)

This section and README's Phase 8 deployment prerequisites supersede historical plans below. Authentication, owned route/key management, loopback sample forwarding, per-key Redis quotas and owner-scoped analytics are implemented. The user verified their live journeys. No public deployment, additional domain, external upstream support, automatic retention, general request-log browser or browser tester is implemented by this review.

The reviewed checkpoint `447aa15` bounds the shared Redis queue to 128 sent/unsent commands, coalesces concurrent readiness probes until actual driver settlement, uses a monotonic gateway deadline, validates gateway Lua decisions, rejects non-loopback API_HOST at configuration parsing, fixes stale key-filter rows, adds Next framing/referrer/nosniff headers, hardens isolated-test database checks and pins patched minimatch. The current review adds a 15-second sequential Redis heartbeat and 30-second socket inactivity timeout. The installed client's 1.8-second command timeout covers queued commands; sent commands keep reply slots. The independent HTTP guards still time out at 1.8 seconds and fail closed. Socket destruction rejects unresolved work and invokes the existing bounded reconnect backoff. No timed-out admission is replayed, and no local quota fallback exists. A command with a lost reply may have executed. Heartbeat traffic can postpone inactivity expiry; roughly 45 seconds plus backoff is expected for an otherwise quiet silent connection. Healthy idle sockets stay connected. This costs up to roughly 5,760 heartbeat commands/day per process; budget existing Upstash usage accordingly.

Auth Lua results now require safe positive integer counts and a nonnegative TTL within the window. Missing expiry/malformed output fails closed rather than trusting a compromised counter. The counter algorithm and allowances remain unchanged. Existing gateway key expiry/revocation, route binding, stream limits and literal target checks remain unchanged.

Review limits: no pre-auth gateway/route-wide limits or total connection cap; public probes are unauthenticated; Next/SSR share a socket-IP management allowance; no trusted-ingress identity configuration; concurrent route edits remain last-write-wins; telemetry and logs require storage/traffic budgets. Four SQL integration tests need a separate named test database. Core ownership/SSRF/auth/socket/telemetry behavior is tested at isolated boundaries, not a full public deployment. See [README](README.md#deployment-prerequisites--blockers-not-deployment-steps) for HTTPS, Secure cookies, exact Origin, ingress, runtime patching, resource/secrets/TLS and backup/retention release gates. Do not remove loopback restrictions to work around these prerequisites.

Runtime validation was performed on Node 22.17.0; npm audit does not certify that runtime. Patch the supported Node line and reverify before exposure. No OS changes were made. Current execution evidence, skipped checks and user-reported manual verification are separated in [TASKS](TASKS.md#phase-8-final-review-evidence).

## Phase 7 — gateway analytics (current; supersedes older phase scopes)

The user manually verified Phase 6 five successes, HTTP 429, and quota reset. This phase adds RequestEvent metadata and an owner-scoped Overview dashboard; prior traffic is not backfilled. Analytics covers requests with a safely parsed gateway path whose route lookup succeeds, including known-route credential failures, disabled/archived-route rejections, authenticated rate-limit denials, and interrupted responses. Malformed paths/credential queries rejected before lookup, unknown routes, route-lookup database failures, and disconnects before owner resolution are excluded. Management and infrastructure probes never count. These are recorded-request metrics, not a complete attempt ledger.

Only server-generated request ID, owner/route IDs, UTC start timestamp, allowlisted method, committed response status (nullable), monotonic duration, completion flag, and allowlisted outcome are persisted. No key material/digests, passwords, cookies, headers, query values, paths, bodies, IPs or raw errors enter the event table. A composite route/owner FK prevents attribution to a different owner. Existing route history remains archived. One finish/close finalizer creates at most one event. Timeouts/overflow after headers keep the actual committed status and are marked incomplete. An upstream HTTP 500 with a completed transport has outcome completed and counts as a 5xx error.

Telemetry inserts are best effort, not on the response's success path: at most four unresolved inserts, no queue/retries, 1.5-second confirmation budget, plus existing database pool/query bounds. Overflow is dropped. Timed-out inserts retain their slot until the driver settles, preventing unbounded pending work; a late write may still commit. Owner-scoped pending/unconfirmed diagnostics are process-local, cached for at most 1000 owners, may be forgotten, reset on restart, and cannot prove historical completeness. Saturation/outage/crash/shutdown can lose records. Automatic cleanup and durable delivery remain deferred. Data remains stored until separately authorized manual cleanup; seven days is the maximum query range, not an automatic deletion guarantee.

GET /api/v1/analytics?range=1h|24h|7d defaults to 24h and requires the existing session/Redis management guard. Optional routeId must belong to the session owner (including archived routes); foreign IDs return 404. Arbitrary owner/from/to fields are rejected. Every SQL query filters owner and the same [from,to) startedAt interval. A bounded repeatable-read snapshot computes totals, completed count, success rate (completed 2xx / all completed), mean latency (completed responses only), completed 4xx/5xx/429 counts, interruptions, time buckets, top 100 per-route aggregates, and latest 20 safe event records. Empty populations return total 0 and null success/latency, displayed as an em dash. Traffic buckets are 60/900/3600-second intervals anchored at the requested UTC range start; empty buckets count zero retained records. Completed status classes and interruptions are separate. The partial current interval is bounded by to. Owner/time and owner/route/time indexes support the filters. No p95, generic log browser, or analytics seeding is added.

Overview uses real data, manual refresh, 1h/24h/7d selection, KPI cards, SVG traffic bars with an exact-count table, labelled status distribution, route performance, and recent metadata. It preserves live infrastructure status. Request races are aborted, old-range data is hidden, and failed refreshes label retained same-range data stale. No chart library or dependency is needed for these simple accessible charts. Source/build checks do not establish browser accessibility conformance.

The additive migration is 20261116000300_gateway_events. Use npm.cmd run db:generate and npm.cmd run db:migrate:deploy for other databases/checkouts; current execution evidence is in TASKS.md. No reset, destructive cleanup, credential change, Docker/WSL requirement, public deployment, or automatic commit. Existing auth, route/key management, proxy and Redis limits are retained. Four optional PostgreSQL tests require an explicitly named isolated TEST_DATABASE_URL; no synthetic fixtures touch Neon development data.

## Phase 6 — Redis gateway limits (current, overrides older phase notes)

The user manually verified Phase 5 authenticated HTTP 200/sample JSON and missing/invalid key rejection. Gateway rate limiting is now active: each validated route/key pair gets the route's current configured allowance per fixed UTC minute. Redis TIME selects the window; one Lua script checks count, conditionally increments, and sets absolute expiry at the boundary. Denials do not increment or extend the window. EVALSHA uses bounded EVAL fallback only for NOSCRIPT. The command wait is capped at 1.8 seconds; unavailable Redis, script errors, malformed results, or timeouts fail closed with sanitized 503. No local counter fallback exists. The existing auth abuse limiter is unchanged.

Admission occurs after route/key/catalog/method/payload-header validation and before an upstream connection. Invalid keys do not touch counters. Redis keys contain only a versioned namespace, route UUID, and SHA-256 key digest. RateLimit-Limit is configured requests/minute; RateLimit-Remaining is the post-admission allowance; RateLimit-Reset is rounded-up seconds until the Redis-clock window ends. On 429, remaining is zero and Retry-After equals Reset. Headers are returned on admitted requests (including later upstream failures) and quota rejection; invalid credentials/Redis failures have no fabricated rate metadata. These fields are GateFlow's explicit contract, not a claim of standards conformance.

Lowering/increasing a route limit retains counts already used in the minute. Every admitted request consumes one slot, including subsequent upstream failure, cancellation, or timeout; no refunds/retries. A timed-out Redis command can conservatively consume allowance even though forwarding is refused. Redis restart/eviction can lose counters; fixed windows permit boundary bursts. Lists display configured policy, not live usage metrics. No route-wide/ingress cap, analytics, public deployment, new dependency, database migration, .env edit, or automatic commit is part of Phase 6. Keep the existing loopback-only restriction. Tests use unique expiring namespaces and exact-key cleanup, never FLUSHALL.

Current assignment: Phase 5 secure local reverse proxy. The Phase 5 checkpoint and README manual instructions supersede older phase status statements below. Phase 4 core functionality was manually verified by the user. Gateway rate limiting and analytics remain deferred; no public exposure or automatic commit.

Status: Phase 4 route/key management added to user-verified authentication, 2026-11-16. [PRD](PRD.md) defines scope; [DATABASE](DATABASE.md) defines persistence; [TASKS](TASKS.md) records checks.

Phase 4 (supersedes older next-feature notes): modular management HTTP/service/Prisma-store files reuse auth/Origin/Redis guards. Owner comes from the validated session, combined with IDs in every resource query. Server-only trusted-services.ts exposes a safe catalog projection; the initial sample permits only exact supported paths and GET/HEAD, with a narrow fixed loopback target. No arbitrary URL or network proxy is added. ApiRoute/ApiKey use an additive migration, explicit safe response projections, and bounded 50-row UUID pages. Configured path is within a service and the UUID gateway namespace remains planned; active path uniqueness is per owner, including disabled routes. Archive and key issuance lock the same scoped route row in bounded transactions. Archive disables and revokes keys atomically; revocation is idempotent. Count quotas/catalog DB sync remain deferred. The production frontend uses the shared protected shell with real Routes/API Keys data and native dialog confirmations; secrets stay only in ephemeral reveal state. No dependency was added.

Isolated tests use store doubles; an opt-in PostgreSQL suite requires a database named gateflow_test or gateflow_test_<suffix>, never loads .env, and creates/drops only its own random schema. Migration and manual cloud development use the existing DATABASE_URL separately. Do not equate skipped SQL/race tests with a locking proof. Gateway-time key admission, DNS/address binding, TLS/redirect/header policy, streaming, and traffic limiting remain unimplemented and mandatory for the next phase.

Current implementation supersedes historical inspection/candidate details below: existing npm-workspace app, Node 22.17.0, Neon PostgreSQL and Upstash TLS Redis, with baseline migration applied at checkpoint 034be60. Docker/WSL is unavailable and not required. The existing .env is preserved. Authentication uses the section 5 scrypt/session/Origin design, a feature-local Prisma store, and shared safe contracts; no new dependency or migration is needed. Signup defaults on only in development, configurable via REGISTRATION_ENABLED. Production requires HTTPS APP_ORIGIN. Unsafe requests always require JSON, including logout with an empty object. No cross-origin CORS mode is enabled.

Redis atomically counts credential IP attempts (20/15 minutes), canonical account attempts (10/15 minutes), and management IP requests (300/minute), with a bounded 1.8-second admission wait and fail-closed 503. Only socket IP is trusted. Two concurrent scrypt derivations are allowed; overflow returns 503 without queuing. Login rotates/revokes the browser's previous session; other devices remain signed in. Protected Next layouts fetch Express directly over fixed loopback, forward only the session cookie, and use no-store. Client checks run on focus/visibility and each visible minute; Express independently validates each protected API call. SSR checks share Next's socket-IP allowance. Future resource queries must combine the requested resource ID with the authenticated res.locals.ownerId. Full resource ownership tests remain deferred until those resources exist.

## Revised initial implementation

The 8–12 hour overall MVP target supersedes the expanded schedule. Keep Next.js + one Express backend, shared safe contracts, PostgreSQL/Prisma, and real Redis. Use the installed Node 22.17.0 when published package engines permit it; exact installed versions in package.json/package-lock.json supersede the earlier candidate table. No Node 24 upgrade is required merely to follow the original plan.

Use simple bounded-time event inserts and basic count/mean/error-rate SQL. Defer the event batch queue, retry machinery, timers/automatic retention, complex resource quotas, upstream-health scheduler, p95/advanced charts, CI/hosting and production ingress work. Retain destination/SSRF controls, payload/time bounds, ownership, hashed credentials and atomic Redis limits. Foundation includes safe errors/logging, a real readiness check, a controlled sample service, and a status shell; it does not expose a gateway route before authorization/security are implemented. Remaining sections describe the fuller design and apply only where consistent with this reduced scope.

## 1. Workspace and environment inspection

| Item | Observed result |
| --- | --- |
| Workspace | `C:\Users\amana\OneDrive\Desktop\GateFlow`; initially empty, including hidden entries |
| Existing instructions | No AGENTS.md found in the workspace or checked ancestor directories |
| Git | `2.50.1.windows.1`; workspace is not a Git repository |
| Node.js | `v22.17.0` available on PATH |
| npm | `11.4.2` via `npm.cmd`; `npm --version` hits the blocked PowerShell `npm.ps1` shim |
| pnpm | Not found on PATH; unnecessary for the proposed npm workspaces |
| Docker/Compose | `docker` not found on PATH; engine, WSL, and container support not verified |
| PostgreSQL/Redis clients | `psql` and `redis-cli` not found on PATH; this does not establish whether remote services exist |
| OS | Windows NT `10.0.19045.0` reported by the environment |
| IDE attachment | Referenced `Pasted text.txt` was unavailable at its supplied path; the full user brief in conversation was used |

Read-only inspection used Get-Location, Get-ChildItem -Force, rg --files with project/instruction filters, Get-Command, Test-Path/Get-Content for ancestor instructions, node --version, npm --version, npm.cmd --version, git --version, git rev-parse --is-inside-work-tree, docker --version, docker compose version, and System.Environment.OSVersion. `rg` found no files; Git reported no repository; Docker commands were unavailable. No execution-policy changes, installs, application scaffolding, or infrastructure operations occurred.

## 2. System shape

Use an npm-workspaces monorepo with a Next.js application and a modular Express backend. PostgreSQL and Redis are supporting infrastructure. The backend owns both management APIs (the control plane) and gateway forwarding (the data plane) inside one deployable process. These terms describe responsibilities, not separate microservices.

```mermaid
flowchart LR
    Browser[Developer browser] --> Edge[Same-origin ingress]
    Consumer[API consumer with route key] --> Edge
    Edge -->|Pages and assets| Web[Next.js App Router]
    Edge -->|/api/v1/*| Management[Express management modules]
    Edge -->|/gateway/*| Gateway[Express gateway pipeline]
    subgraph Backend[One Node.js backend process]
        Management
        Gateway
        Jobs[Health and retention timers]
        Writer[Bounded event writer]
    end
    Management --> DB[(PostgreSQL)]
    Gateway --> DB
    Management --> Redis[(Redis)]
    Gateway --> Redis
    Gateway -->|Validated destination only| Upstream[Trusted sample or approved service]
    Gateway --> Writer
    Writer --> DB
    Jobs --> Upstream
    Jobs --> DB
```

The sample service is a development/test fixture, not a new GateFlow business microservice. It should expose deterministic JSON responses, a health endpoint, controlled status codes, and controlled delays. Deployment uses one backend replica initially; timers are not designed for multiple replicas.

Local development: Next.js on port 3000, Express on 4000, database/Redis in containers. Next.js development rewrites send `/api/v1/*` and `/gateway/*` to Express, preserving one browser origin. Integration tests target Express directly, and a browser smoke test verifies the rewrites. In a hosted deployment, a small ingress such as Caddy can route both paths directly to Express and other paths to Next.js; this avoids making Next.js the production data plane. Hosting/ingress selection is deferred.

## 3. Compatibility review and version policy

The following are proposed version families checked against official documentation/source metadata, not an installed or tested dependency graph. Source branches may move or contain prereleases. Exact registry releases, security advisories, peer dependencies, and container tags must be rechecked in Phase 1; then pin exact direct versions and commit one lockfile. Never use `--force` or `--legacy-peer-deps` to conceal a mismatch.

| Component | Proposed baseline | Compatibility evidence / implementation implication |
| --- | --- | --- |
| Node.js | Latest patched 24.x LTS | Shared local/CI/container target. Existing 22.17 meets several documented floors but is not the chosen maintained patch baseline. See [Node release policy](https://nodejs.org/en/about/previous-releases). |
| Package manager | npm bundled with selected Node, pinned in packageManager | Use npm workspaces; Windows commands may use npm.cmd. No extra package-manager installation needed. |
| Next.js + React | Patched Next 16.x; React/React DOM 19.x matching exact versions | Next 16 documents Node >=20.9 and TS >=5.1. Verify its actual React peer range when selecting patches. [Next 16 guide](https://nextjs.org/docs/app/guides/upgrading/version-16). |
| TypeScript | 5.9.x, strict | Meets documented Next, Prisma 7, and Zod 4 floors; recheck any selected packages that now require TS 6. Do not migrate majors simply because a repository main branch uses them. |
| Tailwind CSS | 4.x with matching @tailwindcss/postcss | Use v4 CSS-first configuration and PostCSS integration. [Next.js installation guide](https://tailwindcss.com/docs/installation/framework-guides/nextjs). |
| shadcn/ui | Current stable CLI/source compatible with React 19/Tailwind 4 | Components are copied into the repository; record CLI version and commit generated source. [Compatibility guide](https://ui.shadcn.com/docs/tailwind-v4). |
| Recharts | Stable 3.x | Tagged 3.x metadata accepts React 19; react-is must match installed React. Client components only. [Tagged package](https://raw.githubusercontent.com/recharts/recharts/v3.0.0/package.json), [official installation](https://github.com/recharts/recharts#installation). |
| Lucide | Stable lucide-react release with React 19 peer support | Pin actual published version; repository package version placeholders are not release evidence. [Official package source](https://github.com/lucide-icons/lucide/blob/main/packages/lucide-react/package.json). |
| Express | Stable 5.x + matching @types/express 5.x | Node >=18; routing syntax and rejected promises differ from Express 4. Prefer a mounted gateway middleware over legacy wildcard examples. [Migration guide](https://expressjs.com/en/guide/migrating-5/). |
| Prisma | Stable 7.x; matching prisma, @prisma/client, @prisma/adapter-pg versions; pg 8.x subject to adapter metadata | Use ESM, generated client output, explicit env loading/prisma.config.ts, and PostgreSQL driver adapter. Prisma 8 documentation currently describes a release candidate; do not silently follow it. [Prisma 7 guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/v7), [requirements](https://docs.prisma.io/docs/orm/reference/system-requirements). |
| PostgreSQL | Patched 17.x | Conservative supported major; validate selected Prisma adapter and migrations against this exact container. [Support policy](https://www.postgresql.org/support/versioning/). |
| Redis + client | Redis 8.x; stable node-redis 5.x (`redis` package) | Required operations are Lua, TIME, INCR, TTL, and expiry. Tagged client metadata supports Node >=18; validate exact server/client pairing. [Client guide](https://redis.io/docs/latest/develop/clients/nodejs/), [5.x metadata](https://raw.githubusercontent.com/redis/node-redis/redis@5.8.3/packages/redis/package.json), [Docker guide](https://redis.io/docs/latest/operate/oss_and_stack/install/install-stack/docker/). |
| http-proxy-middleware | Stable 4.x | Current source is ESM, lists Express 5 in development tests, and requires Node ^22.15, ^24, or >=26. Do not copy v2/v3 hook examples without checking v4. [Official metadata](https://github.com/chimurai/http-proxy-middleware/blob/master/package.json), [documentation](https://github.com/chimurai/http-proxy-middleware). |
| Zod | Stable 4.x | Officially tests TS >=5.5; strict mode required. [Requirements](https://zod.dev/). |
| Pino | Stable 10.x plus compatible pino-http | Verify Node engine/peer metadata and safe serializers at selection time. [Official package](https://github.com/pinojs/pino/blob/main/package.json). |
| Vitest + Vite | Stable Vitest 5.x with compatible Vite release | Current guide requires Node >=22.12 and Vite >=6.4; pin matching coverage package if used. Vite is test tooling, not a replacement for Next. [Guide](https://vitest.dev/guide/). |
| Supertest | Stable 7.x + compatible types | Official package metadata lists Node >=14.18; run against Express 5 app/listener. [Source](https://github.com/forwardemail/supertest/blob/master/package.json). |
| Docker / Compose / Actions | Supported Docker engine, Compose v2, GitHub Actions | Version/prerequisite selection deferred until container setup is possible; pin images and Actions to reviewed versions/digests/commit SHAs. |

Declared engine/peer compatibility is necessary but insufficient. Phase 1 must demonstrate a Next build, backend ESM build/start, Prisma generate and PostgreSQL round trip, Redis Lua round trip, an Express proxy round trip, and a Vitest/Supertest test. Exact package releases remain unselected until that work is authorized.

No stack replacement is necessary. Node's built-in asynchronous scrypt avoids an additional native password dependency on Windows; Argon2id is an alternative if a maintained compatible package is selected. A small ingress is justified for HTTPS and path routing. A queue, ORM repository framework, Redux store, and microservice split are not justified by this scope.

## 4. Module boundaries and code organization

- HTTP handlers parse input and serialize output; services own business rules and transactions. Query helpers live within their feature when reused; do not create a generic repository layer.
- `gateway` owns destination resolution, admission, forwarding, deadlines, and response policy. It calls shared key/rate-limit services rather than dashboard HTTP endpoints.
- `telemetry` owns event recording and read queries; operational Pino output is separate from dashboard request records.
- `health` and `maintenance` run bounded non-overlapping timers started from the server entrypoint, never module import side effects.
- Shared contracts contain Zod DTO schemas and safe types only. No Prisma client, database entity with secrets, or server configuration can enter the browser bundle.
- Use built-in fetch and small feature hooks initially. Adopt a server-state library only if invalidation/refetch complexity warrants it.

```text
GateFlow/
  PRD.md ARCHITECTURE.md DATABASE.md DESIGN.md AGENTS.md TASKS.md
  package.json package-lock.json
  .env.example .gitignore
  apps/
    web/
      src/app/
        (auth)/login/ register/
        (dashboard)/overview/ routes/ api-keys/ logs/ analytics/ health/ tester/
        layout.tsx globals.css
      src/components/ui/             # reviewed shadcn source
      src/components/layout/
      src/features/                 # route/key/log/tester components and hooks
      src/lib/                      # API client, formatting, safe config
      next.config.ts
    api/
      src/app.ts                    # Express app factory, no listening side effects
      src/server.ts                 # listener, lifecycle, scheduled jobs
      src/config/                   # Zod-validated env and upstream catalog
      src/db/                       # Prisma client and pool lifecycle
      src/generated/prisma/         # generated at build, not hand-edited
      src/lib/                      # crypto, errors, logging, Redis client
      src/middleware/               # request IDs, sessions, CSRF, validation
      src/modules/
        auth/ routes/ api-keys/ gateway/ rate-limit/ telemetry/ health/
      src/jobs/                     # event flushing, retention, health schedule
      prisma/schema.prisma
      prisma/migrations/
      prisma.config.ts
      tests/unit/ tests/integration/
  packages/contracts/src/
  examples/upstream/                 # controlled JSON/text sample service
  infra/compose.yaml
  infra/docker/                     # Dockerfiles; ingress config if later needed
  scripts/                          # explicit setup/demo/verification commands
  .github/workflows/ci.yml
```

This tree is proposed; only the six documentation files exist now. Backend compilation uses ESM with TypeScript NodeNext resolution and runtime-valid relative imports; frontend uses Next's bundler resolution. Shared contracts must expose a deliberate build/output strategy. Validate Prisma generated imports in the compiled backend; do not assume a tsx-only dev run proves deployment compatibility.

## 5. Management API and authentication

Prefix: `/api/v1`. JSON responses use `{ data, meta? }`; errors use `{ error: { code, message, requestId, fields? } }`. No stack traces, SQL text, secrets, or upstream connection details in client errors. Gateway success bodies are the upstream bodies, not this envelope.

| Area | Proposed endpoints |
| --- | --- |
| Authentication | POST /auth/register, /auth/login, /auth/logout; GET /auth/me |
| Routes | GET/POST /routes; GET/PATCH/DELETE /routes/:id (DELETE means archive) |
| Keys | GET /api-keys; POST /routes/:id/api-keys; POST /api-keys/:id/revoke |
| Trusted services | GET /upstreams (safe service names, allowed paths/methods, no internal addresses) |
| Observability | GET /logs, /analytics, /health (all scoped to owned routes) |
| Operational probes | GET /healthz/live and /healthz/ready outside the management prefix; minimal non-sensitive responses |

Registration is enabled locally and disabled by default for hosted demos. Passwords use async scrypt with random salt and a versioned parameter encoding. Initial parameters: N=131072, r=8, p=1, maxmem >=256 MiB; limit concurrent derivations and benchmark on the actual host. Reject overlong passwords before hashing; allow 12–128 characters without trimming or composition rules. Use constant-time comparison and a dummy hash for unknown accounts. This choice follows the scrypt option in [OWASP password-storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html); it is not a completed security assessment.

Sessions are 32 random bytes encoded as an opaque cookie; store SHA-256(token), owner, expiry, and revocation in PostgreSQL. Generate a new token at login; expire absolutely after 24 hours; invalidate on logout. Production cookie: `__Host-gateflow-session`, HttpOnly, Secure, SameSite=Lax, Path=/, no Domain. Local HTTP uses a separate development cookie name without Secure. Do not store auth tokens in localStorage.

For all unsafe management requests, including login/register/logout, require exact configured Origin and `X-GateFlow-Request: 1`; require application/json for bodies. Reject missing/disallowed origins for these browser endpoints. No management state changes on GET. Same-origin deployment needs no permissive CORS; any explicit local cross-origin mode uses an exact allowlist and credentials, never wildcard. Browser protection complements session checks; CORS is not authorization. Return Cache-Control: no-store for sensitive management responses and disable shared Next caches for user data. An optional Next redirect check improves navigation but Express remains authoritative.

Every resource operation derives owner ID from the authenticated session, never the payload. Database lookups combine resource ID and owner ID; foreign IDs return 404. Key creation verifies route ownership in the same transaction. Maximum-resource counts require serialization per owner/route to prevent concurrent quota bypass.

API keys contain at least 32 random bytes plus a recognizable `gf_live_` prefix. Store a SHA-256 digest and a short display prefix, never recoverable ciphertext. Fast hashing is appropriate for high-entropy random keys, unlike passwords. A key belongs to one route; lookup verifies hash, route binding, expiry, revocation, route enabled state, and operator service state on every admission. No positive auth cache in the MVP. Revocation stops requests admitted after the change commits; it does not cancel existing requests.

## 6. Gateway lifecycle

```mermaid
sequenceDiagram
    participant C as API consumer
    participant G as Express gateway
    participant R as Redis
    participant D as PostgreSQL
    participant U as Trusted upstream
    C->>G: /gateway/routeId/path + X-API-Key
    G->>G: Request ID, deadline, size/path validation
    G->>R: Atomic ingress abuse guard
    G->>D: Route, active service, matching live key
    G->>R: Atomic route/key admission
    alt Rejected or dependency unavailable
        G-->>C: Structured 4xx/503 + request ID
    else Admitted
        G->>G: Resolve approved destination and sanitize headers
        G->>U: Forward bounded request
        U-->>G: Response or failure/timeout
        G-->>C: Safe response or 502/504
    end
    G->>G: Finalize one sanitized event
    G->>D: Asynchronous bounded event batch
```

1. Assign a server-generated UUID request ID; never trust an arbitrary incoming ID. Start a monotonic total-duration clock and absolute timeout budget. Configure header/body read deadlines and header size limits at the HTTP server.
2. Apply the Redis ingress guard before expensive DB/password work. Derive client IP only from the socket or explicitly trusted ingress hops; do not set blanket `trust proxy=true`.
3. Resolve the immutable route UUID from `/gateway/:routeId`. Route prefix matching is literal; the suffix maps beneath the selected service's fixed base path. Unknown/archived/disabled routes return 404.
4. Enforce service and route method policies, URL syntax, and body constraints. Reject CONNECT/TRACE/upgrades; handle supported browser preflight separately without forwarding it.
5. Parse a bounded `X-API-Key`, hash it, and validate its route binding and active state. Missing/invalid credentials return generic 401. An Express management session never authorizes this path.
6. Run atomic per-key and route-wide rate decisions. Return 429 with Retry-After seconds and consistent RateLimit-Limit/Remaining/Reset headers. Redis/DB admission failures return 503.
7. Resolve only the catalog destination and connect under its network policy. Remove gateway credentials, cookies, authorization, untrusted forwarded headers, and hop-by-hop headers (including names listed by Connection). Set Host from the approved target. Forward only an allowlist of useful headers, such as Content-Type and Accept.
8. Proxy the original body stream without an earlier JSON parser consuming it. Scope express.json() to management routes. Count request bytes even for chunked bodies; reject compressed bodies and excess bytes. Build outbound paths without permitting an absolute/protocol-relative suffix to replace the origin or escape the base path. Preserve query values for forwarding but never persist them.
9. Enforce the absolute deadline across DNS/connect/upload/response. Add the proxy library's socket timeout as a secondary safeguard, not as a substitute for a total deadline. Abort the upstream on client disconnect; do not retry writes or other requests.
10. Apply the response policy below, count bytes, and finalize exactly once on finish/error/close. Record outcome separately from HTTP status; an abort cannot be represented as a fabricated HTTP response.

Before headers are committed, policy violations can return structured errors. After partial streaming, timeout/size/connection failures require closing the stream; the status already sent cannot be changed to 502/504. Record the actual committed status with the failure outcome, and make this limitation visible in logs/tester tests.

### Response policy and same-origin protection

MVP trusted services provide JSON (`application/json` or approved `+json`) and text/plain, with identity encoding. Reject compressed/unsupported responses and all 3xx redirects before forwarding headers (502 with a policy error). Disable automatic redirect following. Strip Location, Set-Cookie, upstream CORS, and hop-by-hop headers. Set no-store, nosniff, and a restrictive sandbox CSP on gateway responses. Never render upstream HTML/SVG/scripts on the dashboard origin; the tester always renders escaped text. A 204 or HEAD response may have no body/content type. Wider media support requires reconsidering origin isolation.

Use bounded streaming, not full-response buffering. The 2 MiB cap applies to bytes streamed; response limits and errors after headers must close the connection. The tester separately caps its visible read and explains when cancellation interrupted completion.

## 7. Destination security policy

Route creation accepts a trusted service ID, never a URL. Operator configuration maps each service to an exact scheme, hostname, port, base path, health path, method allowlist, and destination mode. Synchronize safe metadata to PostgreSQL, but resolve the actual destination from the server-only catalog. Removing a catalog entry makes its existing routes unavailable. Users cannot edit the catalog via management APIs. Approve the accessible upstream functionality too: the sample service must not expose a URL-fetch relay, administrative endpoint, or other way to turn an allowed destination into an indirect arbitrary proxy.

For external services, allow HTTPS only and validate all resolved A/AAAA addresses against prohibited loopback, private, link-local, multicast, unspecified, reserved, IPv4-mapped IPv6, and metadata ranges. Bind the actual connection to the validated address through the HTTP agent/DNS lookup path, retaining the approved hostname for TLS verification/SNI; validating once and allowing a second unchecked resolution is insufficient. Revalidate on new connections. Never disable certificate verification.

The local/container sample service is an explicit exception: only its exact configured hostname/port and expected loopback address or dedicated container subnet are allowed. Do not turn on a global 'allow private networks' option. The sample container must not share a network with PostgreSQL/Redis if that permits avoiding unnecessary reachability. Backend service connections to DB/Redis are separate from proxy destination rules.

Reject URL userinfo, fragments, scheme changes, encoded separator/traversal ambiguities, backslashes, NULs, and absolute-form targets. Restrict health paths and normal paths to the catalog's approved prefix; test both with the same resolver. Prefer a maintained IP-address parser rather than hand-written string checks. Redirect prohibition and connection-time validation follow [OWASP SSRF guidance](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html). Application checks do not replace tested network egress controls in a hosted environment.

## 8. Rate limiting, events, and analytics

Use a Redis Lua fixed-window algorithm, with Redis server time and atomically stored count/expiry. The full key design and admission semantics are in [DATABASE.md](DATABASE.md). Do not implement separate INCR and EXPIRE calls: crashes/interleaving can leave incorrect counters. Redis documents this race and the Lua remedy in its [INCR rate-limiter example](https://redis.io/docs/latest/commands/incr/).

For every recognized-route request surviving the ingress guard, create a sanitized event on completion or rejection. An unauthenticated attempt has route/owner context but no apiKeyId. Unknown-route and early ingress rejects produce operational counters only. Never write request bodies, query values, raw paths, or arbitrary headers. Use the configured route label/template instead of a potentially sensitive path suffix.

A bounded in-process queue batches events (initial limits: 1,000 pending events, up to 100 per batch, flush every second). Use finite retry/backoff and bounded DB timeouts; drop and count records after exhaustion/overflow. Use unique request IDs for retry deduplication. Track last successful flush, queue depth, and dropped count; surface degraded recording to the dashboard. Flush with a five-second budget during graceful shutdown. A process crash loses pending events and volatile drop counts; no durable completeness guarantee is possible.

Analytics use parameterized PostgreSQL aggregations of RequestEvent with owner/route/time filters. Do not add a second analytics store or precomputed tables yet. Presets use [from, to) UTC ranges: 1 hour with 1-minute buckets, 24 hours with 15-minute buckets, seven days with 1-hour buckets. Count real empty buckets as zero; leave latency undefined without samples. No cached user data shared across owners. Poll visible dashboards every 15 seconds and label the last update.

Health probes run every 30 seconds with a 2-second deadline, concurrency 3, and no overlap per service. Only 2xx is healthy; non-2xx/timeout is unhealthy; no fresh result after 90 seconds is unknown. They never affect gateway rate counters or traffic analytics. Health is informational and does not automatically disable routing. Retention jobs delete events older than seven days in small batches and clean expired sessions.

## 9. API tester

The browser constructs a URL from a selected owned route ID and validated relative path. It sends through the same-origin `/gateway/*` endpoint with `credentials: omit`, `redirect: error`, and an in-memory API key. There is no general-purpose server-side URL fetch endpoint. The server still validates every request; UI checks are convenience only.

Support method, relative path, query editor, JSON/text body, and only approved request headers. Disallow cookie/host/authorization/forwarded headers. Show duration, response status, request ID, safe headers, and escaped bounded text. Cancel with AbortController. Clear key state on logout/navigation; do not save it to browser storage, server logs, analytics, or URL. Any curl example uses a placeholder key by default and explains local shell history risk if the user substitutes it.

## 10. Operations, tests, and failure modes

| Failure | Expected behavior |
| --- | --- |
| PostgreSQL unavailable | Readiness fails; management/admissions return 503 under bounded timeouts; already-streaming proxy request may finish |
| Redis unavailable | Rate-protected endpoints return 503; no bypass or process-local counter fallback |
| Upstream refuses/resets connection | 502 before response headers, otherwise close stream and record failure |
| Absolute deadline expires | 504 before headers, otherwise close stream and record timeout |
| Event writer fails | Request response stands; dashboard marks telemetry degraded; bounded retries/drop count |
| Health loop stops or service changes | Health becomes unknown/stale; no stale 'healthy forever' badge |
| Shutdown | Stop admission/timers, drain bounded in-flight work, abort overdue requests, flush events, disconnect DB/Redis |

Validate env once at startup with Zod: NODE_ENV, PORT, DATABASE_URL, REDIS_URL, APP_ORIGIN, TRUSTED_PROXY_CIDRS, upstream catalog location/settings, registration mode, and an IP-HMAC secret for abuse keys. Log names of invalid variables, never values. Keep server secrets out of NEXT_PUBLIC_* and build arguments. Commit only .env.example placeholders; use deployment secret injection later.

Use Pino allowlisted serializers plus redaction defense. Log request ID, route ID, result code, duration, and safe internal error category. Default request serializers often include URLs/headers; replace them and test captured output. Apply the same omission policy to Next development request logs, ingress access logs, and the sample service; a safe backend logger alone is insufficient. SQL parameter logging remains off. Do not forward original error objects that contain request options or credentials.

CI will run npm ci, format/lint, strict type checking, unit tests, PostgreSQL/Redis integration tests, Prisma validation/generation, clean migrations, and both builds. Run a real proxy listener/upstream for socket/body/deadline cases. Unit tests cover validation/path/IP policy and metric definitions; integration tests cover ownership, key lifetime, concurrent Lua limits, failures, and redaction. Browser-level manual testing remains required; Playwright may be a later addition for the small critical journey if time permits.

Local Compose will use pinned images, persistent PostgreSQL storage, private service networks, healthchecks, and loopback-only published infrastructure ports where needed. Do not assume container startup order guarantees readiness. Hosting is a later explicit decision; serverless-only deployment is a poor fit for this long-running proxy/timer design. No cloud resources, credentials, paid services, or deployments are authorized by this plan.

## Phase 5 current checkpoint (supersedes earlier phase scope)

The current user task is Secure Reverse Proxy Engine, stopping before gateway rate limiting/analytics. Existing UUID route namespace maps the bare gateway endpoint to the stored service path; optional plain suffix is appended then revalidated. Native Node HTTP streams enforce 1 MiB upload/2 MiB response caps, absolute deadlines, cancellation, response/media/redirect policy, and minimal allowlisted headers. X-API-Key only; live DB validation of digest, expiry, revocation, route/owner binding, and route state. No positive cache or sample bypass. Exact literal sample loopback target only; external hostnames/HTTPS catalog expansion requires a later reviewed policy. Startup rejects non-loopback API_HOST. Direct API gateway URLs are shown in Routes; no Next rewrite. No migration/dependency change. Existing manual numeric fixes preserved. Gateway rate settings are saved but not enforced; public exposure forbidden until limits exist. See README Phase 5 for exact private-key PowerShell testing and limitations.
