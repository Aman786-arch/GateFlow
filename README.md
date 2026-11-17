# GateFlow

## Hosted registration correction

Current policy supersedes the older mandatory-disabled signup notes: explicit `REGISTRATION_ENABLED=true` enables registration in production; false or absent keeps production registration disabled. The launcher now forwards the effective flag to API and Next instead of overwriting it. Homepage Get started links to `/register`; login reflects the runtime flag. API rate limits, password validation/KDF, exact Origin/custom-header/JSON checks and ownership are unchanged. No environment file or Render setting was changed. See TASKS.md for verification.

## Phase 10 — secure Render deployment preparation

Current assignment supersedes older local-only stop instructions and deployment blockers below. Prepared one free Render Node service with public ingress, three supervised private listeners, streaming API/gateway routing, shared pre-auth and route traffic budgets, concurrency limits, validated HTTPS origin/dependency TLS, production registration disabled, and controlled-access UI. No service was provisioned or publicly deployed; no runtime installed, credentials edited or commit created. Earlier UI and four PostgreSQL integration passes are user-reported evidence; current commands are recorded separately in [TASKS.md](TASKS.md).

See [RENDER.md](RENDER.md) for exact build/start commands, environment names, migration-role separation, manual HTTPS acceptance, memory estimates, controlled demo access, troubleshooting and rollback. Production `npm start` launches compiled processes; `npm run dev` retains local loopback development. Production Next rewrites are disabled. All public forwarding headers are discarded; shared allowances intentionally avoid trusting an unverified provider IP chain. The 512 MB target is a constrained demo budget requiring actual host RSS/load measurement, not a readiness claim.

Request flow: Render HTTPS → Node ingress → Express for management/gateway, Next for UI → approved sample only. Redis budgets precede gateway DB lookups; existing per-key quotas and stream security remain active. Pre-auth rejections do not create analytics. If startup fails, first inspect sanitized `startup_deadline`/`child_failed`/`ingress_failed` events and verify configuration, private ports, migrations and dependency TLS. Never print connection strings or weaken guards to make startup pass.

## Phase 8 review — current status (2026-11-17)

GateFlow's local MVP has working authentication, owned route/key management, trusted sample forwarding, atomic Redis quotas, and real owner-scoped analytics. The user verified the complete journey and cross-account analytics isolation. **Keep all listeners on loopback; this is not a production-readiness claim or authorization to deploy.** This section and the Phase 8 record in [TASKS.md](TASKS.md) supersede the historical phase descriptions below.

The reviewed checkpoint is `447aa15`. It already includes bounded Redis queues, single-flight readiness probes, monotonic gateway deadlines, stricter gateway decision validation, loopback startup validation, dashboard framing protections, correct key-filter stale states, test-database guards, and the patched minimatch lockfile. The user's corrected Redis transport test is preserved. This continuation adds silent-socket recovery and stricter authentication-counter validation. No database migration, credential edit, public listener, or automatic commit is needed.

### Review findings and practical limits

| Area | Findings and disposition |
| --- | --- |
| Authentication | Salted, versioned scrypt, constant-time comparison, dummy verification for unknown accounts, two concurrent KDFs, 12–128-character input bounds; random 24-hour server sessions stored as hashes. Logout and login rotation invalidate old browser sessions. Unsafe requests require exact Origin, JSON and custom header. No recovery/MFA/email verification; registration reveals duplicate-account existence and must be disabled for a hosted demonstration. |
| Ownership and keys | Route/key queries combine session owner with resource ID; foreign IDs return 404. Keys use 32 random bytes, SHA-256 storage, one-time reveal, expiry/revocation and route/owner binding on every admission. No positive credential cache. Already-admitted requests can finish after revocation. |
| Proxy/SSRF | Only the operator's exact literal sample loopback address/port and approved paths/methods are supported. No arbitrary destination, DNS lookup or redirect following. Credentials, cookies, spoofed forwarding and hop-by-hop headers are stripped; HTML/SVG, compressed responses and upgrades are refused. Stream byte caps, monotonic deadlines and disconnect cancellation remain active. External HTTPS upstreams are unsupported. |
| Redis | Lua admission/expiry is atomic and fails closed. Queue holds at most 128 sent/unsent commands. Guards return sanitized 503 after 1.8 seconds. Malformed results, including auth counters without expiry, now fail closed. Socket recovery is described below. No pre-auth gateway ingress cap or route-wide quota exists. |
| Database | Composite ownership FKs, active-path partial uniqueness, bounds/checks, scoped archive/issuance row locks and bounded transactions remain in place. Analytics uses parameterized owner/time filters and a repeatable-read snapshot. Four real SQL tests remain opt-in; a read-only cloud probe is not a locking or populated-aggregation proof. Concurrent ordinary route edits can overwrite one another: refresh after editing and avoid simultaneous editors; optimistic version conflict detection is not implemented. |
| Telemetry | At most four unresolved writes, no queue/retries, 1.5-second confirmation budget; timed-out writes keep their slot until settlement. Failures do not change gateway success. Events omit credentials, headers, query values, paths and bodies. Gaps, late commits and crash/shutdown loss remain possible. Retention is manual, not automatic seven-day deletion. |
| Errors/UI | Allowlisted logging and sanitized errors have sentinel regression coverage. Frame blocking/no-referrer/nosniff headers protect Next responses; this is a limited CSP, not a complete script nonce policy. Forms have labels, native dialogs, keyboard focus styles and responsive tables. Browser/device, screen-reader and contrast acceptance still require the manual checks below. |
| Dependencies/runtime | The minimatch development-tool vulnerability was fixed in the reviewed checkpoint. A fresh npm audit is recorded in TASKS. npm audit does not audit Node itself: this machine is still Node 22.17.0. The [November Node security release](https://nodejs.org/en/blog/vulnerability/november-2026-security-releases) includes 22.23.5; use a current patched supported 22.x/24.x runtime and rerun checks before hosting. No OS/runtime installation was performed. |

### Redis recovery behavior

An HTTP timeout does not cancel a Lua script already sent. The installed Redis client also removes its command timer once a command is written, so `commandOptions.timeout` alone cannot reclaim stalled reply slots. The bounded queue prevents growth but previously could remain full until a restart or eventual reply.

The shared client now sends one heartbeat every 15 seconds after the previous heartbeat settles and closes a socket after 30 seconds of network inactivity. A healthy idle connection replies and stays connected. A silent connection is closed, pending work rejects, and the existing bounded reconnect backoff reconnects it. With no other traffic, recovery begins roughly 45 seconds after a stall (the first heartbeat can restart the inactivity timer), plus connect/backoff time. This is an inactivity deadline, not a guarantee of recovery while the dependency remains unhealthy or keeps trickling data. Requests remain fail-closed throughout; there is no local-counter fallback or automatic admission replay. A lost reply may still have consumed Redis quota.

Heartbeat overhead is at most about 5,760 PINGs/day per running API client, plus reconnection traffic. Include that in the existing Upstash allowance; no paid plan is required or enabled by this change. Stop unused local dev servers. If 503 persists, run `npm.cmd run test:services`, check connectivity and safe `redis_unavailable`/`redis_connected` logs, and restart only the local API if necessary. Never flush Redis or disable the guards. The controlled transport regression verifies reconnection/no replay and healthy idle heartbeats; real Lua behavior is checked separately on isolated Upstash keys.

### Isolated PostgreSQL integration tests — exact setup

The four skipped tests cover: real store ownership and uniqueness; composite FKs and SQL checks; archive-versus-key-issuance serialization; populated analytics aggregation and owner/time isolation. **Do not use the current development database, rename it, copy its data into a fixture, or run migrate reset/db push.** These tests never load `.env` or use `DATABASE_URL`.

No database has been provisioned by this review. To opt in without Docker, WSL or another paid service:

1. In your existing Neon project, select the intended branch and open **Postgres database → Databases → Add database**. Create a new, empty database named **`gateflow_test_review`**, with an owner allowed to create schemas there. Do not select/modify the existing development database. A separate database on the existing branch is sufficient for these schema-isolated tests; do not create a paid compute or clone live fixtures. Check your existing account allowance first. See [Neon's database instructions](https://neon.com/docs/manage/databases).
2. Prefer credentials dedicated to this test database and least privilege. Console-created roles can inherit broad `neon_superuser` rights; database naming is not a substitute for role isolation. Have the database administrator limit the test role to the new database if using a dedicated role; never reuse it as a public application's runtime credential. See [Neon's role permissions](https://neon.com/docs/manage/roles). The suite itself needs CONNECT and CREATE on this new database plus ownership of its own new schemas, not access to development tables.
3. Open **Connect**, select `gateflow_test_review` and its owner, and use the **direct/unpooled** connection (schema search-path options must survive). Privately store this connection string. Its database path must be `/gateflow_test_review`; use `sslmode=verify-full`, optionally `channel_binding=require`. Remove other query options: the guard permits only these two TLS parameters. Do not paste the URL into this chat, shell history or `.env`.
4. From the repository root, in a separate PowerShell terminal with no tracing/transcript, run:

```powershell
npm.cmd run db:generate
$testSecret = Read-Host 'Isolated gateflow_test_review direct URL' -AsSecureString
$testPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($testSecret)
try {
    $env:TEST_DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($testPointer)
    npm.cmd exec -- vitest run apps/api/tests/management-postgres.test.ts
    if ($LASTEXITCODE -ne 0) { throw 'Isolated SQL tests failed; inspect the failure locally without sharing credentials.' }
} finally {
    Remove-Item Env:TEST_DATABASE_URL -ErrorAction SilentlyContinue
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($testPointer)
    $testSecret.Dispose()
    Remove-Variable testSecret, testPointer -ErrorAction SilentlyContinue
}
```

Expected: **four passed, zero skipped** for that targeted file. The suite checks both the URL's name and `current_database()` before mutation, creates a random `gf_test_<24 hex>` schema, applies all three migration SQL files there, inserts isolated fixtures, then drops only that schema. It never drops a database or touches the development schema. Abrupt process termination can leave that uniquely named test schema behind; have an operator inspect it before any manual cleanup. Connection/permission failures are failures, not reasons to bypass the guard. Managed strings/process environments cannot be guaranteed securely erased; the command limits their lifetime. No standalone migration command against `TEST_DATABASE_URL` is necessary.

### Deployment prerequisites — blockers, not deployment steps

Keep `API_HOST=127.0.0.1`, Next's loopback start command and the sample's private loopback listener. There is no public ingress configuration in this repository. A future single-host ingress could preserve these listeners; multi-host/container separation requires a separate destination/network review. No additional domain is required for this local review; a future provider-issued HTTPS hostname can be evaluated without buying one.

- **HTTPS and cookies:** terminate TLS with a valid certificate at a reviewed ingress; route management and web pages on the same exact origin. Set `NODE_ENV=production` consistently for API and Next and `APP_ORIGIN` to that HTTPS origin without a path/trailing slash. Set `REGISTRATION_ENABLED=false`. Production cookies are `__Host-gateflow-session`, Secure, HttpOnly, SameSite=Lax, Path=/, no Domain. Never make them non-Secure to get an HTTP demo working. Verify login, reload, rotation and logout through actual HTTPS before exposure; build success does not test this.
- **Proxy boundary:** route `/api/v1/*` directly to Express, `/gateway/*` directly to Express with raw path/query and streaming semantics preserved, and UI paths to Next. Do not publish the sample port or treat Next rewrites as the data plane. Reject ambiguous framing, encoded traversal and unsupported upgrade/CONNECT traffic at ingress; test redirects, disconnects, byte bounds, header stripping and response policy through that exact proxy. Preserve Origin/custom headers; never rewrite an attacker's Origin into an allowed one. Do not cache authenticated content or gateway responses.
- **Identity and abuse:** Express currently trusts only the socket, so browser/SSR requests behind Next share the loopback IP allowance. Do not set `trust proxy=true` globally. A future topology must overwrite forwarded headers at a known ingress, trust only explicitly configured hops and test spoofing; SSR requests need a deliberate allowance strategy. Add pre-auth gateway and overall connection/concurrency caps, route-wide/operator traffic budgets, and public-probe restrictions before exposure. Per-key limits do not protect route lookup, telemetry writes or log volume from unauthenticated floods.
- **Secrets and TLS:** inject credentials at runtime, not into source, images, NEXT_PUBLIC variables, command arguments or logs. Separate migration/admin and runtime database roles; use minimum DML rights for runtime and a restricted Redis ACL compatible with required Lua/TIME/hash/expiry/PING commands. Keep certificate verification enabled for Neon/Upstash (`rediss://`). Existing pg TLS-alias warnings require explicit `sslmode=verify-full` in the operator's deployment configuration, not weakening verification. Existing `.env` is untouched. Keep ingress access logs free of raw query/headers/bodies and test redaction end to end.
- **Resource and lifecycle budgets:** retain 16 KiB HTTP headers, 64 KiB management JSON, 1 MiB upload/2 MiB response streams, 10-second maximum gateway deadline, two concurrent scrypt jobs, five DB connections, 128 Redis commands and four telemetry writes. These are per-process bounds, not a system capacity guarantee. Budget KDF memory, aggregate replicas, database waiters, total concurrent connections, logs/disk, Redis commands and persistent events. Measure a modest load before hosting; choose Redis eviction/restart behavior knowingly because lost counters reset quotas. Test process supervision, bounded shutdown, dependency outages, backup/restore, rollback and manual retention. Shutdown can lose pending telemetry.
- **Remaining acceptance:** run all four isolated SQL tests, a clean `npm.cmd ci` setup on the patched runtime, actual browser/HTTPS acceptance, and host-specific ingress/load/backup checks. Routes currently display a loopback gateway origin; change that to a validated operator-configured public origin only as part of the later ingress implementation. The browser API tester, general log browser, automated cleanup and advanced analytics remain outside the implemented slice. No claim of production readiness, complete CSP protection or lossless analytics is made.

### Final local verification and manual review

Final verification on 2026-11-17: lint, typecheck and production build passed; **72 automated tests passed, 0 failed, 4 isolated SQL tests skipped**; npm audit reported zero vulnerabilities; real Neon/Upstash checks passed; all three migrations are up to date. A temporary production Next HTTP smoke check verified security headers, login labels and protected-page redirects; it does not establish interactive browser or HTTPS acceptance. The exact executed outcomes are recorded in [TASKS.md](TASKS.md#phase-8-final-review-evidence). To reproduce local checks, run `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test`, `npm.cmd run build`, `npm.cmd audit`, and `npm.cmd run test:services`. The recovery test uses real timers and takes approximately 80 seconds. Service checks read Neon and create/delete only random expiring Redis test keys; never flush the database. No new migration is required: the three existing migrations must be up to date on other checkouts.

Run `npm.cmd run dev` for browser acceptance. Use the existing masked Catalog scripts below: expect five 200s, then 429, then a successful reset; match actual traffic in Overview. In a second account, foreign route/key operations and filtered analytics must return 404. At 360/768/1440 CSS pixels and 200% zoom, check local table scrolling, keyboard menu/form/dialog focus and Escape/return-focus, clear validation messages, reduced motion, contrast and the browser console. Change key filters while the local API is stopped: previous-filter rows must disappear and an error must appear. Restart the API and refresh. Do not disrupt hosted services to simulate outages; use the controlled transport and injected failure tests. Browser visual/screen-reader acceptance remains unverified unless explicitly recorded.

Study: queue versus command versus socket deadlines; atomic Lua admission; owner-scoped SQL and composite FKs; cookie/Origin boundaries; trusted ingress versus SSRF destination policy; and bounded best-effort telemetry.

## Historical implementation records

The sections below retain previous manual walkthroughs and evidence. Their phase-specific scope, counts and "next task" statements describe past checkpoints; the Phase 8 status above is authoritative.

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

An educational API gateway portfolio project. **Current delivery: Phase 4 — API Key and Route Management.** Authentication, protected Routes/API Keys pages, route configuration, and route-bound key issuance/revocation work. Reverse proxying and analytics remain deferred; no traffic is fabricated. This is not a production-ready service.

## Development setup: Neon + Upstash, without Docker

This machine uses Node 22.17.0, npm 11.4.2, PostgreSQL on Neon, and TCP/TLS Redis on Upstash. Docker is unavailable because hardware virtualization is disabled and BIOS is password protected. Neither Docker nor WSL is required. The existing auth foundation migration is already applied (user-verified checkpoint `034be60`). Phase 4 adds the additive routes_and_keys migration; see the migration instructions below.

Keep the existing root `.env`. Do not copy `.env.example` over it. `DATABASE_URL` and `REDIS_URL` hold private connection strings; the Upstash connection uses `rediss://`, not its REST URL/token. Never disable TLS verification. This phase does not change cloud credentials, provision resources, or write test accounts to Neon.

## Phase 4: routes and API keys

Routes have a name, trusted service ID, service path, explicit HTTP methods, rate limit (1–120 requests/key/minute), timeout (1000–10000ms), and enabled state. These are saved configurations; the gateway engine does not run yet. The existing UUID namespace `/gateway/{routeId}` is preserved for the next phase. `path` is the selected path within the trusted service, rather than a public alias that competes with another account. Paths are case-sensitive plain segments with no query, fragment, percent escapes, dot segments, backslash, or trailing slash. Each active path is unique per owner, regardless of methods/service; disabled routes still reserve it. Other owners can use the same path safely. Nested paths do not conflict because route IDs will distinguish namespaces.

The operator-owned catalog is `apps/api/src/config/trusted-services.ts`. Initially it exposes only `sample-catalog`, GET/HEAD, and `/products`, `/health`, the documented `/status/{code}` values, and `/delay/{0–10000}`. The server-only target is exactly the sample's configured loopback address/port (`SAMPLE_PORT`, default 4100). Browsers receive safe labels/method/path guidance, never the address. No URL can be submitted through these APIs. No outbound connection is attempted; connection-time DNS/address validation, redirect/header policies, key admission, and actual rate-limit enforcement belong to the next gateway phase. Configuration validation alone is not a complete SSRF defense for a running proxy.

API keys contain a recognizable prefix and 32 cryptographically random bytes. The creation response alone returns the full key. PostgreSQL stores its SHA-256 digest and a short identifying prefix, name, route binding, expiry, and revocation timestamp. Keys expire after 1–90 days (default 30). Lists and revoke responses project safe metadata explicitly; raw secrets/hashes are absent. Key creation accepts only name and expiry, never caller-supplied key material or owner IDs. Browser state is ephemeral: closing the reveal, hiding the tab, navigation, session failure, or logout clears the secret. Copy uses the system clipboard; clearing component state does not erase a key the user copied elsewhere. If a create response is lost, refresh, revoke the unrecoverable key, and create another; mutations are never automatically retried.

Every operation requires the existing management session, Redis management guard, and unsafe-request protections. A foreign or missing ID returns the same 404. Revocation is idempotent. Delete means **archive**, with disabled state and all key revocations committed in one transaction. Archived rows and revoked key metadata are retained; archiving frees the configured path. Archive and issuance lock the same owned route row, preventing a concurrent issue from leaving a live key on an archived route. Ordinary editing preserves route IDs and key bindings. Disabling preserves keys; issuing to a disabled but unarchived route is allowed for configuration. Counts/quotas remain deferred. Lists are bounded to 50 records with UUID cursors and Load more controls, including route choices on the key page. Key status is labelled with the last successful refresh time.

### Migration and local use

The new file is `apps/api/prisma/migrations/20261116000200_routes_and_keys/migration.sql`. It creates only `api_routes`, `api_keys`, indexes, checks, and ownership foreign keys. It does not alter/delete users, sessions, or existing data. Custom SQL adds a partial unique active-path index and stricter checks beyond Prisma's declarative schema; keep those in future versioned migrations, never use db push to replace them.

```powershell
# Uses the existing private development DATABASE_URL; never overwrite .env.
npm.cmd run db:generate
npm.cmd run db:validate
npm.cmd run db:migrate:deploy
npm.cmd run dev
```

Migrate deploy is repeatable and applies only pending migrations. **The Phase 4 migration was applied successfully to the existing development Neon database in this task.** Read-only checks confirmed the new tables and required indexes. Other checkouts/databases must run the command. Do not use migrate reset, drop a database, or run a shadow-database development migration against Neon. If tables are absent, the UI reports MANAGEMENT_UNAVAILABLE (503); first confirm the intended development database and run deploy. Auth/status remain independently available.

### Management API

All endpoints below are under `/api/v1`, authenticated and no-store. Mutations use JSON, the exact Origin, and `X-GateFlow-Request: 1`; archive/revoke send `{}`. Bodies reject unknown fields and IDs must be UUIDs.

| Method / path | Behavior |
| --- | --- |
| GET /upstreams | Safe configured service guidance |
| GET /routes?after=UUID | Up to 50 owned non-archived routes, plus meta.nextCursor |
| POST /routes | Create validated route; 201 safe route |
| GET /routes/:id | Read one owned route |
| PATCH /routes/:id | Edit one or more allowed configuration fields; empty patches rejected |
| DELETE /routes/:id | Archive and revoke route keys atomically; 204 |
| GET /api-keys?after=UUID&routeId=UUID | Safe owned metadata; route filter optional, archived keys retained in unfiltered view |
| POST /routes/:id/api-keys | Issue key; 201 `{data:{key,plaintext}}`, one-time secret |
| POST /api-keys/:id/revoke | Idempotent permanent revocation; safe key metadata |

Expected errors: 400 invalid input/catalog policy, 401 unauthenticated, 403 request protection, 404 foreign/missing/archived route, 409 duplicate active path, 429 management abuse guard, 503 database/migration failure. Failed saves preserve non-secret form values. A network timeout does not prove a mutation was rolled back; refresh before retrying.

### Phase 4 verification and manual steps

`npm.cmd test` adds isolated HTTP tests for two-user ownership, all resource operations, key randomness/hash-only persistence, revocation/expiry validation, route/path/method/bounds validation, archive behavior, pagination, request protections, and sentinel logging. These tests use per-test persistence doubles, never Neon.

`management-postgres.test.ts` is a separate opt-in integration suite. It never loads `.env` or reads `DATABASE_URL`. It requires `TEST_DATABASE_URL` pointing to an existing disposable database named `gateflow_test` or `gateflow_test_<suffix>`; other names are refused before connection. The suite creates a random `gf_test_*` schema, applies both migration SQL files there, checks real constraints/Prisma store ownership and archive-versus-issue locking, then drops only its own schema. With no test URL it is explicitly skipped, not reported as a database pass. Supply that variable privately in the shell, then run:

```powershell
npm.cmd exec -- vitest run apps/api/tests/management-postgres.test.ts
```

Do not point it at the development Neon database or provision a service just to bypass isolation. Final command results and unrun checks are recorded in TASKS.md.

1. Apply the migration as above, run `npm.cmd run dev`, sign in, and open **Routes** in the sidebar. With no saved routes, expect an honest empty table and a functional creation form.
2. Create `Catalog`, service `Sample catalog`, path `/products`, GET, limit 5/minute, timeout 5000ms, enabled. Expect a success message and persisted row. Reload and confirm the values remain.
3. Try a second `/products` route in the same account: expect 409 conflict. Try a URL, `/products/`, `/admin`, empty methods, limit 0/121, or an unsupported method via the API: expect 400. The sample service cannot be changed to an arbitrary destination.
4. Edit the name/limit, save, then Disable and Enable. Expect real persisted changes with the same route ID. Cancel edit should leave the record unchanged.
5. Open the route's **Keys** link. Name a key and choose 1–90 days. Create it: expect one reveal dialog. Copy it once and store it privately; do not screenshot or log it. Close the dialog, refresh, or hide the tab: the full secret must disappear. Lists show only the prefix and safe metadata. Never paste a key into a URL or browser storage.
6. Create another key, close its reveal, and revoke it using the confirmation dialog. Cancel should preserve it; confirm changes its status to Revoked after persistence. The API can safely repeat revocation. If copying is blocked, expect clear fallback guidance to select/copy the reveal manually.
7. Generate a key, then archive its route after reading the named confirmation. Expect the route to disappear, its keys to show Revoked/Archived route in the unfiltered API Keys view, and creation/editing of the old route ID to return 404. Create a new `/products` route: it receives a different UUID and no inherited keys.
8. Use a second browser/private session for another account. Its lists must omit the first account's routes/keys. It can create its own `/products`. Requests using the first account's route/key IDs must return 404 for detail, edit, archive, issuance, filtered keys, and revocation. Automated tests cover the full matrix without writing cloud test accounts.
9. Stop the backend: Refresh/save should show recoverable errors with non-secret inputs preserved. Restart, refresh before retrying, and inspect actual persisted state. Do not disrupt the hosted services intentionally. An interrupted key creation can persist a key whose secret was never received; revoke it before replacement.
10. Test at 360/768/1440px and 200% zoom. Use the mobile Workspace menu; tab through labels, method checkboxes, table actions, modal controls, and logout. Verify focus enters confirmations, stays inside, Escape/Close cancels, focus returns to the trigger, and tables scroll within their labelled region. Check console/hydration, contrast, reduced motion, pending states, and clipboard denial. These browser checks remain unexecuted unless specifically recorded in TASKS.md.

Study: cryptographic randomness versus password KDFs; one-way token hashing; owner-scoped queries; composite foreign keys; partial unique indexes; transactions/row locks; soft deletion; ephemeral browser state. Remaining limitations include the unimplemented gateway engine, deferred quotas/automatic cleanup, and any unrun integration/browser checks. Stop after management; no commit or deployment is automatic.

From the repository root in PowerShell:

```powershell
# Fresh checkout only; existing dependencies do not need reinstalling.
npm.cmd ci
npm.cmd run db:generate
npm.cmd run test:services
npm.cmd run dev
```

Open **http://localhost:3000**, using localhost consistently because `APP_ORIGIN` defaults to `http://localhost:3000`. Root redirects to `/overview`; an unauthenticated visitor is redirected to `/login`. Register at `/register`, then sign in. Ctrl+C stops development servers. The API listens on 127.0.0.1:4000 and the controlled sample upstream on 127.0.0.1:4100.

For a fresh environment only, `npm.cmd run setup:env` creates an ignored `.env` without overwriting an existing file. Its generated URLs are local placeholders for the supplied Compose services; configure your own development Neon/Upstash URLs privately before connecting. Apply reviewed migrations with `npm.cmd run db:migrate:deploy` only to the intended development database. Do not use reset, db push, or destructive cleanup on the hosted database. Compose remains an optional alternative for another machine with working Docker.

Configuration:

- `APP_ORIGIN`: exact browser origin without a trailing slash.
- `REGISTRATION_ENABLED`: optional `true`/`false`. Defaults to enabled in development; disabled in test/production. Local cloud-backed development is still development.
- `NODE_ENV=production`: requires an HTTPS `APP_ORIGIN` and Secure cookies. Both web and API must run in the same mode. Hosted HTTPS ingress is not implemented or deployed in this phase.
- Never place connection strings, passwords, or session tokens in `NEXT_PUBLIC_*`, browser storage, URLs, screenshots, or Git.

## What works and how requests move

The browser sends same-origin JSON requests through fixed Next.js rewrites to Express. Unsafe management requests require the exact configured Origin and `X-GateFlow-Request: 1`. There is no cross-origin credentialed CORS mode. Express validates inputs using shared Zod contracts; Next.js never accesses Prisma directly.

Passwords accept 12–128 characters, preserving spaces. Email is trimmed and lowercased without provider-specific rewriting. Asynchronous scrypt uses a random 16-byte salt, versioned parameters N=131072/r=8/p=1, and constant-time comparison. At most two password derivations run concurrently; excess work returns 503 rather than entering an unbounded queue. Unknown accounts perform a dummy derivation. Parameters follow the existing architecture and [OWASP's scrypt guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), using [Node crypto](https://nodejs.org/api/crypto.html). This is scoped implementation evidence, not a security audit.

Login issues a random 32-byte token in an HttpOnly, SameSite=Lax, host-only cookie. PostgreSQL stores only its SHA-256 digest, with a 24-hour absolute expiry. Production uses `__Host-gateflow-session` with Secure/Path=/; local HTTP uses `gateflow-dev-session`. Successful login replaces and revokes the browser's previous session. Logout revokes the authenticated session before clearing the cookie. Other devices' sessions remain valid. Expired/revoked sessions fail every subsequent API check.

Atomic Redis Lua guards count credential attempts per socket IP (20/15 minutes) and canonical account email (10/15 minutes). A separate management guard permits 300/minute per socket IP. Counters expire; Redis keys contain digests instead of raw emails/IPs. A 429 includes Retry-After. Limits count successful attempts too and are not reset by login. Redis failures fail closed with 503; database authentication errors also return sanitized 503 responses. No process-local fallback exists. Forwarded IP headers are ignored; a future ingress must define an explicit trusted-proxy policy. Server-rendered dashboard checks share the local Next server's IP allowance, a known limitation of this single-host setup.

The dashboard layout checks the session on the server without caching user data. A focused client boundary rechecks on focus, visibility changes, and every visible minute, hides children when verification fails, and redirects expired sessions to login. Account changes in another tab reload the workspace. Express independently protects management resource paths. `/auth/me` derives identity from the session, and logout combines session ID with authenticated owner ID. Routes and keys now scope every operation to the authenticated owner. OWN-01 cases for future logs/analytics/tester remain deferred.

The status panel continues to query real dependency readiness; no analytics or gateway endpoints were added. `/api/v1/status`, `/healthz/live`, and `/healthz/ready` remain public and return no credentials. Logs retain only allowlisted request metadata, never raw errors, passwords, cookies, emails, paths, or query values.

## API contract

All endpoints below use `/api/v1/auth`:

| Endpoint | Success | Expected failures |
| --- | --- | --- |
| POST /register | 201 `{ data: { user: { id, email } } }`; sign in separately | 400 validation, 403 disabled signup, 409 duplicate |
| POST /login | 200 safe user plus session cookie | Generic 401 wrong email/password |
| GET /me | 200 safe authenticated user | 401 missing/invalid/expired/revoked session |
| POST /logout | 204 after persisted revocation and cookie clearing | 401 invalid session, 503 persistence failure (cookie not cleared) |

All mutations require JSON, exact Origin, and the application header, including logout with `{}`. Protection errors are 403/415. Invalid input returns 400; rate limits 429; unavailable dependencies 503. Sensitive responses use `Cache-Control: no-store`. Unknown protected resource paths currently return 401 without a session, or 404 with a valid session.

## Files to read

- `apps/api/src/modules/auth/`: HTTP/cookie/middleware boundary, service rules, password KDF, feature-local Prisma store, Redis guard.
- `apps/api/src/app.ts`, `server.ts`, `config/env.ts`: management boundary, real-client wiring, safe startup validation.
- `packages/contracts/src/index.ts`: safe input and current-user contracts shared with the browser.
- `apps/web/src/features/auth/`: functional forms, API error handling, session checks, logout.
- `apps/web/src/app/(dashboard)/`: protected layout and existing overview/status workspace.
- `apps/api/tests/auth.test.ts`: isolated authentication lifecycle and security-boundary tests.
- `scripts/check-services.ts`: real read-only PostgreSQL check and isolated Redis Lua concurrency check.

## Verification commands and evidence

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:services
```

The normal tests use per-test store doubles and injected guard decisions for HTTP behavior. They exercise actual scrypt, cookies, Origin/header checks, two-user session isolation, rotation, expiry/revocation, safe failures, and sentinel-secret log exclusion. They never load `.env` or connect to the cloud database. They do not prove live PostgreSQL auth persistence or browser behavior.

`test:services` loads the existing cloud configuration, reads the migrated User/ApiRoute/ApiKey tables and required management indexes, and runs real Redis Lua with a unique expiring namespace. It concurrently submits 12 admissions against a limit of 5, checks the expiry, and deletes only its own key. It never creates accounts, routes, or keys, resets data, or flushes Redis. No migration is run by this check.

Final run results are recorded in TASKS.md. Initial auth runs hit the old five-second timeout during real KDF work under host load. The real-KDF auth tests now allow 15 seconds without weakening hashing or assertions. The initial service-check launch failed in Node startup with an OS user-lookup ENOMEM error inside the sandbox; the same command passed outside the sandbox. This is separate from service connectivity. Subsequent run outcomes supersede these initial failures.

For compiled local API smoke testing, run `npm.cmd run start -w @gateflow/api` after building. The compiled API preserves `.env`'s development cookie policy. `npm.cmd run start -w @gateflow/web` sets Next to production; authenticated production UI testing additionally requires matching API production mode and HTTPS, so use root dev for the documented local login journey. Never run two servers on the same ports.

## Exact manual testing steps

1. Run `npm.cmd run test:services`, then `npm.cmd run dev`. Visit http://localhost:3000/overview in a private window. Expect `/login`, with no dashboard identity displayed.
2. Open `/register`. Submit an invalid email or short password: expect browser/inline validation. Register an email you control with a unique 12–128-character password: expect Account created. This intentionally creates a real development account; automated tests do not.
3. Enter the password again and sign in. Expect `/overview`, your canonical email, and live service cards. Reload: the session persists. Refresh status: actual service checks update. No traffic charts should appear; Routes and API Keys are available in the sidebar.
4. In browser DevTools Network inspect `/api/v1/auth/me`: expect 200 with only user ID/email and no-store. Inspect the cookie locally: HttpOnly, SameSite=Lax, Path=/, no Domain. Local HTTP cookie lacks Secure; production requires it. Do not copy the value into logs or screenshots. Confirm localStorage/sessionStorage contain no auth token.
5. Sign out. Expect `/login`. Go Back or reopen `/overview`: expect login/session verification, never a usable protected dashboard. GET `/api/v1/auth/me` now returns 401. Old-cookie replay, expiry, and server invalidation are covered automatically in isolated tests.
6. Sign in with a wrong password and with an unknown valid email: both show the same generic error. Register the same canonical email again: expect duplicate-account feedback. Forms keep email and clear the password on server failure.
7. In a separate private browser, create/sign in to a second account. Each browser must show its own identity; signing out of one must leave the other signed in. Routes and keys must remain isolated between the two accounts; follow the Phase 4 tests below.
8. From the login page console, run `fetch('/api/v1/auth/login', {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'}).then(r => r.status).then(console.log)`. Expect 403 because the application header is missing. An unauthenticated direct GET to http://127.0.0.1:4000/api/v1/auth/me returns 401. Browser console may report the expected failed HTTP request.
9. On a disposable test account, repeated validly shaped attempts eventually show 429 and Retry-After (10/account or 20/IP in 15 minutes). Wait for expiry; never flush shared Redis to clear it. Automated injected tests verify this without consuming development allowances.
10. Stop the API while on a form: submission should show a recoverable connection error and keep email. On the dashboard, Refresh status reports unavailability; the next session check hides the workspace and offers retry. Restart and retry. Do not deliberately interrupt hosted Neon/Upstash; automated tests inject dependency failures.
11. Test at 360, 768, and 1440 CSS pixels, at 200% zoom, and with keyboard only. Tab through labelled fields, submit, switch login/register, refresh status, and sign out; check visible focus, readable errors, wrapping email, reduced motion, and console/hydration errors. Browser/device/contrast checks remain unexecuted unless explicitly recorded in TASKS.md.
12. To check disabled signup, set optional `REGISTRATION_ENABLED=false` yourself without replacing other `.env` values, restart the API, and try registering: expect 403. Restore your chosen setting afterward. Automated tests cover disabled signup and production cookie attributes without editing `.env`.

## Troubleshooting and limitations

| Symptom | First diagnostic step |
| --- | --- |
| npm.ps1 policy error | Use npm.cmd/npx.cmd; do not change execution policy |
| 403 on sign-in | Use http://localhost:3000 and check APP_ORIGIN; mutations need the custom header |
| Repeated login redirects | Check browser cookies and matching web/API environment modes; Secure cookies need HTTPS |
| 429 | Inspect Retry-After and wait for the window; shared networks and SSR checks share IP allowance |
| AUTH_BUSY / 503 | Two KDF jobs may already be active; retry, then check backend/service readiness |
| Auth unavailable / readiness 503 | Run test:services; inspect connection settings privately, including Upstash TLS and Neon availability |
| Missing Prisma tables | Confirm the intended development database and migration status before migrate deploy |
| ENOMEM / slow KDF tests | Close unnecessary processes and run checks sequentially; do not lower KDF parameters |
| EPERM / locked files | Stop processes using generated/build files; retry without disabling security software |

No recovery, MFA, email verification, password-change API, session cleanup job, or all-device logout exists. Expired/revoked sessions remain in the database; automated cleanup is deferred. Signup must remain disabled for a hosted demo unless separately reviewed. Full browser accessibility/responsiveness verification and live cloud auth lifecycle are separate from automated store-double tests. No production readiness or lossless security guarantee is claimed.

Study: password KDF versus random-token hashing; cookies and server sessions; CSRF versus CORS; authentication versus ownership; Prisma unique constraints; Redis Lua atomicity; server/client component boundaries. Next task: trusted gateway forwarding/admission, only when requested. No automatic commit or deployment.

## Phase 5 — local secure gateway (current behavior)

This section supersedes earlier statements that forwarding is unavailable. Phase 4 core route/key and auth journeys were manually verified by the user; their numeric-input fixes are preserved. Phase 5 adds native Node HTTP streaming without new dependencies or database migrations. No public deployment, gateway rate limits, or analytics are included. Express startup refuses API_HOST other than 127.0.0.1. Keep Next and Express local; do not tunnel or publish them until gateway limits exist.

The actual endpoint is `http://127.0.0.1:4000/gateway/{routeId}` (use your API_PORT if changed). It maps to the route's configured service path, so Catalog configured with `/products` needs no extra `/products` suffix. An optional plain-segment suffix is appended to that path and must also pass the catalog path policy. Query bytes are preserved. Query parameter names for API keys/tokens/authorization are rejected; credentials are accepted only as one `X-API-Key` header. Management cookies do not authorize gateway traffic. The Routes page shows the endpoint and copies an example with a placeholder, never a saved secret. Direct API access deliberately avoids Next URL normalization/rewrite/body behavior; no gateway Next rewrite is added.

For every admission, PostgreSQL is queried for route state and the SHA-256 key digest. Expiry, revocation, route and owner association, enabled/archived state, and explicit method selection are checked. DB failures return 503. Keys/route state are not cached. Revocation stops later admissions; an already admitted request may finish. Redis management guards remain intact, but this phase deliberately performs no gateway rate limiting or Redis counter admission.

The only supported network target is the catalog's exact sample-service IPv4 loopback address and configured port. Connections use that literal address and verify the connected peer; there is no second DNS resolution. All other hosts, schemes, credentials-in-URLs, and base paths are refused. External HTTPS catalog support is deferred rather than accepting unverified DNS addresses; certificate checks are never disabled. The production catalog still allows only its supported GET/HEAD paths. Tests inject a separate controlled catalog with POST/echo routes solely to verify forwarding bodies; the application sample gains no unauthenticated gateway exception.

Requests stream through a 1 MiB counting transform; responses through a 2 MiB transform, including chunked traffic. Only JSON and text/plain, identity encoding, are permitted. Headers forwarded upstream are Accept and Content-Type (excluding Connection-nominated fields); Accept-Encoding is forced to identity and Host comes from the target. Credentials, cookies, Authorization, forwarded spoofing, and hop-by-hop headers never pass through. Response status and bytes are preserved for permitted responses; only Content-Type, Content-Language, and Retry-After are forwarded. Redirects, compression, active HTML/SVG, and upgrades are rejected. Gateway responses use no-store, nosniff, and sandbox CSP; Set-Cookie, CORS and Location are omitted.

One absolute deadline starts before DB validation, initially capped at 10 seconds and narrowed to the configured route timeout including elapsed admission time. It covers upload, connect, headers, and response stream. Downstream disconnect cancels upstream sockets/streams. No retries occur. Errors before headers return sanitized JSON: 400 invalid path/catalog policy, 401 invalid key, 404 unavailable route, 405 disallowed method, 413 request too large, 415 request media policy, 502 upstream failure/policy, 503 DB admission unavailable, 504 deadline. After headers, timeout/overflow/disconnect closes the stream; an already-sent status cannot be replaced. Logs continue to omit raw paths/query/headers/bodies/credentials. Initial header reads are additionally bounded by the existing server timeout/header-size settings.

### Exact PowerShell manual test (existing Catalog route)

Start the existing apps in one terminal:

```powershell
npm.cmd run dev
```

Sign in, open Routes, and copy the existing Catalog route UUID (its configured path should be `/products`, GET enabled). In a separate PowerShell terminal, enter the UUID and paste your privately stored key into the masked prompt. These commands do not print the key or put it in command history/URLs:

```powershell
$routeId = Read-Host 'Catalog route UUID from Routes'
$parsedRoute = [Guid]::Parse($routeId)
$gatewayUri = 'http://127.0.0.1:4000/gateway/' + $parsedRoute.ToString()
$secureKey = Read-Host 'Privately stored Catalog API key' -AsSecureString
$keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try {
    $gatewayHeaders = @{ 'X-API-Key' = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer) }
    Invoke-RestMethod -Method Get -Uri ($gatewayUri + '?view=manual') -Headers $gatewayHeaders
} finally {
    if ($gatewayHeaders) { $gatewayHeaders.Clear() }
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer)
    $secureKey.Dispose()
    Remove-Variable gatewayHeaders, secureKey, keyPointer -ErrorAction SilentlyContinue
}
```

Expect the controlled sample JSON (`sample: true`, products), HTTP 200, and no fabricated analytics. Do not run PowerShell tracing or print header variables. Managed strings cannot be guaranteed securely erased; the script limits their lifetime and clears the unmanaged buffer.

Missing-key failure, printing only HTTP status:

```powershell
try { Invoke-WebRequest -UseBasicParsing -Uri $gatewayUri | Out-Null }
catch { if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 'Connection unavailable; check npm.cmd run dev.' } }
```

Expect 401. For other tests, repeat the masked-key block and wrap its Invoke-RestMethod call in the same status-only try/catch. Disable Catalog: expect 404; re-enable and retry: 200. Use another route's key or a revoked key: 401. POST to GET-only Catalog: 405. Append `/%2e%2e` using `curl.exe --path-as-is` with a placeholder only to inspect rejection (never put a real key in process arguments). Automated raw-path tests verify rejection before upstream connection. To test upstream 503/deadlines without changing Catalog, create separate development routes for `/status/503` and `/delay/10000` (timeout 1000ms), issue their own keys, and repeat the masked-key test: expect 503 upstream response and 504 deadline respectively. Stop only the local sample process and retry an enabled route: expect 502; restore it afterward. Do not interrupt Neon/Upstash.

Tests use real loopback sockets and isolated store doubles, not live accounts. They cover forwarding/status/path/query, credential failures and associations, route states/methods, header redaction, chunked bodies/overflow, response policy, timeouts/cancellation, connection errors, DB failure, and SSRF/traversal rejection. The three existing opt-in PostgreSQL tests remain skipped without TEST_DATABASE_URL. Live Catalog HTTP testing with a real secret and interactive frontend verification remain manual. No schema/migration command is required in Phase 5. For 502 check the local sample listener; for 503 run `npm.cmd run test:services`; for 504 compare configured timeout with the sample delay. Study HTTP streams/backpressure, bearer credentials, request admission, absolute deadlines, and destination allowlists. Next task is gateway rate limiting, only when requested.

### Exact PowerShell: existing Catalog at five requests per minute

Run `npm.cmd run dev`. In Routes confirm Catalog is enabled, GET is selected, and its rate limit is 5. Use its UUID and its privately stored, unrevoked route key below. The warm-up checks headers then waits for a fresh minute so earlier requests do not affect the six-request demonstration. This script prints only statuses and rate metadata. Never enable shell tracing or print the header variable. Replace port 4000 only if your API_PORT differs.

```powershell
$catalogId = [Guid]::Parse((Read-Host 'Catalog route UUID'))
$catalogUri = 'http://127.0.0.1:4000/gateway/' + $catalogId.ToString()
$privateKey = Read-Host 'Privately stored Catalog key' -AsSecureString
$keyBuffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($privateKey)
try {
    $catalogHeaders = @{ 'X-API-Key' = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyBuffer) }
    function Invoke-CatalogProbe {
        try {
            $reply = Invoke-WebRequest -UseBasicParsing -Uri $catalogUri -Headers $catalogHeaders
            $status = [int]$reply.StatusCode
            $metadata = $reply.Headers
        } catch {
            if (-not $_.Exception.Response) { throw 'Gateway unreachable. Check the local API.' }
            $status = [int]$_.Exception.Response.StatusCode
            $metadata = $_.Exception.Response.Headers
        }
        [pscustomobject]@{
            Status = $status
            Limit = $metadata['RateLimit-Limit']
            Remaining = $metadata['RateLimit-Remaining']
            ResetSeconds = $metadata['RateLimit-Reset']
            RetryAfter = $metadata['Retry-After']
        }
    }
    $warmup = Invoke-CatalogProbe
    if ($warmup.Status -notin @(200,429)) { throw 'Catalog probe failed. Check route/key state and service connectivity.' }
    Start-Sleep -Seconds ([int]$warmup.ResetSeconds + 1)
    $results = @(1..6 | ForEach-Object { Invoke-CatalogProbe })
    $results | Format-Table
    Start-Sleep -Seconds ([int]$results[-1].ResetSeconds + 1)
    Invoke-CatalogProbe | Format-Table
} finally {
    if ($catalogHeaders) { $catalogHeaders.Clear() }
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyBuffer)
    $privateKey.Dispose()
    Remove-Variable catalogHeaders, privateKey, keyBuffer -ErrorAction SilentlyContinue
    Remove-Item Function:\Invoke-CatalogProbe -ErrorAction SilentlyContinue
}
```

Expected: five HTTP 200 responses with Remaining 4,3,2,1,0, then HTTP 429 with Remaining 0 and matching Reset/Retry-After. After the final wait, HTTP 200 with Remaining 4. Another key for Catalog has its own five slots. Concurrent callers sharing your key consume the same allowance, so close other testers. Missing/invalid keys return 401 without consuming valid-key quotas. Managed strings cannot be guaranteed zeroed, but the script clears header references and the unmanaged buffer and never passes secrets in process arguments or URLs.

For 429 wait Retry-After rather than retrying in a loop. For 503 run `npm.cmd run test:services` and check Redis connectivity privately; do not flush Redis or weaken fail-closed behavior. Existing pg TLS-mode warning is unchanged. Study Redis Lua atomicity, fixed-window boundary bursts, TTL/absolute expiry, Redis server time, and fail-closed admission. No migration command is needed. Browser checks and this live Catalog sequence remain manual; real Redis concurrency/independence/expiry is exercised by test:services with isolated short test windows (production always uses 60 seconds).

### Phase 7 exact manual testing

1. Run the following from the repository root (the migration record below states what already ran in this task):

```powershell
npm.cmd run db:generate
npm.cmd run db:migrate:deploy
npm.cmd run dev
```

2. Sign in at http://localhost:3000/overview. Choose Last hour and note the displayed recorded total and refreshed-at timestamp. Before new gateway requests, a fresh deployment can correctly show an empty chart; requests from previous phases cannot be recovered. Infrastructure status remains below analytics.
3. Confirm your existing Catalog route is enabled, GET, configured /products, limit 5/minute. Copy its UUID from Routes. The following script waits for a fresh allowance, sends six real requests, and prints only status/request IDs. Do not enable PowerShell tracing or print the header variable. Modify port only if API_PORT differs.

```powershell
$catalogRoute = [Guid]::Parse((Read-Host 'Existing Catalog route UUID'))
$catalogEndpoint = 'http://127.0.0.1:4000/gateway/' + $catalogRoute.ToString()
$analyticsKey = Read-Host 'Privately stored Catalog key' -AsSecureString
$analyticsBuffer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($analyticsKey)
try {
    $analyticsHeaders = @{ 'X-API-Key' = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($analyticsBuffer) }
    Start-Sleep -Seconds 61
    1..6 | ForEach-Object {
        try {
            $reply = Invoke-WebRequest -UseBasicParsing -Uri $catalogEndpoint -Headers $analyticsHeaders
            [pscustomobject]@{ Status = [int]$reply.StatusCode; RequestId = $reply.Headers['X-Request-Id'] }
        } catch {
            if ($_.Exception.Response) {
                [pscustomobject]@{ Status = [int]$_.Exception.Response.StatusCode; RequestId = $_.Exception.Response.Headers['X-Request-Id'] }
            } else { 'Gateway unreachable; check the local API.' }
        }
    }
} finally {
    if ($analyticsHeaders) { $analyticsHeaders.Clear() }
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($analyticsBuffer)
    $analyticsKey.Dispose()
    Remove-Variable analyticsHeaders, analyticsKey, analyticsBuffer -ErrorAction SilentlyContinue
}
```

4. Without other callers sharing the key, expect five 200s then one 429. Wait two seconds, refresh analytics, and match the request IDs in Recent requests. With no recording gaps, that batch adds six total/completed records, five successes, and one rate-limited/client-error response; its standalone success rate is 83.3%. Existing traffic contributes to the selected range. If writing was interrupted/dropped, the panel reports known unconfirmed writes and the persisted counts can be lower; do not treat this telemetry as billing/lossless audit data.
5. Select Last 24 hours and Last 7 days. Totals should include the same events when the time window contains them. Expand exact traffic counts and compare their sum with Recorded requests; distribution counts should sum to total, with interrupted requests separated. Per-route rows include archived history and are limited to the top 100; recent metadata is limited to 20 records in the selected range.
6. To test an upstream 5xx/timeout without changing Catalog, create separate routes for /status/503 and /delay/10000 (timeout 1000ms), issue private route keys, then repeat the masked-key request with those IDs/keys. Expect HTTP 503 completed transport and 504 timeout respectively. Partial-stream failures are covered by controlled socket tests, and are not rewritten into statuses that were never sent. Do not publish keys, URLs containing secrets, or screenshots of reveals.
7. Open another account in a separate private browser. Its Overview must omit the first owner's records. In that authenticated page's console, fetch('/api/v1/analytics?range=1h&routeId=FIRST_OWNERS_ROUTE_UUID').then(r => console.log(r.status)); should return 404. An unauthenticated /api/v1/analytics returns 401. Supply only route UUIDs in this test, never a raw key.
8. Stop the local API and refresh analytics: expect a recoverable error, labelled stale retained data for the same range, and no fabricated zero KPIs. Restart and retry. Do not disrupt Neon/Upstash deliberately; automated tests inject telemetry failure and database errors. A pending insert may appear after another refresh. Recording warnings persist for the process lifetime and cannot establish coverage before startup.
9. Check at 360/768/1440 CSS pixels and 200% zoom, keyboard focus/labels, mobile menu, time selection, manual refresh, chart exact-value disclosure, local table scrolling, contrast/reduced motion, and browser console/hydration. Browser/manual Phase 7 checks are unrun unless TASKS.md records otherwise.

For ANALYTICS_UNAVAILABLE/503, run test:services and confirm the new migration is applied; do not replace real query errors with empty arrays. Null average latency/success rate is expected with no completed samples. A preserved 200 labelled interrupted is excluded from latency/success denominators. No automatic retention or old-traffic backfill exists. Study SQL FILTER aggregates, composite ownership FKs, monotonic versus wall clocks, finalizing streams once, bounded asynchronous work, and empty/stale telemetry semantics.
