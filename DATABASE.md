# GateFlow — Database and Redis design

## Phase 10 — deployment budgets (supersedes older ingress omissions)

No PostgreSQL schema change. Existing atomic INCR/expiry guard also uses `gf:deployment:v1:<scope>:<SHA256(identifier)>`: global gateway scopes `gateway-minute` (120/60,000 ms) and `gateway-day` (2,000/86,400,000 ms), identifier `all`; route scopes `route-minute` (60/60,000 ms) and `route-day` (1,000/86,400,000 ms), identifier validated route UUID. Counters include denied attempts, expire from first attempt, and fail closed on timeout/malformed results. Shared global guards run before allocating route counters or querying PostgreSQL. Scope is separate from unchanged per-key fixed UTC windows and auth counters. Global/route checks consume attempt budget without a refund if later checks fail. Pre-lookup rejections have no owner context and are excluded from RequestEvent; analytics null/zero populations otherwise remain unchanged. See [RENDER.md](RENDER.md) for traffic/storage budgets, least-privilege roles and migration procedures.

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

Status: revised initial data plan, 2026-11-16. [ARCHITECTURE.md](ARCHITECTURE.md) defines runtime behavior; [PRD.md](PRD.md) defines acceptance criteria.

Phase 4 current schema: ApiRoute and ApiKey added by 20261116000200_routes_and_keys. User/Session remain unchanged. Route path (varchar 200) is an approved service path inside the immutable planned UUID namespace. A SQL partial unique index enforces (owner_id,path) where archived_at IS NULL, including disabled routes; archived paths can be reused with a new ID. The SQL migration adds path/name/method/bounds/archive checks and composite key/route ownership FK. Prisma's generated schema SQL was compared with the manual migration; the SQL file deliberately adds stricter checks and partial uniqueness. No UpstreamService table/synchronization or quotas are required in this reduced phase. Keys store only SHA-256 hashes/prefixes, names, expiry and revocation. Safe reads omit owner/hash. Archive and issuance use the same owned row lock; archive updates route plus keys transactionally. Expired/revoked/archived history is retained; no reset/cleanup job. Migration execution evidence is in TASKS.md. Automated tests never use the development DATABASE_URL; optional real tests require an explicitly named isolated test DB and random test schema.

Phase 3 checkpoint: existing User/Session schema and baseline migration are reused unchanged on Neon. Auth handlers now persist versioned scrypt password hashes and SHA-256 session-token digests, with 24-hour expiry and owner-scoped revocation. No migration, cloud test-account insertion, database reset, or destructive cleanup was run in this phase. Expired/revoked rows remain until separately authorized cleanup. Automated auth lifecycle tests use isolated store doubles; the real service check only reads the migrated User table. Upstash auth guards use digest keys per scope and atomic Lua increment/expiry; test counters use a separate unique expiring namespace and targeted deletion. This checkpoint supersedes the older statement that auth handlers arrive next.

## Reduced initial scope

Start with User/Session schema and a reviewed baseline migration in the foundation; auth handlers arrive next. Add ApiRoute/ApiKey/RequestEvent when their features are implemented. Keep the upstream catalog in server-only configuration initially; UpstreamService/UpstreamHealth tables and synchronization are deferred. Preserve ownership foreign keys and key/session hashes.

Replace advanced event batching with simple bounded-time inserts. Defer automatic cleanup, complex quotas/row-lock count enforcement, health history, p95, and advanced bucket analytics. Basic counts/mean/5xx ratio still use real records and the response-population definitions below. Manual local data cleanup will be documented when request records exist; do not promise automatic seven-day retention. Redis remains real and atomic; no in-memory replacement is permitted. The detailed future schema below is a reference, not a requirement to create all tables now.

## 1. Storage responsibilities

PostgreSQL is the source of truth for accounts, sessions, route configuration, API-key digests, recorded gateway events, and latest health results. Redis stores short-lived atomic admission counters only. Losing Redis counters does not delete configuration; it can reset the active allowance. No auth or route cache is planned, so committed revocation is visible to subsequent admissions.

Use UUID primary keys for domain entities, timestamptz timestamps in UTC, snake_case SQL names via Prisma mappings, and camelCase TypeScript fields. Serialize UUIDs/timestamps as strings. Never serialize a full Prisma entity to the client: use explicit safe DTO projections.

## 2. Relationships

```mermaid
erDiagram
    USER ||--o{ SESSION : has
    USER ||--o{ API_ROUTE : owns
    UPSTREAM_SERVICE ||--o{ API_ROUTE : selected_by
    UPSTREAM_SERVICE ||--o| UPSTREAM_HEALTH : has_latest
    API_ROUTE ||--o{ API_KEY : authorizes
    API_ROUTE ||--o{ REQUEST_EVENT : records
    API_KEY o|--o{ REQUEST_EVENT : identifies_when_valid

    USER {
        uuid id PK
        text email UK
        text password_hash
        timestamptz created_at
    }
    SESSION {
        uuid id PK
        uuid user_id FK
        char64 token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
    UPSTREAM_SERVICE {
        text id PK
        text display_name
        boolean enabled
        text config_version
    }
    API_ROUTE {
        uuid id PK
        uuid owner_id FK
        text upstream_service_id FK
        text name
        text_array methods
        integer rate_limit_per_minute
        integer timeout_ms
        boolean enabled
        timestamptz archived_at
    }
    API_KEY {
        uuid id PK
        uuid owner_id FK
        uuid route_id FK
        char64 key_hash UK
        text display_prefix
        timestamptz expires_at
        timestamptz revoked_at
    }
    REQUEST_EVENT {
        uuid id PK
        uuid owner_id FK
        uuid route_id FK
        uuid api_key_id FK
        timestamptz started_at
        timestamptz finished_at
        integer http_status
        boolean response_completed
        float duration_ms
        text outcome
    }
    UPSTREAM_HEALTH {
        text service_id PK,FK
        text config_version
        text status
        timestamptz checked_at
        float duration_ms
    }
```

The diagram is conceptual. Composite foreign keys described below enforce that denormalized owner/route/key values cannot disagree. Nullable API-key attribution means invalid credentials are never saved as identifiers.

## 3. Tables and fields

### User → users

| Field | SQL type / rule | Purpose |
| --- | --- | --- |
| id | uuid, PK | Stable account identifier |
| email | varchar(254), unique, not null | Trimmed/lowercased application convention; no provider-specific dot/plus rewriting |
| passwordHash | text, not null | Versioned scrypt parameters, random salt, and derived hash; never plaintext |
| displayName | varchar(80), nullable | Optional dashboard identity |
| createdAt / updatedAt | timestamptz, not null | Creation/update timestamps |

Enforce canonical email at the database boundary with a CHECK that it equals lower(trim(email)); the application also performs syntax/length validation. This prevents case-variant duplicates through normal writes. Account deletion is not an MVP API. Operator password reset updates the hash and revokes sessions in one transaction; do not ship a default admin password.

### Session → sessions

| Field | SQL type / rule | Purpose |
| --- | --- | --- |
| id | uuid, PK | Internal row identifier, not the bearer token |
| userId | uuid, FK users.id, not null | Authenticated account |
| tokenHash | char(64), unique, not null | Lowercase hex SHA-256 of 32 random token bytes |
| createdAt | timestamptz, not null | Session issuance |
| expiresAt | timestamptz, not null | Absolute 24-hour expiry |
| revokedAt | timestamptz, nullable | Logout/operator revocation |

Require expiresAt > createdAt. Authentication requires tokenHash match, revokedAt IS NULL, and expiresAt > now. Hash uniqueness provides fast point lookup; do not persist raw tokens, IP addresses, or user-agent strings. Purge expired/revoked sessions after a short cleanup grace period (24 hours). Sessions have no sliding writes per request.

### UpstreamService → upstream_services

| Field | SQL type / rule | Purpose |
| --- | --- | --- |
| id | varchar(64), PK | Stable operator-defined slug, e.g. `sample-catalog` |
| displayName | varchar(100), not null | Safe service label |
| description | varchar(240), nullable | Explains sample data and supported behavior |
| enabled | boolean, default false | Operator controls new and existing route availability |
| configVersion | varchar(64), not null | Fingerprint of non-secret destination policy; invalidates old health observations |
| createdAt / updatedAt | timestamptz, not null | Catalog synchronization timestamps |

This table is a synchronized catalog projection, not a user-editable URL registry. Actual scheme/host/port/base path, approved address ranges, health path, and method policy live in server-only operator configuration. GET /upstreams derives safe allowed methods/path guidance from that configuration. On startup, sync configured IDs and disable missing IDs rather than deleting rows. Startup/readiness fails if the catalog is invalid or cannot synchronize. An unknown/missing runtime entry fails closed even if a stale DB row says enabled.

### ApiRoute → api_routes

| Field | SQL type / rule | Purpose |
| --- | --- | --- |
| id | uuid, PK | Immutable gateway namespace `/gateway/{id}/...` |
| ownerId | uuid, FK users.id, not null | Sole owner |
| upstreamServiceId | varchar(64), FK upstream_services.id, not null | Approved destination |
| name | varchar(80), not null | Human label; need not be globally unique |
| path | varchar(200), not null | Approved service path; plain segments; unique per owner among non-archived routes |
| description | varchar(240), nullable | Optional context |
| methods | text[], not null | Nonempty unique subset of approved methods |
| rateLimitPerMinute | integer, default 60, CHECK 1–120 | Per-key limit inherited by every key on this route |
| timeoutMs | integer, default 5000, CHECK 1000–10000 | Total request budget |
| enabled | boolean, default true | New-admission switch |
| archivedAt | timestamptz, nullable | Soft deletion; archive implies disabled |
| createdAt / updatedAt | timestamptz, not null | Audit timestamps for configuration |

Unique (id, ownerId) supports ownership-preserving composite foreign keys. CHECK methods is a nonempty subset of GET/HEAD/POST/PUT/PATCH/DELETE; Zod deduplicates/rejects duplicates and enforces the selected service's method policy. CHECK archivedAt IS NULL OR enabled = false. No editable host, prefix regex, forwarded secret, or arbitrary upstream URL field exists.

Allow at most 10 non-archived routes per owner. Serialize create operations by locking the owner row while checking the count/inserting. Quotas are transaction rules, not a race-prone count-before-write. Editing upstream selection revalidates all methods. Route ID, owner ID, and creation time are immutable.

### ApiKey → api_keys

| Field | SQL type / rule | Purpose |
| --- | --- | --- |
| id | uuid, PK | Safe key record identifier |
| ownerId | uuid, not null | Must match route owner |
| routeId | uuid, not null | Exactly one authorized route |
| name | varchar(80), not null | Human-readable purpose |
| keyHash | char(64), unique, not null | SHA-256 digest of full canonical key string |
| displayPrefix | varchar(24), not null | Small non-secret prefix for identification; never enough to authenticate |
| createdAt | timestamptz, not null | Issuance time |
| expiresAt | timestamptz, not null | Default 30 days; configurable 1–90 days |
| revokedAt | timestamptz, nullable | Permanent revocation marker |

Composite FK (routeId, ownerId) references api_routes(id, ownerId). Unique (id, routeId, ownerId) supports safe attribution from events. CHECK expiresAt > createdAt. No reversible key ciphertext, key suffix sufficient to reconstruct a key, or independently editable key rate limit.

Allow at most five currently unrevoked/unexpired keys per route. Serialize key issuance against the route row, verify its owner and non-archived state, check count, and insert. Route archive locks the same row, disables/archives it, and revokes its unrevoked keys transactionally. Revocation is idempotent. Revoked records remain for historical attribution; do not hard-delete in the MVP. Future bounded cleanup can remove unreferenced expired metadata.

Do not update lastUsedAt on every request. Derive recent observed usage from retained events if needed and label it 'last observed in retained logs'; durable lifetime last-used information is deferred.

### RequestEvent → request_events

| Field | SQL type / rule | Purpose |
| --- | --- | --- |
| id | uuid, PK | Server-generated request ID; same ID returned to client; retry deduplication key |
| ownerId / routeId | uuid, not null | Composite FK to route ownership |
| apiKeyId | uuid, nullable | Set only after successful credential verification |
| source | enum `gateway`, default gateway | Actual gateway requests only; no production seed source |
| method | varchar(16), not null | Validated method label; unexpected tokens use a safe bounded category |
| routeLabel | varchar(128), not null | Configured label snapshot, e.g. `Catalog`; never raw request path |
| startedAt / finishedAt | timestamptz, not null | Wall-clock timestamps of receipt/terminal event |
| durationMs | double precision, not null, CHECK >=0 | Monotonic elapsed time; wall-clock adjustments do not define duration |
| httpStatus | smallint, nullable, CHECK 100–599 | Actual committed response status, or null if none was sent |
| upstreamStatus | smallint, nullable, CHECK 100–599 | Original upstream status if received |
| responseCompleted | boolean, not null | Whether the downstream response finished successfully at the HTTP transport layer |
| outcome | enum, not null | `completed`, `rejected`, `timeout`, `upstream_error`, `client_aborted`, `request_too_large`, `response_too_large`, `dependency_unavailable` |
| errorCode | varchar(64), nullable | Allowlisted application category, never raw exception text |
| requestBytes / responseBytes | bigint, nullable, CHECK >=0 | Observed forwarded byte counts; partial counts allowed on interrupted streams |
| recordedAt | timestamptz, not null, default now | Event insertion time for lag/freshness diagnostics |

An upstream HTTP 500 can have outcome=completed because transport completed; its HTTP status still counts as a server error. A timeout after a partial HTTP 200 has responseCompleted=false and outcome=timeout; never rewrite its history as an HTTP 504 that was not sent. CHECK responseCompleted implies httpStatus is not null. Do not require finishedAt >= startedAt at the SQL level: clock corrections can occur; monotonic duration is authoritative.

Composite FK (routeId, ownerId) references api_routes(id, ownerId). When apiKeyId is non-null, composite FK (apiKeyId, routeId, ownerId) references api_keys(id, routeId, ownerId). Enforce optional composite relation semantics carefully in Prisma/migration SQL. Known-route unauthenticated requests have a null apiKeyId; unknown routes and pre-admission ingress rejections are not inserted here.

Do not persist headers, cookies, body snippets, query strings, full URLs, IPs, user agents, raw key prefixes submitted by callers, or dynamic path suffixes. This deliberate omission limits debugging depth and reduces accidental secret/PII retention. API serialization converts bigint byte counts to safe strings if included.

### UpstreamHealth → upstream_health

| Field | SQL type / rule | Purpose |
| --- | --- | --- |
| serviceId | varchar(64), PK/FK upstream_services.id | One latest observation per service |
| configVersion | varchar(64), not null | Catalog version actually probed |
| status | enum `healthy`, `unhealthy`, `unknown`, not null | Recorded probe state |
| checkedAt | timestamptz, nullable | Time the check completed |
| durationMs | double precision, nullable, CHECK >=0 | Check latency |
| httpStatus | smallint, nullable | Response status if received |
| errorCode | varchar(64), nullable | Safe timeout/connection/policy category |
| updatedAt | timestamptz, not null | Last update |

No row, a version mismatch, or checkedAt older than 90 seconds is presented as unknown/stale regardless of stored status. Health is shared by service but visible only through services selected by the current user's non-archived routes. Do not expose a global list of other users' routes. No historical probes or uptime percentage in the MVP.

## 4. Indexes and query plans

| Table | Index | Query it supports |
| --- | --- | --- |
| users | UNIQUE(email) | Login/duplicate account check |
| sessions | UNIQUE(token_hash) | Session validation |
| sessions | (user_id), (expires_at), partial (revoked_at) WHERE revoked_at IS NOT NULL | Revoke-all and bounded cleanup |
| upstream_services | PK(id) | Catalog lookup; no extra index initially |
| api_routes | UNIQUE(id, owner_id) | Composite FK and ownership lookup |
| api_routes | (owner_id, created_at DESC, id DESC) | Owner's route list |
| api_routes | (upstream_service_id) | Catalog-disable checks and health association |
| api_keys | UNIQUE(key_hash) | Gateway credential lookup |
| api_keys | UNIQUE(id, route_id, owner_id) | Composite event attribution FK |
| api_keys | (owner_id, created_at DESC, id DESC), (route_id, created_at DESC) | Key list, route issuance/revocation |
| request_events | (owner_id, started_at DESC, id DESC) | Tenant log cursor/time filtering and aggregate range |
| request_events | (owner_id, route_id, started_at DESC, id DESC) | Route-specific logs/analytics |
| request_events | (started_at) | Time-based retention batches |
| request_events | (api_key_id, started_at DESC) WHERE api_key_id IS NOT NULL | Key filter and retained last observation |
| upstream_health | PK(service_id) | Latest health lookup |

PostgreSQL does not automatically create indexes for every foreign key. Add only the indexes justified above; verify EXPLAIN (ANALYZE, BUFFERS) using a disposable test dataset. An extra (owner_id, http_status, started_at) index is deferred until status filtering is demonstrably slow. No partitions/materialized views in the MVP.

Use stable log cursors containing (startedAt, id), validated as data; order by both descending. Include owner and requested filters in every query, and use `< (cursorTime, cursorId)` semantics for the next page. Limit to 100. Parameterize all values, including dates, status filters, and bucket parameters; allowlist SQL identifiers/interval choices. Never interpolate an arbitrary sort key into raw SQL.

## 5. Analytics definitions

All values derive from retained gateway events whose owner matches the session and whose startedAt lies in [from, to). The optional route filter must also be owned. Windows default to the last 24 hours, with maximum seven days. Buckets use UTC boundaries; UI displays the chosen timezone explicitly.

| Metric | Definition |
| --- | --- |
| Recorded requests | COUNT(*) of selected events, including known-route rejects and interrupted requests |
| Completed responses | COUNT where responseCompleted=true |
| HTTP 5xx errors | COUNT where responseCompleted=true AND httpStatus BETWEEN 500 AND 599 |
| Error rate | 100 × HTTP 5xx errors / completed responses; null when denominator=0 |
| 4xx / 429 | Separate completed-response counts; not added to the 5xx error-rate numerator |
| Mean duration | AVG(durationMs) for responseCompleted=true; null without samples |
| p95 duration | percentile_cont(0.95) within ordered durationMs for the same completed-response population; null without samples |
| Interrupted requests | COUNT where responseCompleted=false; show outcome breakdown separately |
| Requests per bucket | COUNT(*) grouped by fixed bucket; genuine empty buckets are zero |
| Status distribution | Completed response status classes; interrupted requests have a separate category |

Duration includes gateway admission and upstream time; it is neither upstream-only latency nor a performance benchmark. Show sample count; a p95 from very few samples is not a reliability statement. Show known recording degradation, last refresh, and retention boundary. Requests dropped before persistence cannot be counted accurately after a crash; never claim chart completeness.

Initial telemetry queue: 1,000 events, 100-event batches, one-second flush, at most three attempts per batch within a bounded retry budget. Insert with unique-ID conflict handling to prevent duplicates if a commit acknowledgment is lost. Do not let the retry path grow a second unbounded queue. Queue age/drop/flush counters are process-local operational state, not a replacement ledger.

## 6. Redis keys and expiry

Namespace: `gf:{environment}:...`; tests add a unique run ID. The braces below are illustrative placeholders except the explicitly documented Redis hash tag. Never store credentials or full IPs in Redis keys.

| Pattern | Value / TTL | Purpose |
| --- | --- | --- |
| `gf:<env>:rl:{route:<routeId>}:key:<keyId>` | Hash {windowStartMs, count}; expire at window end plus 1 second | Per-key admission count |
| `gf:<env>:rl:{route:<routeId>}:total` | Same shape/expiry | Route-wide admitted-request safety cap |
| `gf:<env>:ingress:<ipDigest>` | Fixed-window count/state; 61-second maximum live window | Gateway pre-auth abuse guard |
| `gf:<env>:auth:ip:<ipDigest>` | Fixed-window count/state; 10-minute window + 1 second | Initial 20 login/register attempts per 10 minutes per IP |
| `gf:<env>:auth:account:<emailDigest>` | Fixed-window count/state; 10-minute window + 1 second | Initial 10 login attempts per 10 minutes per normalized account |
| `gf:<env>:management:<userId>` | Fixed-window count/state; 61-second maximum live window | Initial 120 authenticated management requests/minute |

For route admission, literal Redis hash tag `{route:<routeId>}` puts the two keys in one slot if a future cluster is used. This does not imply cluster support today. IP/email identifiers are HMAC-SHA256 with an environment-specific secret and UTC date included in the input; do not use reversible strings or unsalted hashes for these low-entropy identifiers. A midnight digest change resets the corresponding guard; acceptable for the demonstration, not a strict rolling quota.

### Atomic gateway admission algorithm

One short Lua script accepts the two keys and validated limits:

1. Read Redis TIME, compute the 60-second window start/end.
2. Read key and route state; treat state from a previous window as count zero.
3. If either count is at its limit, return denied, the limiting dimension, remaining=0, and the current window's reset time. Do not increment admitted counts on denial.
4. Otherwise increment both counts and set both expirations to the window end plus one second, atomically.
5. Return allowed, the effective remaining allowance, and reset time. Construct Retry-After from this same clock on rejection.

The ingress guard and login guards count attempts, not successes. Separate IP/account scripts may conservatively consume one budget when another rejects; every individual counter/update/expiry must still be atomic. Do not implement cross-slot multi-key assumptions for authentication guards.

Use EVALSHA with bounded EVAL fallback after NOSCRIPT, including after Redis restart. The script is short and does not scan arbitrary keys. Handle Redis unavailable, timeouts, and memory errors as failed admission (503). Configure a finite Redis command timeout and `noeviction` with an operator memory budget; eviction silently forgetting counters would weaken enforcement. Do not log Redis URLs or auth secrets.

Use consistent headers: Limit is the currently constraining policy limit, Remaining is the minimum remaining allowance across key/route policies, Reset is seconds until reset, and Retry-After is the same rounded-up seconds on a 429. Document these fields as GateFlow's contract rather than claiming conformance to an unverified evolving header standard.

Concurrency tests must use real Redis and verify boundary expiry, no more than L admissions among simultaneous requests, two keys sharing the route cap, mid-window policy changes, restart/NOSCRIPT handling, and fail-closed behavior. Lowering a limit uses existing counts immediately; increasing it adds allowance. Revoking a key needs no Redis deletion: PostgreSQL rejects it before its counter is consulted.

## 7. Migrations, retention, and operational safety

Create versioned Prisma migrations after approval; add explicit SQL for CHECK constraints, partial indexes, and composite relations if Prisma cannot express the required semantics. Review generated SQL. Use migrate dev only against a disposable local development database; use migrate deploy in CI/deployment. Never use db push as the shared/deployed schema workflow and never reset a populated database without explicit authorization.

Use restrict/no-action delete behavior for route/key/event relationships; archive/revoke is the normal lifecycle. User deletion is deferred so it cannot accidentally cascade away observability history. Internal cleanup deletes events older than seven days by startedAt in bounded batches, then expired/revoked sessions under their cleanup policy. No blanket FLUSHDB/FLUSHALL or unbounded DELETE in shared environments.

Seed the trusted-service projection and optional explicitly requested demo account/configuration only. Secrets must be generated/provided outside tracked seed source. Test suites may insert synthetic event fixtures into uniquely isolated databases/namespaces. Local examples never seed dashboard traffic.

Capacity planning starts with measurement: retained events = admitted/rejected recorded events per day × 7; disk includes row overhead plus all indexes. Rate caps are not a storage-size estimate. Start with indexed raw events and monitor row counts/table size; lower retention/operator traffic ceilings before adding partitions or an analytics service.

PostgreSQL volumes must survive container recreation. Before hosted use, document and test a backup/restore against a separate database and restrict DB/Redis network access. Redis persistence is optional for transient limits; losing/restarting it resets allowances. This is acceptable only as a documented portfolio limitation.

## Phase 5 current checkpoint (supersedes earlier phase scope)

The current user task is Secure Reverse Proxy Engine, stopping before gateway rate limiting/analytics. Existing UUID route namespace maps the bare gateway endpoint to the stored service path; optional plain suffix is appended then revalidated. Native Node HTTP streams enforce 1 MiB upload/2 MiB response caps, absolute deadlines, cancellation, response/media/redirect policy, and minimal allowlisted headers. X-API-Key only; live DB validation of digest, expiry, revocation, route/owner binding, and route state. No positive cache or sample bypass. Exact literal sample loopback target only; external hostnames/HTTPS catalog expansion requires a later reviewed policy. Startup rejects non-loopback API_HOST. Direct API gateway URLs are shown in Routes; no Next rewrite. No migration/dependency change. Existing manual numeric fixes preserved. Gateway rate settings are saved but not enforced; public exposure forbidden until limits exist. See README Phase 5 for exact private-key PowerShell testing and limitations.
