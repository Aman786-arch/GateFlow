# GateFlow — Implementation roadmap

## Hosted registration flag correction

User reports Render is deployed with `REGISTRATION_ENABLED=true`. Current source accepts that value, but launcher.ts replaced it with literal false in both child-process environments. API server.ts then correctly derived false, createApp passed auth options unchanged to createAuthHttp, and its existing registration guard returned REGISTRATION_DISABLED. Fixed the launcher application code to carry the effective validated policy; server and launcher share the default-on-only-in-development resolver. Login now reads the runtime flag dynamically. The homepage `/register` link was already an uncommitted user change on arrival: preserved and verified, not overwritten. Existing ingress and register page already allow `/register`; updated stale tests accordingly.

Security boundaries are unchanged: production false/absent still disables account creation; Origin/custom-header/JSON checks, password validation/KDF, Redis limits, cookies and account isolation stay active. Added regression coverage across parent env → child env → API options → createApp → auth response, plus invalid password, hostile Origin and rate-limit denials. Production UI smoke checks both flag values using one build and private temporary Next processes. No real accounts were created; no secrets, environment files, Render settings, migrations, commits, pushes or deployments changed.

Verification: `npm.cmd run build`, `npm.cmd run lint`, `npm.cmd run typecheck` and `node scripts/check-registration-ui.mjs` passed. The first lint run identified missing Node global declarations in the new smoke script; fixed and reran successfully. Final `npm.cmd exec -- vitest run apps/api/tests/auth.test.ts apps/api/tests/deployment.test.ts --maxWorkers=1`: **29 passed, 0 failed**, 46.50 seconds. Full suite/live database tests were not rerun for this focused fix. Remaining hosted verification requires deploying this revision separately; this task does not alter the live service.

Manual check after a separately authorized release with the existing true flag: click Get started → `/register`; submit a fresh email and valid 12–128-character password → 201/account-created state; duplicate email → 409; invalid password → validation error. On 429 wait for Retry-After; on persistent REGISTRATION_DISABLED first verify the running revision contains the launcher fix and the API child receives the intended flag. Do not print credentials. Study: child-process environment inheritance, explicit boolean parsing and runtime versus build-time rendering.

## Phase 10 — Secure Render Deployment Preparation (2026-11-17)

Explicit user assignment supersedes earlier phase stop instructions. Starting tree was clean; preserve the committed premium UI. Prior user evidence: 76 tests across two runs including four isolated SQL cases, ten UI acceptance checks, build/lint/typecheck passed. Render account exists. No deployment, commit, OS install, credential edits, cloud provisioning or purchases authorized/performed.

Implementation: compiled production supervisor/start command; public `0.0.0.0:PORT` ingress; unchanged loopback API/Next/sample; raw streaming direct API/gateway routing; conservative untrusted-forwarding policy; pre-auth global and route attempt budgets; ingress/API concurrency and socket limits; one production KDF job at unchanged cost; validated public Render origin and dependency TLS; production registration disabled; protected dashboard dependency status; minimal public liveness and private readiness; explicit child secret allowlists; bounded startup/drain/termination. No new dependencies or database migration. [RENDER.md](RENDER.md) contains exact setup, secret names, migration steps, manual acceptance, resource estimates, demo access and rollback; README/architecture/product/data contracts updated.

Local implementation/verification is complete; do not treat it as hosted acceptance. Local Node remains 22.17.0. TEST_DATABASE_URL is absent, so the four opt-in SQL tests could not be repeated in this session. Their prior successful run is user evidence only. Actual Render HTTPS, Node 22.23.5 clean installation, provider routing/private-port isolation, cold starts/signals, least-privilege roles, backup/restore and 512 MB RSS/load headroom remain operator release gates. The free memory target is plausible for a constrained demo, with little headroom, and unproven on-host.

Final commands actually executed against the completed implementation:

| Command | Outcome |
| --- | --- |
| `npm.cmd test -- --maxWorkers=1` (outside sandbox) | PASS: **85 passed, 0 failed, 4 skipped**, 9 files passed / 1 skipped, 221.01 seconds. Includes nine new deployment tests, two gateway tests and two auth tests. |
| `npm.cmd run lint` | PASS across API/tests/scripts and Next; rerun after final changes. |
| `npm.cmd run typecheck` | PASS across workspaces/tools; final test-harness change additionally checked with `npm.cmd exec -- tsc -p apps/api/tsconfig.test.json` (PASS). |
| `npm.cmd run build` | PASS: contracts, Prisma generation, compiled API/sample and production Next; protected pages remain dynamic. |
| `npm.cmd audit --json` | PASS: zero vulnerabilities; no dependency/lockfile changes. |
| `npm.cmd run db:validate` | PASS: Prisma schema valid. No migration applied. |
| `npm.cmd run test:services` (outside sandbox) | PASS on final retry: read-only PostgreSQL tables/indexes/owner-scoped empty analytics; real Redis auth 5/12 and gateway 5/20, independent keys/expiry/reset. Initial PostgreSQL failure was followed by successful diagnostic and full retry. Existing pg TLS alias warning remains in local configuration; launcher requires explicit `sslmode=verify-full` for hosting. |
| `npm.cmd exec -- tsx .tmp/phase10-db-check.ts` (outside sandbox) | PASS: read-only connection and existing table queries; only sanitized outcomes/error code allowed. No connection string printed. |
| `node .tmp/phase10-web-smoke.mjs` | PASS: private production Next with 128 MiB heap cap; controlled login, signup redirect, absent API/probe rewrites, framing header and landing links. Temporary child stopped. No browser/HTTPS or combined RSS claim. |
| Node imports of compiled deployment ingress/supervisor/config/admission | PASS: native ESM imports without starting public listeners. |
| `git diff --check` and Node local Markdown link validation | PASS; normal Git LF/CRLF notices only. Working changes remain uncommitted. |

New regressions cover raw query/chunked request transport, direct API/UI selection, Origin/custom header/cookie preservation, forwarding-header removal, strict HTTP framing/path/upgrade policy, probe restrictions, ingress/API concurrency and disconnect cancellation, real child exit/sibling cleanup, Render origin/TLS/registration/port validation, pre-auth fail-closed/no-lookup/no-telemetry behavior, route UUID canonicalization/shared budgets, real gateway response/deadline policy through ingress, protected status and production KDF concurrency. `.tmp` diagnostics are ignored local verification artifacts, not deployment dependencies.

- [x] Phase 10 implementation, documentation and available local verification.
- [ ] Rerun four isolated SQL cases with explicit test-only credentials; never substitute development data.
- [ ] Hosted Node clean install, HTTPS/browser/signal/private-port acceptance, least-privilege role/backup checks and measured 512 MB headroom. No public deployment performed.

Initial verification encountered slow KDF execution: existing scrypt tests hit their 15-second runner timeout, and unfinished KDF work contaminated subsequent concurrency checks even with one worker/outside the sandbox. Multi-KDF test harness timeouts are now 60 seconds with the same real cryptographic work/assertions; application HTTP deadlines and KDF parameters are unchanged. Sandbox service checks also failed before connection with Windows `uv_os_get_passwd ENOMEM`; outside-sandbox retries passed Neon and Upstash. An intermediate API build read files during editing; a control-character regex lint finding was fixed. Final checks use one test worker and avoid concurrent builds.

## Phase 8 final review evidence

Current scope: final engineering/security review only, 2026-11-17. This record supersedes the old phase assignments/checklists below. Started the resumed review from **447aa15**, branch main, clean working tree. The user had committed the prior hardening and their corrected Redis transport test; those changes were reviewed and preserved. No automatic commit or public deployment was performed in this continuation.

User-reported checkpoint (not substituted for checks run here): lint/typecheck passed, 70 tests passed / 4 skipped, production build passed before the test-only correction, audit zero vulnerabilities, real Neon/Upstash checks passed, three migrations up to date, live analytics and cross-account isolation manually verified. Earlier user reports verified authentication/session persistence, keys, forwarding and quota/reset behavior.

Reviewed controls: scrypt/session cookies/Origin protections; owner-scoped route/key/analytics queries; key entropy/hash-only storage/expiry/revocation/binding; literal target/path/method restrictions, header/media policy, streaming bounds and cancellation; Lua decisions and queue failure behavior; SQL ownership/checks/uniqueness/locking/snapshot isolation; bounded telemetry and redacted errors; frontend labels/dialogs/stale states/security headers; dependency audit and production configuration. Detailed findings and limits are in README's Phase 8 table.

- [x] Reviewed `447aa15` fixes: Redis queue bounds, probe coalescing, monotonic deadlines, gateway Lua validation, loopback validation, frame/referrer headers, filtered-row correctness, isolated DB guard and minimatch patch.
- [x] Preserved the user's RESP HELLO handling, queue-fill sequence, fail-closed guard assertions and destroy-before-await cleanup. Extracted that controlled transport for reuse; it does not claim to implement Redis Lua.
- [x] Fixed confirmed recovery gap: a live but silent Redis socket retained pending reply slots indefinitely. Added native heartbeat/socket timeout; real-client local transport test proves reconnection, no admission replay, subsequent auth/gateway success and healthy idle connection reuse with actual production timings.
- [x] Tightened auth guard result validation: malformed counts or missing/out-of-range expiry now return sanitized 503. Added regression coverage; auth allowances/Lua semantics unchanged.
- [x] Reviewed four opt-in PostgreSQL tests and documented exact safe Neon database selection, masked PowerShell setup, expected outcomes and test-schema-only cleanup. No test database provisioned and no fixtures inserted into development Neon.
- [x] Documented HTTPS/cookies/origin, trusted proxy/SSRF, least privilege/secrets/TLS, current runtime security patch requirement, ingress/resource/retention and backup/restore prerequisites. Loopback restrictions remain unchanged.

Commands actually executed in this continuation:

| Check | Actual outcome |
| --- | --- |
| `npm.cmd run lint` | PASS, API/tests/scripts and web; no disabled rules |
| `npm.cmd run typecheck` | PASS, all workspaces and tooling |
| `npm.cmd test` | PASS: **72 passed, 0 failed, 4 skipped**, 8 files passed / 1 skipped, 85.00 seconds |
| `npm.cmd exec -- vitest run apps/api/tests/redis-bounds.test.ts` | PASS: 2 controlled transport tests, 81.32 seconds; real production timing, independent of live Redis |
| `npm.cmd run build` | PASS: contracts, Prisma generation, compiled API/sample, production Next; protected pages remain dynamic |
| `npm.cmd audit --json` | PASS outside sandbox: 0 vulnerabilities. Initial sandbox request could not reach audit endpoint; retry completed successfully |
| `npm.cmd run test:services` | PASS outside sandbox: read-only Neon tables/indexes/empty-owner analytics SQL; real auth Lua 5/12 admitted; gateway Lua 5/20, independent keys, TTL and reset; exact expiring test keys only |
| `npx.cmd prisma migrate status` from apps/api | PASS outside sandbox, read-only: all 3 migrations found, database up to date. Connection output was withheld; no migration applied |
| `node .tmp/phase8-web-smoke.mjs` | PASS: temporary production Next on an ephemeral loopback port; login framing/CSP/referrer/nosniff headers and email/password labels; /overview, /routes, /api-keys redirect unauthenticated requests to /login (307). Temporary server stopped. No authenticated/browser/HTTPS acceptance claimed |
| Node imports of compiled Redis/auth/gateway/analytics modules | PASS: runtime ESM imports, no listener startup |
| `git diff --check` and local Markdown link review | PASS; normal LF/CRLF Git notices only |

The four skipped SQL cases are still **unrun**, because TEST_DATABASE_URL is not configured. They are store ownership/uniqueness, composite constraints, archive/issuance race, and populated analytics/ownership/time fixtures. Instructions in README require a new empty named test database and direct connection; service checks do not replace them. No schema/migration/credential/dependency changes, live user mutations, Docker/WSL, paid resources or public deployment were performed. Existing pg TLS-mode future-semantics warning remains; credentials and certificate verification were not changed.

Changed tracked files in this continuation: `apps/api/src/lib/redis.ts`, `apps/api/src/modules/auth/guard.ts`, `apps/api/tests/redis-bounds.test.ts`, `apps/api/tests/gateway-limiter.test.ts`, README.md, TASKS.md and ARCHITECTURE.md. The ignored `.tmp/phase8-web-smoke.mjs` is a local verification helper, not deployment infrastructure. No commit created.

Outstanding release gates: all four real SQL tests on an isolated database; patched Node runtime and clean install validation; browser responsive/keyboard/screen-reader/contrast checks; actual HTTPS/ingress tests; pre-auth/global traffic budgets, least-privilege deployment roles, backup/restore and a measured bounded load exercise. Historical expanded roadmap items are not silently marked complete. The local engineering review does not certify production readiness. Stop after Phase 8.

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

Revised 2026-11-16. Current assignment: **Phase 4 — API Key and Route Management**, using the user's current phase naming. The older Phase 3 routes/keys reference below maps to this task; its Phase 4 proxy engine remains deferred. The user's 8–12 focused-hour overall MVP target supersedes expanded estimates; it is not a completion guarantee. Stop after management; no automatic commit, proxy, analytics, deployment, Docker/WSL, or .env changes.

## Phase 4 implementation record (authoritative)

Started at c1f3e43 on main with a clean working tree. The user confirmed Phase 3 registration/login, session persistence, protected dashboard access, invalid credentials, and logout manually. Preserve auth behavior, Neon PostgreSQL, Upstash Redis, and the existing private .env. No new dependencies are required.

- [x] Shared strict runtime schemas and safe route/key/catalog DTOs.
- [x] Server-only sample catalog; only operator-configured service IDs, supported methods, and approved paths accepted. No arbitrary URL endpoint or outgoing proxy request.
- [x] Additive ApiRoute/ApiKey migration with checks, owner FK, composite key/route ownership FK, safe indexes, and partial unique (owner,path) for non-archived routes.
- [x] Authenticated owner-scoped list/detail/create/edit/enable/disable/archive APIs and bounded cursor lists. Unknown/foreign resource IDs return 404.
- [x] Route-bound random 32-byte API keys, SHA-256 digest-only storage, safe identifying prefix, 1–90-day expiry, create-only plaintext, safe lists, idempotent revocation.
- [x] Route archive and key revocation in one transaction; issuance locks the same owned route row. Hard deletion and count quotas remain deferred.
- [x] Shared sidebar with Routes/API Keys, mobile disclosure navigation, connected forms/tables, filtering/pagination, loading/empty/error/success states, native modal confirmations and one-time clipboard reveal.
- [x] Secret cleanup on close/navigation/tab hiding/logout; no browser storage or raw key URLs/logging.
- [x] Isolated two-user HTTP tests for all ownership operations, key hash-only persistence/reveal/revocation, route validation/conflicts, archive behavior, bounded lists, protection/error/redaction cases.
- [x] Optional isolated PostgreSQL integration suite guards TEST_DATABASE_URL names, creates its own random schema, checks actual migrations/constraints/ownership and archive/issuance locking, then cleans only its schema. No test URL is configured, so its three tests are explicitly skipped.
- [x] README migration/cloud setup, internals, exact manual tests, troubleshooting/study guidance; updated product/architecture/database/design decisions.
- [ ] Browser interaction/keyboard/focus/clipboard/contrast/reduced-motion checks at 360/768/1440px and 200% zoom; not inferred from source/build checks.
- [ ] Live route/key CRUD manual journey after migration. No test users/routes/keys are inserted into Neon by automated checks.

Phase 4 execution evidence:

| Executed command/check | Actual result |
| --- | --- |
| npm.cmd run lint | PASS, API/tests/scripts and web; no disabled rules |
| npm.cmd run typecheck | PASS, all workspaces/tooling, including final repeat |
| npm.cmd test | PASS: 43 tests; 3 PostgreSQL tests explicitly skipped (TEST_DATABASE_URL absent) |
| npm.cmd run build | PASS: contracts, Prisma generation, compiled API/sample, Next production; /routes and /api-keys dynamic |
| npm.cmd run db:validate | PASS |
| npx.cmd prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script (apps/api) | PASS offline schema SQL generation; reviewed table/index/FK parity, with additional hand-written checks/partial index |
| npm.cmd run db:migrate:deploy (outside sandbox) | PASS: applied only 20261116000200_routes_and_keys on existing development Neon; auth data unchanged |
| npm.cmd run test:services (outside sandbox) | PASS: read-only User/ApiRoute/ApiKey and required indexes; isolated real Redis Lua exactly 5/12 admissions plus expiry |
| Node dynamic imports of compiled app and management store | PASS: runtime ESM imports resolve |
| Temporary production Next server + Node fetch smoke assertions | PASS: /overview, /routes, /api-keys return 307 to /login without a cookie; temporary server stopped |
| git diff --check / local Markdown links | PASS after removing an extra README EOF blank line |

Initial lint caught an unused parser parameter, render-time clock use, and synchronous state updates through a collection effect. Fixed the code (Promise completion callbacks and observed-refresh timestamps) without disabling rules. Existing pg TLS-mode future-semantics warning remains; .env and certificate verification are unchanged. The migration applied successfully, but real constraint-rejection/transaction-race integration tests remain skipped. No gateway request can yet authenticate a key or enforce the stored limits; those are next-phase requirements.

Decision: configured path is a service path inside the existing UUID gateway namespace, not an account-global public alias. Active paths must be unique per owner even across method/service changes; disabled routes reserve paths, archive releases them. Nested paths are unambiguous because route IDs distinguish planned endpoints. No wildcard/query/encoded paths. Initial catalog contains only the controlled GET/HEAD sample service. Changing catalog code is an operator action; connection-time destination validation remains mandatory before a proxy exists. Native dialog/disclosure controls avoid a new dependency; desktop/mobile interaction still requires manual review. Lists are 50/page; complex quotas and catalog database synchronization remain deferred under the reduced scope.

## Phase 3 implementation record (authoritative)

Starting checkpoint verified: main at 034be60, clean working tree. User confirmed Neon/Upstash and applied auth foundation migration; Node 22.17.0 retained. Docker is unavailable due to disabled virtualization/password-protected BIOS; no Docker/WSL/OS changes are required. Existing .env is untouched; no migration/schema change or cloud account/session creation was performed by checks.

- [x] Registration with canonical email, duplicate handling, strict input bounds, and configurable local signup (production default disabled).
- [x] Versioned async scrypt, random salts, constant-time comparison, dummy unknown-account work, and maximum two concurrent derivations.
- [x] Login/current-user/logout with random hashed 24-hour server sessions, safe development/production cookies, previous-browser-session revocation, expiry and logout invalidation.
- [x] Exact Origin/custom-header/JSON protection on unsafe management requests; no permissive CORS; no-store protected data.
- [x] Atomic Redis credential-IP/account and management-IP guards; 429 Retry-After; bounded fail-closed dependency behavior; socket IP only.
- [x] Independent API authentication middleware and session-derived owner identity; two-user current-user/logout isolation. Full resource OWN-01 coverage awaits route/key features.
- [x] Functional login/register forms, protected responsive shell, logout, registration success, loading/validation/error states, session rechecks, and unchanged real status functionality.
- [x] Isolated auth tests without touching development account data; real Upstash Lua concurrency/expiry check under unique test keys.
- [x] README cloud setup, internals, troubleshooting, limitations, and exact manual steps; architecture/product/data/design checkpoint notes updated.
- [x] User manually verified cloud-backed auth journey (registration/login, persistence, protected access, invalid credentials, logout) before requesting Phase 4. Responsive/keyboard/contrast/device checks remain unverified.

Final verification (2026-11-16):

| Executed command/check | Actual result |
| --- | --- |
| npm.cmd run lint | PASS, API and web; no rules disabled |
| npm.cmd run typecheck | PASS, all workspaces and tooling with strict TS |
| npm.cmd test | PASS, 30 tests (13 foundation + 17 auth) |
| npm.cmd run build | PASS, contracts, Prisma generation, compiled API/sample, production Next build; /overview dynamic; affected API build repeated after final route-normalization correction |
| npm.cmd run test:services (outside sandbox) | PASS, Neon read-only migrated User query; real Upstash auth Lua admitted exactly 5/12 concurrently with expiry; only test key deleted |
| Compiled API: node apps/api/dist/server.js plus Node fetch assertions | PASS startup/ESM imports; /healthz/live 200; /auth/me fails closed 503 while sandbox blocks Redis; missing Origin/header mutation 403 |
| Production Next CLI plus Node fetch assertions | PASS /login and /register 200 with email/password forms; unauthenticated /overview redirects 307 to /login |
| git diff --check and local Markdown document link check | PASS (Git emits normal LF/CRLF notices) |

Earlier failures: real-KDF tests exceeded five seconds under host load (initially 28/30, later 29/30). The real-KDF auth suite now has a 15-second per-test budget; hashing parameters and assertions are unchanged. A typecheck found test-helper typing issues, corrected without relaxing TS/lint. `test:services` initially failed before network access at tsx OS user lookup (uv_os_get_passwd ENOMEM); outside-sandbox execution passed. pg emitted its existing SSL-mode future-semantics warning; .env was preserved and TLS verification was not weakened. The KDF boundary benchmark measured 5167ms for two concurrent hashes plus three sequential verifications during the initial overlapping run; this is an observation on this host, not a throughput claim. HTTP smoke checks verify rendered HTML/redirects, not browser interaction, focus, contrast, or hydration.

Completion scope: implementation and automated checks can be verified separately from the outstanding manual acceptance checks. No claim of complete UI acceptance or production readiness. The next authorized task ends here; owned route/key management requires a new user request.

## Current reduced roadmap (authoritative)

| Phase | Target slice | Completion evidence |
| --- | --- | --- |
| Foundation — verified checkpoint | Workspaces, Next/Express, shared contracts, Prisma/Redis configuration, optional Compose, sample upstream, safe errors/logs, readiness, shell, tests, README | 034be60 user-verified checkpoint; Neon/Upstash replace Docker on this machine |
| Phase 3 Authentication — user verified | Login/register/logout, hashed passwords/sessions, protected shell, session ownership | 30 automated tests plus user-confirmed auth journey |
| Phase 4 management — current | Owned routes/hashed revocable keys, predefined destinations, forms/tables | Current record above; isolated ownership/validation tests and explicit migration evidence |
| Gateway vertical slice — next | Proxy, admission, destination resolution, time/byte bounds, atomic Redis limits | Real request, revoked/wrong-route key, SSRF restrictions, concurrent real-Redis limit tests |
| Basic observability and tester | Simple sanitized event inserts, actual counts/mean/error rate, request tester | Send requests and observe persisted records/metrics; no seed traffic |
| Finish | Responsive UI, meaningful regression checks, clean local setup and demo instructions | Manual complete journey and honest verification notes |

Deferred: proxy/analytics in this assignment; event batching/advanced retry queues, retention timers, complex quotas, extensive health monitoring, advanced analytics/p95, CI/hosting/production infrastructure. Security boundaries remain mandatory. Stop after Phase 4 management; subsequent slices need a new user task. Current phase records supersede historical scope below.

Foundation verification results and exact commands are maintained in README.md. The expanded reference below is retained for future development, not the initial implementation schedule or release checklist. Its old approval/Node 24/health/telemetry/80–130 hour requirements are superseded by this section and the revised user brief.

## 1. Sequence and priorities

P0 = required for the functional/safe MVP. P1 = required to finish the usable portfolio demonstration after the gateway works. P2 = optional future enhancement. P1 is not a substitute for unfinished P0 security behavior.

```mermaid
flowchart TD
    P0[0: Review plan and approve implementation] --> P1[1: Environment and compatibility proof]
    P1 --> P2[2: Persistence and authentication]
    P2 --> P3[3: Routes and API keys]
    P3 --> P4[4: Protected proxy and atomic limits]
    P4 --> P5[5: Request records and analytics API]
    P4 --> P6[6: Upstream health and lifecycle]
    P5 --> P7[7: Connected dashboard and tester]
    P6 --> P7
    P7 --> P8[8: Verification and local portfolio delivery]
    P8 --> P9[9: Optional hosting with explicit authorization]
```

Build UI shell/login/forms alongside the feature they expose, but postpone chart polish until actual events exist. First useful milestone: one authenticated user creates a route/key and forwards a real request with a tested rate limit. This is an intermediate milestone, not the completed MVP.

Estimated implementation effort is roughly 80–130 focused hours (the phase ranges sum to 80–126) plus environment setup, debugging, and learning contingency. A beginner may need substantially more. No deadline has been supplied, so these are planning ranges, not a delivery promise. If time contracts, defer hosting, cosmetic polish, advanced charts, and all P2 work; do not drop ownership, key hashing, destination restrictions, atomic limits, or honest analytics.

## 2. Phase 0 — Inspection and planning

Priority: P0. Dependencies: user brief. Status: documentation delivered; approval pending.

- [x] Inspect workspace, ancestor instructions, Git state, and available tool versions without installation.
- [x] Review official compatibility documentation/source metadata and identify version-selection caveats.
- [x] Write PRD.md, ARCHITECTURE.md, DATABASE.md, DESIGN.md, AGENTS.md, and TASKS.md.
- [x] Check the six-file scope, local Markdown links, balanced fences, and cross-document requirements; Mermaid rendering and application checks remain unrun.
- [ ] User approves implementation scope or supplies corrections.

Completion: the six documents are reviewable and mutually consistent. Approval is the final step because the user explicitly requested it for this initial assignment. Later normal tasks do not require repeated approval of routine work already authorized.

Observed blockers to future setup: Docker/Compose not on PATH; container support not verified; Node patch baseline needs selection; npm.ps1 is blocked but npm.cmd works. No Git repository exists. The IDE attachment was unavailable; the conversation contains the complete brief used for planning.

Study: gateway vs reverse proxy, control/data plane responsibilities, HTTP lifecycle, relational data modeling, and threat boundaries.

## 3. Phase 1 — Reproducible foundation and compatibility proof

Priority: P0. Depends on: Phase 0 approval. Estimated effort: 6–10 hours, excluding machine setup problems.

- [ ] Verify a supported Docker/Compose/WSL or alternate Linux container environment; explain any required system installation before making it. Do not silently change OS security settings.
- [ ] Select patched Node 24.x and npm; verify stable package engines, peers, advisories, and published availability. Update ARCHITECTURE.md with exact versions and evidence.
- [ ] Initialize Git when authorized by the implementation task; create .gitignore, npm workspace manifests/lockfile, strict TS configs, formatting/lint scripts, and .env.example placeholders.
- [ ] Scaffold Next App Router/Tailwind/shadcn and the Express app factory/server lifecycle. Keep the UI shell small.
- [ ] Establish ESM runtime output and shared DTO contract builds; configure Prisma 7's generator, config, and pg adapter.
- [ ] Add local PostgreSQL/Redis Compose services with healthchecks, persistence, isolated networks, and loopback-only infrastructure port bindings.
- [ ] Add the controlled sample upstream fixture with JSON/text echo/status/delay/health cases and no credential echoing.
- [ ] Add Zod environment validation, safe Pino serializers, request IDs, and centralized errors.
- [ ] Add a minimal CI workflow for install/lint/typecheck/tests/build; extend it as phases add behavior.
- [ ] Prove Next build, compiled Express startup, Prisma generate/DB connection, Redis script execution, proxy round trip, and Vitest/Supertest compatibility using isolated checks.

Completion: a clean installation has no unexplained peer/engine errors, services start predictably, readiness reflects PostgreSQL/Redis availability, and both apps build. A temporary proxy test fixture must not expose an unprotected application route. Commit no secrets or raw credentials.

Manual verification: follow the new setup README from a fresh shell; use npm.cmd on Windows if needed; start local services; call /healthz/live and /healthz/ready; stop a dependency and observe readiness failure. Document actual commands once scripts exist.

Likely errors: Docker daemon unavailable, unsupported Windows prerequisites, ports occupied, OneDrive file locks, .ps1 policy error, ESM import extension errors, missing generated Prisma client, or pg adapter mismatch. Diagnose the relevant command/output; do not disable type checks or use forced dependency installation.

Study: npm workspaces/lockfiles, ESM, strict TS, environment configuration, Docker networks/volumes, database connection pools, app factory vs server entrypoint.

## 4. Phase 2 — Database migrations and authentication

Priority: P0. Depends on: Phase 1. Estimated effort: 8–12 hours.

- [x] Reuse checkpoint User/Session schema, canonical email constraint, indexes, and applied reviewed migration.
- [x] Implement local registration mode and disabled-by-default hosted signup.
- [x] Implement bounded asynchronous password hashing/verification and generic login failure behavior.
- [x] Implement opaque hashed sessions, expiry, current-user lookup, logout, and safe cookies.
- [x] Implement strict Origin/custom-header/JSON protection; retain same-origin requests without permissive CORS.
- [x] Add atomic Redis login IP/account guards and management guard; use direct socket IP with trust proxy disabled.
- [x] Build login/register/protected shell and session-expiry behavior without client-stored bearer tokens; browser acceptance remains pending above.
- [x] Add isolated HTTP auth lifecycle tests with store doubles and sentinel-secret logging tests; real Redis Lua tested separately, live PostgreSQL auth lifecycle not run.

Completion: AUTH-01 through AUTH-03 pass; invalid, expired, or revoked sessions fail; login/logout work through the actual browser origin; request logs contain no passwords/cookies/tokens. Protected API handlers enforce auth independently of frontend redirects.

Manual verification: register locally; try duplicate/invalid registration; log in; reload; try an unauthenticated API call; log out and reuse the old cookie in a test client; submit a disallowed-Origin mutation; confirm hosted-mode signup is unavailable.

Likely errors: Secure cookie sent over local HTTP, cookie/path/origin mismatch, database unavailable, password KDF memory pressure, missing custom header, or rate limits during repeated testing.

Study: password hashing vs random-token hashing, cookies/sessions, CSRF vs CORS, runtime validation, unique constraints, authentication vs authorization.

## 5. Phase 3 — Trusted catalog, route management, and keys

Priority: P0. Depends on: Phase 2. Estimated effort: 8–12 hours.

- [x] Implement server-only trusted sample catalog and safe projections; database catalog synchronization deferred by reduced scope.
- [x] Implement ApiRoute/ApiKey schema, checks/composite ownership FKs/indexes, and additive migration; applied to development Neon.
- [x] Implement route create/list/detail/edit/enable/archive; preserve immutable IDs and history.
- [x] Implement route-bound random keys, SHA-256 storage, one-time reveal, expiry, list, and idempotent revocation; gateway hash lookup/admission deferred.
- [x] Serialize archive/issuance with scoped row locks in bounded transactions; complex count quotas deferred. Real locking integration tests await isolated TEST_DATABASE_URL.
- [x] Build connected route/key forms, tables, reveal, copy and confirmation flows; browser acceptance remains pending.
- [x] Isolated HTTP two-user tests cover every implemented resource endpoint, including foreign key issuance/revocation; SQL constraint/race tests present but skipped without test DB.

Completion: ROUTE-01/02, KEY-01/02, and the relevant OWN-01 cases pass. Raw keys cannot be recovered from list/database/logs. Service selection never accepts arbitrary URLs. Archiving revokes keys in the same transaction.

Manual verification: create two accounts and routes; issue a key; dismiss/reopen the reveal and verify it cannot be recovered; expire/revoke a key; attempt cross-account IDs; archive a route; reload to verify persistence.

Likely errors: service not synchronized/enabled, stale form method selection after changing service, quota reached, expired key, or composite FK violations indicating an ownership bug.

Study: bearer capabilities, cryptographic randomness, resource ownership, transactions/row locks, foreign keys, soft deletion, one-time secret UX.

## 6. Phase 4 — Functional protected proxy and rate limits

Priority: P0; highest technical-risk phase. Depends on: Phase 3. Estimated effort: 14–20 hours.

- [ ] Implement literal route-ID resolution and bounded safe suffix/query forwarding.
- [ ] Implement catalog destination checks, connection-time IP validation, DNS rebinding defenses, narrow sample-service exceptions, and redirect rejection.
- [ ] Enforce route/key validity on each request and allowed methods/payload policy.
- [ ] Implement atomic Redis per-key plus route-wide admission using server time, TTL, finite command timeouts, and EVALSHA/NOSCRIPT recovery.
- [ ] Add pre-auth ingress guard and response rate headers/Retry-After.
- [ ] Implement streaming proxy, request/response byte caps, credential/hop-by-hop stripping, safe content response policy, and no-store headers.
- [ ] Enforce absolute deadline, upstream cancellation, correct handling before/after headers, and bounded body/header read deadlines.
- [ ] Implement structured errors with request IDs and clean listener/agent shutdown.
- [ ] Test actual sockets/upstream connections, chunked bodies, reset/disconnect, 3xx, forbidden content, traversal, private/metadata IPs, IPv6 forms, and credential leakage.
- [ ] Test concurrent admission against real Redis, key revocation, route disable, and DB/Redis outages.

Completion: PROXY-01 through PROXY-03 and LIMIT-01/02 pass. A real request flows end to end. Blocked targets are proven not to receive a connection. Disabled/revoked state affects new admissions. One fixed window never admits more than its limit under concurrency.

Manual verification: call the sample route with valid/missing/revoked/wrong-route keys; exceed a small limit; wait for reset; try a forbidden method/path; use controlled delay/status endpoints; stop upstream/Redis/PostgreSQL separately; cancel a request and verify upstream cancellation.

Likely errors: Express 5 wildcard syntax copied from old examples, proxy hook API mismatch, consumed body stream, path prefix duplicated/stripped twice, DNS validation not bound to actual connection, duplicate response writes, or misleading timeout status after headers.

Study: Node streams/backpressure, HTTP headers and methods, sockets/DNS/TLS, SSRF, middleware order, Lua atomicity, fixed-window burst behavior, request cancellation.

## 7. Phase 5 — Request records and analytics APIs

Priority: P0. Depends on: Phase 4. Estimated effort: 8–12 hours.

- [ ] Implement RequestEvent schema/indexes and migration; finalize one event per recognized-route request using real committed status/outcome.
- [ ] Add bounded event batching, finite retries, ID deduplication, recording-health metadata, and graceful flush.
- [ ] Implement owner-scoped cursor log query with route/time/status/outcome filters.
- [ ] Implement parameterized count/status/mean/p95/time-bucket SQL using DATABASE.md's populations and null semantics.
- [ ] Add retention/session cleanup in bounded non-overlapping jobs.
- [ ] Test known synthetic fixtures only in an isolated test DB; separately verify actual proxy requests appear in events/aggregates.
- [ ] Test partial responses, lost insert acknowledgments, overflow, DB write failure, cleanup boundary, and logging redaction.

Completion: LOG-01/02 and ANALYTICS-01/02 pass. No synthetic application analytics. Queue memory is bounded, duplicate finalizers/retries cannot duplicate events, and degraded recording is visible. Filters cannot expose another user's data.

Manual verification: send a known mix of successes/4xx/5xx/429/timeouts; wait for event flush; compare recorded responses and metrics; inspect empty windows; interrupt recording and confirm it shows an error/degraded state rather than false zero traffic.

Likely errors: double counting finish/close, percentile calculated on the wrong population, UTC bucket boundary drift, pagination duplicates, unbounded retries, or raw SQL interpolation.

Study: event vs operational logs, eventual consistency, bounded queues, SQL aggregates/percentiles, indexes/query plans, UTC ranges, idempotency and data retention.

## 8. Phase 6 — Health checks and process lifecycle

Priority: P1. Depends on: Phase 4; may follow Phase 5 sequentially. Estimated effort: 4–6 hours.

- [ ] Implement latest health schema, catalog-version invalidation, and owner-scoped health API.
- [ ] Probe configured health paths with the same destination resolver, no redirects, 2-second timeout, and concurrency 3.
- [ ] Schedule every 30 seconds without overlaps; derive unknown/stale after 90 seconds.
- [ ] Keep probes outside gateway analytics and quotas; do not disable routes automatically.
- [ ] Complete startup/readiness/shutdown ordering and cleanup of all timers/connections.
- [ ] Test healthy/unhealthy/timeout/stale/missing/version-changed results and permission scoping.

Completion: HEALTH-01 passes; no duplicate probe scheduler, no hanging test process, no permanently healthy stale badge.

Manual verification: observe a successful probe; stop/change sample service; wait for unhealthy/stale states; restore it; terminate backend during a request and verify bounded drain behavior.

Likely errors: overlapping setInterval work, leaked timers, stale result after catalog change, or treating a successful health path as proof every endpoint works.

Study: liveness vs readiness vs upstream health, bounded scheduling, clock/freshness semantics, graceful shutdown.

## 9. Phase 7 — Complete dashboard, analytics, and tester

Priority: P1. Depends on: Phases 5 and 6; uses shell/forms from earlier phases. Estimated effort: 14–22 hours.

- [ ] Apply DESIGN.md tokens/layout/components consistently across existing pages.
- [ ] Connect Overview, Request logs, Analytics, and Upstream health to actual APIs.
- [ ] Add responsive Recharts views, metric definitions, sample counts, timezone, last refresh, and accessible summaries.
- [ ] Implement empty/error/stale/degraded states and pause polling when hidden.
- [ ] Implement tester route/method/path/query/body controls with in-memory keys and direct normal gateway requests.
- [ ] Render escaped bounded responses, request ID/status/duration, truncation, and Cancel; omit cookies and block redirects.
- [ ] Make all navigation/actions real; clear secrets on navigation/logout; use non-sensitive shareable filters only.
- [ ] Verify keyboard/focus, contrast, reduced motion, 200% zoom, responsive sizes, and browser console/hydration behavior.

Completion: UI-01 and TESTER-01 pass along with the full first-request journey. Charts change after real traffic; rejected/limited requests show truthful results. The tester cannot bypass authentication or destination rules.

Manual verification: complete all PRD journeys at desktop/mobile sizes; switch accounts and filters; stop the backend; send a large/slow response; revoke the current tester key; verify no credential is retained in browser storage or URL.

Likely errors: React/React-is mismatch, chart rendered in a server component, missing responsive height, stale fetch racing a changed route/user, hydration mismatch, or browser rewriting/ingress changing proxy behavior.

Study: App Router server/client boundaries, React state/effects, fetch cancellation, accessible forms/dialogs, data visualization, safe rendering and browser origin rules.

## 10. Phase 8 — Verification and local portfolio delivery

Priority: P0 release gate. Depends on: Phase 7. Estimated effort: 8–12 hours.

- [ ] Complete CI with real PostgreSQL/Redis services, isolated namespaces, migrations, unit/integration tests, lint/type checks, and web/API builds.
- [ ] Run a fresh database migration and full clean-checkout setup exercise; test production-mode builds locally.
- [ ] Run the acceptance matrix, including two-user access, revoked keys, SSRF/redirect/media restrictions, concurrent limits, redaction, and dependency failures.
- [ ] Review dependency audit output and fix relevant issues or document remaining blockers; do not treat audit output alone as a security assessment.
- [ ] Run a modest bounded load exercise and record environment, concurrency, error counts, and latency without extrapolated scalability claims.
- [ ] Write README/setup/troubleshooting and demonstration instructions; show only placeholders/redacted secrets.
- [ ] Capture screenshots from actual application state; mark fictional sample payloads clearly.
- [ ] Update all planning documents and TASKS status to reflect implemented behavior and known limitations.

Completion: DELIVERY-01 and all MVP acceptance criteria pass, relevant tests/builds are green, and a reviewer can reproduce the project locally. Clearly record any skipped check; incomplete security-critical criteria block release rather than being hidden in a polished demonstration.

Manual verification: fresh clone/install from documented prerequisites, start/migrate, provision two local accounts, run the first-request/failure/revocation journeys, restart services, and confirm persisted configuration and honest data states.

Study: reproducible builds, CI service containers, integration-test isolation, dependency risk review, performance measurement, technical documentation.

## 11. Phase 9 — Optional hosted demonstration

Priority: P2; not required for local MVP. Depends on: Phase 8 and explicit user authorization. No provider selected or resources provisioned.

- [ ] Compare current free/low-cost long-running hosting options against runtime, memory, sleep, persistent storage, TCP Redis, database connections, egress, and backup needs.
- [ ] Present a concrete provider/deployment/cost proposal for approval before paid purchases or provisioning.
- [ ] Verify supported OS/container setup, HTTPS ingress, exact trusted-proxy hops, private DB/Redis access, and destination egress restrictions.
- [ ] Disable open signup, create controlled demo access without public reusable admin credentials, and configure operator traffic/resource limits.
- [ ] Configure deployment secret injection, reviewed migrations, persistent storage, and tested backup/restore.
- [ ] Test the same gateway journeys through the real ingress; verify streaming/timeouts/status/headers remain correct.
- [ ] Document cold starts/maintenance limits, telemetry gaps, cost ceilings, rollback, and teardown.

Completion: only a user-approved deployment that has passed exposure-specific checks. No claim of production readiness, DDoS protection, high availability, or SLA. A hosted instance may remain deferred without blocking the local portfolio milestone.

## 12. Future backlog and scope cuts

All P2: team/RBAC support; OAuth/MFA/recovery; multiple routes per key/scopes; configurable upstream credentials; general content/media support on a separate origin; token-bucket/sliding-window quotas; caching/retries/circuit breakers; OpenAPI import; durable telemetry pipeline; alerts; historical health; saved tester presets; custom domains; light theme; load balancing; multi-replica operation.

Each future item needs a concrete user need and updated contracts/tests. Do not add tables/frameworks/placeholders for it now. If schedule pressure rises, reduce polish and defer hosting/future work first; present any reduction of the agreed MVP as a proposed scope change rather than silently marking it complete.

## 13. Commands and evidence policy

Only read-only environment inspection, official web-document/source review, documentation file creation, and documentation validation were performed for Phase 0. Actual inspection commands and their outcomes are recorded in ARCHITECTURE.md. npm installs, npx scaffolding, Docker starts, migrations, application tests/builds, Git initialization/commits, and deployments were not run.

Future scripts should expose understandable operations such as dev, build, lint, typecheck, test, test:integration, db:generate, db:migrate:dev, db:migrate:deploy, and infra:up/down. These names are proposed, not executable instructions for the current empty application. Document exact working commands when those scripts are implemented.

For each feature handoff follow AGENTS.md's mentorship checklist: behavior, rationale/internals, changed files, commands/results, likely errors, manual test steps, and study concepts. Keep completion evidence tied to PRD IDs so a 'done' checkbox can be reviewed.

## Phase 5 current checkpoint (supersedes earlier phase scope)

The current user task is Secure Reverse Proxy Engine, stopping before gateway rate limiting/analytics. Existing UUID route namespace maps the bare gateway endpoint to the stored service path; optional plain suffix is appended then revalidated. Native Node HTTP streams enforce 1 MiB upload/2 MiB response caps, absolute deadlines, cancellation, response/media/redirect policy, and minimal allowlisted headers. X-API-Key only; live DB validation of digest, expiry, revocation, route/owner binding, and route state. No positive cache or sample bypass. Exact literal sample loopback target only; external hostnames/HTTPS catalog expansion requires a later reviewed policy. Startup rejects non-loopback API_HOST. Direct API gateway URLs are shown in Routes; no Next rewrite. No migration/dependency change. Existing manual numeric fixes preserved. Gateway rate settings are saved but not enforced; public exposure forbidden until limits exist. See README Phase 5 for exact private-key PowerShell testing and limitations.

### Phase 5 verification record

- Implemented: live DB admission; route/key association, expiry/revocation and state/method checks; exact catalog-only sample forwarding; byte-counted streams, deadlines, cancellation; header/media/redirect policy; copyable placeholder example and actual direct gateway URL.
- `npm.cmd run lint`: PASS, no rules disabled.
- `npm.cmd run typecheck`: PASS across workspaces/tooling.
- `npm.cmd test`: PASS, 53 passed and 3 skipped. Ten new gateway tests use actual controlled loopback sockets with isolated store doubles. The existing PostgreSQL tests skip without TEST_DATABASE_URL; this does not establish live SQL concurrency coverage.
- `npm.cmd run build`: PASS, including compiled API and Next production build. Compiled gateway/store ESM imports also passed via Node.
- `npm.cmd run test:services`: first attempt failed Neon/read-only checks while Upstash passed; retry passed both Neon tables/indexes and real Upstash Lua (5/12 admitted). Existing pg TLS-mode future-semantics warning remains; credentials/certificate verification unchanged.
- Initial chunked-body tests used conflicting Supertest framing and failed; replaced them with real Node chunked HTTP requests. Targeted gateway suite then passed 10/10, followed by the full 53-pass run. Lint's control-regex issue was fixed with character-code validation without disabling rules.
- No database migration, cloud test accounts/keys/routes, dependency install, Docker/WSL, public exposure, analytics, gateway limits, or commit. Existing manual numeric input fixes preserved.
- Manual/unrun: live Catalog request using the privately stored key; browser copy/focus/responsive checks; optional isolated PostgreSQL integration suite. Local forwarding supports only the existing sample target; external HTTPS/DNS policy and gateway rate limiting must precede broader exposure.
- Changes: new modules/gateway/http.ts and store.ts; app/server wiring; catalog comment; real-socket gateway tests; Routes endpoint/example component and page prop; status/key-page copy; planning docs and README. next-env.d.ts was regenerated by Next for build types.
- Study: HTTP stream backpressure, header trust boundaries, absolute versus socket timeouts, bearer-key admission, literal destination binding, and cancellation after partial responses. Next phase is gateway rate limiting, only on request.

### Phase 6 verification and delivery

- npm.cmd run lint: PASS (no disabled rules).
- npm.cmd run typecheck: PASS, all workspaces/tooling.
- npm.cmd test: PASS, 56 passed / 3 skipped. Existing optional PostgreSQL integration tests require TEST_DATABASE_URL and remain skipped. HTTP tests use store/limiter boundary doubles plus real local upstream sockets; these establish no-forwarding on 429/503 and invalid-key non-consumption, not Redis atomicity by themselves.
- npm.cmd run build: PASS (contracts, Prisma generation, API/sample, Next production). Compiled limiter ESM import also passed.
- npm.cmd run test:services (outside sandbox): PASS read-only Neon tables/indexes; existing real auth Lua check; actual gateway Lua on Upstash admitted exactly 5/20 concurrent attempts, allowed an independent key, verified TTL/deletion and admission after expiry. Uses a unique test namespace and 5-second test windows; production remains fixed 60 seconds. Exact test keys cleaned, no database flushing. Existing pg TLS-mode warning remains unchanged.
- git diff --check: PASS after EOF normalization. No .env/schema/dependency change, destructive database operation, deployment, analytics, or commit.
- Changed: modules/gateway/limiter.ts; gateway HTTP/store and server wiring; gateway tests and disconnected-client test; service check; Routes/Overview/key-page policy text; planning docs/README. Existing auth guard implementation unchanged.
- User-verified prior phase: actual gateway HTTP 200/sample JSON and missing/invalid key rejection. Phase 6 live Catalog five-request sequence and interactive browser checks remain manual/unrun; exact masked PowerShell instructions are in README. No claim of public readiness or complete ingress abuse protection. Route-wide/ingress caps and analytics are deferred, and loopback-only restriction remains.

### Phase 7 execution evidence and handoff

- User-confirmed prior phase: live Catalog five successes then 429 and successful quota reset.
- Implemented additive event table/ownership FK/indexes, finalization once, bounded best-effort writer, authenticated owner-scoped SQL aggregates, time filters and real Overview charts/tables/KPIs with retained service status.
- npm.cmd run lint: PASS, no rule suppression.
- npm.cmd run typecheck: PASS for all workspaces/tooling. Initial test-helper inference error was corrected by explicitly typing ownerId as string, without weakening TS.
- npm.cmd test: PASS, 64 passed / 4 skipped. Eight new analytics/gateway telemetry tests plus the existing suite cover private recording diagnostics, bounded saturation/timeout slots, owner-derived HTTP queries and foreign filters, actual request metadata/429/401, failure isolation, timeout and committed-200 partial-response semantics. The fourth skipped test exercises populated real PostgreSQL aggregation fixtures, owner/time isolation and FK checks. No isolated TEST_DATABASE_URL is configured, so all four opt-in SQL tests remain unrun.
- npm.cmd run build: PASS, contracts, generated Prisma client, compiled API/sample and production Next. Runtime Node imports of compiled analytics HTTP/store modules also passed. Final schema explicitly maps the SQL ownership FK name to prevent migration-name drift.
- npm.cmd run db:migrate:deploy (outside sandbox): PASS; applied only 20261116000300_gateway_events to existing development Neon. It creates a new metadata table/checks/indexes and does not modify/backfill old traffic or auth/resource data.
- npm.cmd run test:services (outside sandbox): PASS read-only event table and owner-scoped empty analytics SQL on Neon, existing table/index checks, real auth Lua, gateway Lua 5/20 concurrent admission plus independent keys/expiry/reset. This proves query/schema compatibility for empty data, not populated aggregate correctness. No fixtures were inserted on Neon. Existing pg TLS-mode future-semantics warning is unchanged.
- git diff --check and local documentation links: checked at handoff. No .env/dependency change, destructive cleanup, Docker/WSL, public deployment, or commit.
- Browser/manual Phase 7 dashboard/clipboard/focus/responsive checks and live Catalog-to-dashboard traffic comparison remain unrun. Exact commands and expected behavior are in README. Optional populated SQL fixtures must run in an explicitly named disposable test DB, never development Neon.
- Main changed files: prisma/schema.prisma and new gateway_events migration; modules/analytics recorder/store/http; gateway finalizer; app/server wiring; shared DTOs; features/analytics/dashboard.tsx and Overview; analytics/gateway/optional SQL tests; service check and planning documents.
- Limitations: best-effort asynchronous telemetry can drop/unconfirm writes, has no durable retry queue, and loses diagnostics on restart/cache eviction. Retention is manual/indefinite until separately authorized cleanup; 7d is a query ceiling. Counts cannot recover historical traffic or describe pre-owner-resolution rejects. Average latency/success use completed responses only; zero samples stay null. Route summaries cap at 100 and recent rows at 20. No claim of public readiness/accessibility conformance. Stop after Phase 7.
- Study: ownership-preserving foreign keys; SQL FILTER and snapshot isolation; event population/denominator definitions; monotonic durations; bounded asynchronous work; and accessible chart tables.
