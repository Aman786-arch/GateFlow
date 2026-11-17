# GateFlow — Product requirements

## Hosted registration correction

The user's current decision permits production signup with explicit `REGISTRATION_ENABLED=true`; production false/absent remains disabled. Homepage Get started must open `/register` in production, and login must reflect the runtime flag. Existing security checks and isolation remain required. This supersedes the earlier mandatory-disabled production signup requirement. No deployment configuration change or publishing is part of this fix.

## Phase 10 — secure Render preparation

Prepare, without publishing, one free Node web service using existing Neon/Upstash, hosted Node 22.23.5, provider HTTPS hostname and a 512 MB target. Preserve UI and existing ownership, key, gateway and analytics behavior. Add supervised lifecycle, public ingress to private listeners, direct streaming Express routing, pre-auth/global/route traffic budgets, concurrency controls, validated public HTTPS gateway examples, protected probes and disabled production signup. Operator-only demo access replaces signup links when hosted. The deployment-wide route ceiling can reject requests before the per-key policy; return 429/Retry-After honestly. Pre-auth rejects do not appear in owner analytics. Hosting acceptance, memory/load measurement and actual HTTPS cookie tests remain release gates. Exact setup/rollback and known limits: [RENDER.md](RENDER.md). No paid infrastructure, OS/runtime install, credential exposure, automatic commit or public deployment is authorized.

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

Status: Phase 4 route/key management implemented; verification details and limitations in [TASKS.md](TASKS.md). Revised 2026-11-16.

Current assignment: route and API-key management only, preserving the user-verified Phase 3 auth journey. Routes select a trusted service ID and approved service path, methods, rate limit, timeout, and enabled state. Keep the UUID namespace /gateway/{routeId}; configured paths are not public aliases. Duplicate non-archived paths are rejected per owner, including disabled routes. Delete archives and revokes route keys atomically, retaining history. Keys are route-bound, hashed, reveal once, expiring, and revocable. OWN-01 route/key HTTP cases are covered with isolated stores; real SQL/locking checks require a separately named test database. No reverse proxy or analytics is included, and no claim is made that saved keys/limits enforce gateway traffic yet. Browser/device checks remain manual.

## Approved initial scope (supersedes the expanded plan below)

Target: 8–12 focused hours for the entire portfolio MVP, with no completion guarantee. Keep authentication/protected dashboard, ownership, route management, hashed/revocable route keys, trusted reverse proxy, atomic Redis rate limiting, sanitized request records, basic actual-traffic counts/error rate/mean duration, tester, responsive UI, meaningful tests, and reproducible local setup. Keep SSRF/destination controls, credential security, validation, byte limits, and timeouts.

Defer HEALTH-01, advanced/p95 analytics, durable/batched telemetry, automatic retention jobs, transaction-based resource quotas, and production/hosting infrastructure. LOG-02 becomes a simple bounded-time insert with visible recording failures; no five-second batching promise. ANALYTICS requires counts, mean duration, and error rate from real records; advanced charts/time buckets are optional. Retention is manual for the local MVP; never label it automatic or claim a seven-day storage guarantee. Basic dependency liveness/readiness is part of the foundation, distinct from deferred scheduled upstream monitoring.

The current assignment adds route/key management to the verified authentication foundation. Expanded gateway journeys remain guidance for later features; deferred items and older 80–130 hour estimates below are not initial release gates. No paid/public deployment or system installation is authorized.

Related documents: [architecture](ARCHITECTURE.md), [data model](DATABASE.md), [design system](DESIGN.md), [agent instructions](AGENTS.md), [implementation roadmap](TASKS.md).

## 1. Purpose and audience

GateFlow is a personal engineering portfolio project: a working API gateway and management dashboard inspired by Kong, AWS API Gateway, and Apigee. A developer should be able to configure a route to an approved service, issue a credential, send real traffic, enforce limits, and inspect what happened.

The primary user is an individual developer learning gateway concepts. A portfolio reviewer is the secondary user. The operator is the project owner who configures trusted upstream services and runs the application. There are no organizations, shared workspaces, or roles in the MVP; every developer owns their own routes and keys.

Success means a reproducible, tested end-to-end demonstration and an understandable codebase. It does not mean feature parity with established gateways, internet-scale capacity, or verified production security.

## 2. Product boundaries

### Essential MVP

| ID | Capability | Required behavior |
| --- | --- | --- |
| AUTH | Authentication | Local account registration, login, logout, current-user lookup, expiring sessions, and protected dashboard/API. Public demo registration disabled by default. |
| ROUTE | Route management | Create, list, view, edit, enable/disable, and archive owned routes. Select an operator-approved service, allowed methods, timeout, and rate limit. |
| KEY | API keys | Generate a high-entropy key for exactly one owned route, reveal once, list safe metadata, expire, and revoke. Store only its hash and display prefix. |
| PROXY | Reverse proxy | Forward supported HTTP requests to the selected trusted service, preserving permitted path/query/body/status semantics. All routes require API keys. |
| LIMIT | Rate limiting | Atomic Redis fixed-window limit per route/key, plus a route-wide safety ceiling and an ingress abuse guard. Return 429 and Retry-After. |
| LOG | Request records | Record sanitized request metadata, duration, result, and request ID. Filter and paginate records belonging to the current user. |
| ANALYTICS | Traffic monitoring | Compute request counts, status distribution, mean/p95 duration, and 5xx error rate from stored gateway events. |
| HEALTH | Upstream health | Periodically check operator-configured health endpoints and display latest result, latency, and freshness. |
| ERROR | Resilience | Bounded requests, explicit timeouts, cancellation, structured errors, and defined dependency failure behavior. |
| TESTER | API testing | Send actual requests through the gateway with a user-supplied route key; show response status, time, safe headers, and bounded response text. |
| UI | Dashboard | Responsive dark-first interface with accessible forms, navigation, data states, and useful error recovery. |
| DELIVERY | Reproducibility | Migrations, local Compose environment, useful automated tests, CI, setup instructions, and a documented demonstration. |

### Explicitly outside the MVP

- Teams, RBAC, billing, subscriptions, customer quotas, usage metering for money, and SaaS signup workflows.
- OAuth/OIDC, social login, MFA, email verification, and self-service password recovery. Local/operator reset instructions come before any public account rollout.
- Arbitrary upstream URLs, customer credentials forwarded to upstreams, public unauthenticated routes, custom domains, vanity route prefixes, and regex routing.
- WebSockets, SSE, gRPC, multipart uploads, binary downloads, large payloads, and arbitrary browser-origin API consumption.
- Retries, circuit breakers, load balancing, weighted traffic, caching, transformations, and plugins.
- Kubernetes, independently deployed control/data planes, multi-region operation, distributed tracing, queues, and external analytics stores.
- Durable audit/compliance logs, guaranteed lossless telemetry, alert delivery, long-term health history, and uptime/SLA claims.

These are future candidates, not hidden requirements for MVP completion.

## 3. User journeys

### Journey A: first successful request

1. In local development, register and sign in. In a hosted demonstration, use an operator-provisioned account; do not publish a reusable privileged password.
2. See an empty Overview explaining that charts populate after requests reach the gateway.
3. Create a route named `Catalog` using a trusted sample service. The generated endpoint is `/gateway/{routeId}/...`.
4. Select GET and a rate limit; accept the default timeout. The interface explains each setting.
5. Generate a route-specific key, copy it from the one-time reveal, and store it outside GateFlow if needed.
6. Open the tester, supply the key, and request a supported relative path.
7. See the actual response, then find its request ID in logs and its contribution in analytics.

### Journey B: control and revoke access

1. Create a key with a five-requests-per-minute limit inherited from its route.
2. Send requests until the gateway rejects additional requests with 429.
3. Inspect the rate-limit reset information and the recorded rejection.
4. Revoke the key. Subsequent requests fail authentication, even before the old window ends.
5. Disable the route; future admissions to it stop. An already-admitted in-flight request can finish.

### Journey C: diagnose an upstream failure

1. Send requests to a trusted sample endpoint that intentionally returns 500 or delays beyond the configured timeout.
2. Receive the upstream 500 or gateway 504 with a request ID.
3. Filter logs by route, result, and time. Review end-to-end duration and upstream status where available.
4. Observe the increased 5xx rate. A separate health check shows the service's current health, not a fabricated uptime percentage.

### Journey D: protect ownership

1. Users A and B create separate routes.
2. A cannot list, view, modify, archive, issue keys for, or read logs/analytics for B's route.
3. A's key cannot authorize requests to B's route. Knowing a route UUID grants no privileges.
4. A route/key pair is a bearer capability for its gateway route; a valid key does not authorize dashboard operations.

## 4. Acceptance criteria

| ID | Demonstrable acceptance criteria |
| --- | --- |
| AUTH-01 | Registration validates and normalizes email, rejects duplicates, hashes the password, and never returns the hash. Public demo signup returns a disabled response. |
| AUTH-02 | Correct login sets an HttpOnly session cookie; wrong credentials return a generic 401. Logout invalidates the server-side session; expired/revoked cookies cannot read protected APIs. |
| AUTH-03 | Unsafe management requests require the configured Origin, JSON content type where a body exists, and the application request header. Cross-origin/form submissions fail. Login and registration are rate limited. |
| OWN-01 | Automated two-user tests cover list, detail, mutation, key creation/revocation, logs, analytics, and tester route selection. Foreign resources return 404 without revealing metadata. |
| ROUTE-01 | Valid create/edit persists after restart; invalid service IDs, methods, limits, or timeouts fail validation. Raw URLs are not accepted as destinations. |
| ROUTE-02 | Archive disables forwarding, revokes route keys transactionally, and preserves historical logs. Route ID and endpoint stay immutable. |
| KEY-01 | Raw key appears only in the create response and immediate reveal UI. List/detail, logs, database, URLs, browser storage, and later page loads do not contain it. |
| KEY-02 | Expired, revoked, malformed, missing, and wrong-route keys are rejected. A request admitted after a committed revocation cannot authenticate with that key. |
| PROXY-01 | A controlled upstream verifies GET/HEAD and allowed JSON/text writes, query strings, permitted headers, and bounded bodies. No dashboard cookie or gateway key arrives upstream. |
| PROXY-02 | Absolute URLs, traversal/encoded traversal, disallowed methods, unknown routes, disabled routes, untrusted targets, and unsupported payloads never trigger an unauthorized outbound connection. |
| PROXY-03 | Upstream 2xx/4xx/5xx responses are relayed under the safe content policy. Redirects and unsafe content types are blocked; connection failure produces 502 and total timeout 504 before headers are sent. After partial streaming, close the connection and record the actual committed status plus failure outcome. |
| LIMIT-01 | Parallel requests against real Redis admit no more than the configured per-key limit in one window. Increment, expiry, and decision are one atomic script. Boundary-burst behavior is documented. |
| LIMIT-02 | Route-wide and ingress guards limit aggregate abuse. Redis unavailable means 503 for protected admissions, never an in-memory fallback silently allowing traffic. |
| LOG-01 | A completed matched-route request creates at most one event, including recognized-route authentication/rate-limit failures after the ingress guard. Client disconnects have a distinct outcome. Raw URLs, query values, bodies, credentials, and headers are absent. |
| LOG-02 | Events normally become queryable within five seconds locally. Overflow/write failures are counted and surfaced as incomplete telemetry; they do not fabricate records or convert chart errors into zero traffic. |
| ANALYTICS-01 | A test inserts known event fixtures into an isolated test DB, verifies aggregates, then separately sends real HTTP traffic and verifies dashboard/API changes. No production seed inserts pretend traffic. |
| ANALYTICS-02 | Every view declares its time range, timezone, sample count, retention, and freshness. Zero events yield count 0 and undefined latency/error ratio, displayed as an em dash. |
| HEALTH-01 | Controlled healthy, failing, timed-out, and stale health results display correctly. Checks use the same destination policy, have bounded concurrency, and do not count as gateway traffic. |
| TESTER-01 | The tester uses the normal gateway auth/rate-limit path; cannot call arbitrary URLs; keeps keys only in memory; aborts requests on cancellation; renders responses as text. |
| UI-01 | Core journeys work at 360, 768, and 1440 CSS pixels, with keyboard navigation, visible focus, labels, actionable errors, and no page-level horizontal overflow. |
| DELIVERY-01 | A clean checkout can follow documented steps to start services, migrate, create an account, create a route/key, send traffic, and inspect it. CI runs meaningful checks against real PostgreSQL/Redis. |

## 5. Behavior and initial limits

These are product defaults and safety ceilings to implement and test, not measured capacity claims.

| Setting | Initial policy |
| --- | --- |
| Routes | Maximum 10 non-archived routes per user |
| Keys | Maximum 5 non-revoked, unexpired keys per route |
| Supported methods | GET, HEAD, POST, PUT, PATCH, DELETE; route selection must be a subset of the service policy; no implicit HEAD access |
| Gateway authentication | `X-API-Key` only; no key in query strings or URLs |
| Rate limit | Default 60 requests/key/minute; configurable 1–120; fixed 60-second window |
| Route safety cap | 300 requests/minute across keys; operator configured, not user editable |
| Ingress guard | Initial 300 requests/minute per derived client-IP identifier; separate stricter login limits; tune for shared networks |
| Gateway timeout | Default 5 seconds; configurable 1–10 seconds; one absolute deadline including upstream response stream |
| Payloads | JSON/text requests up to 1 MiB; upstream response up to 2 MiB; reject compressed request bodies in MVP |
| Tester | JSON/text; 64 KiB displayed response maximum, with explicit truncation/cancellation notice; no saved credentials or request history |
| Data retention | Request events retained seven days; dashboard windows 1 hour, 24 hours, seven days |
| Pagination | Default 25, maximum 100 rows; cursor pagination for request logs |
| Health | Check every 30 seconds; 2-second timeout; stale after 90 seconds; concurrency 3 |
| Sessions | Absolute expiry after 24 hours; no refresh-token flow |

The full response duration starts when Express receives the request and ends on completion/abort. It is not pure gateway overhead. Analytics cover recorded events for recognized owned routes after the ingress guard. Unknown-route requests and early ingress rejections appear only in sanitized operational counters/logs. Metrics cannot describe all attempted internet traffic.

## 6. Quality and operational expectations

- Strict TypeScript, runtime validation, explicit ownership filters, migrations, structured logs, and a small number of feature modules.
- No secrets in Git, public environment variables, logs, screenshots, error responses, or generated curl URLs. Local examples contain placeholders only.
- Local services use loopback bindings/private container networks. Any hosted demo requires HTTPS and an ingress configuration that preserves gateway semantics.
- Integration tests use isolated databases and Redis namespaces; no shared development or hosted data is reset by tests.
- Security-sensitive acceptance criteria block the corresponding feature's completion. A polished UI cannot substitute for a working gateway.
- Measure overhead, memory, and query latency before claiming performance. A modest local demonstration with concurrent requests is sufficient; no requests-per-second promise is made.
- The public demo is opt-in after validation. Local reproducibility satisfies the initial delivery milestone.

## 7. Data honesty and demonstration policy

The sample upstream can return fictional products or explicitly controlled errors/delays. Those payloads are labeled sample-service data. Requests sent to it are real gateway traffic and populate genuine request records. Seed only account/configuration data with explicit demo labels; never prefill analytics with synthetic successes. Automated tests may use isolated synthetic event fixtures, never in the application database.

Health means the most recent probe result. A timeout is a failed check; no recent observation is unknown/stale. A healthy probe does not guarantee all service endpoints work. Request telemetry is best effort, so show recording gaps and avoid uptime or billing claims.

## 8. Risks, costs, and trade-offs

| Risk/trade-off | MVP response | Remaining limitation |
| --- | --- | --- |
| Short timeline and beginner learning curve | Build the gateway vertical slice before charts; use one backend and a trusted sample service | Plan for roughly 80–130 focused hours plus setup/learning contingency; calendar time depends on availability |
| SSRF/open proxy abuse | Service-ID catalog, destination validation at connection time, no redirects, explicit methods/paths, credentials stripped | App-level controls need adversarial tests; network egress restrictions strengthen a hosted deployment |
| Database dependency on request path | Query route/key state for every admission, avoiding stale auth caches | DB downtime blocks requests; no offline data plane |
| Fixed-window rate limit | Simple Redis Lua implementation with exact per-window concurrency behavior | Up to two windows' allowances can arrive around a boundary; Redis restart resets counters |
| Telemetry writes | Small bounded in-process batch queue to PostgreSQL | Crash/outage can lose records; not a durable audit or billing ledger |
| Public accounts | Disable open registration; operator-provisioned accounts | No email verification, recovery, MFA, or abuse-management system |
| Windows/OneDrive environment | Use `npm.cmd`, verify a supported container setup before implementation | File sync/locks and Docker prerequisites may delay work; do not move the project automatically |
| Local operation | Use existing hardware and local containers | CPU/RAM/disk/electricity still have costs; Docker availability remains unverified |
| Hosting | Choose only after local acceptance; prefer one long-running host and private services | Free quotas, sleep, storage, egress, backups, and CI allowances vary; no free-hosting guarantee |

No paid services are authorized. A self-hosted demo budget placeholder is USD 10–25/month, not a vendor quote or commitment, excluding domain, backups, taxes, and egress. Verify actual pricing before proposing a provider. Do not provision anything until requested. Redis can restart without durable rate counters; PostgreSQL requires a persistent volume and a tested backup/restore procedure before hosting.

## 9. MVP release decision

Release locally when all acceptance criteria pass, all dashboard actions work, two-user isolation is verified, controlled failure cases are demonstrable, and setup/manual testing instructions are complete. Record known limitations and failed/unrun checks honestly. Hosted exposure is a separate user-authorized step after reviewing ingress, HTTPS, destination controls, resource limits, and costs.

## Phase 5 current checkpoint (supersedes earlier phase scope)

The current user task is Secure Reverse Proxy Engine, stopping before gateway rate limiting/analytics. Existing UUID route namespace maps the bare gateway endpoint to the stored service path; optional plain suffix is appended then revalidated. Native Node HTTP streams enforce 1 MiB upload/2 MiB response caps, absolute deadlines, cancellation, response/media/redirect policy, and minimal allowlisted headers. X-API-Key only; live DB validation of digest, expiry, revocation, route/owner binding, and route state. No positive cache or sample bypass. Exact literal sample loopback target only; external hostnames/HTTPS catalog expansion requires a later reviewed policy. Startup rejects non-loopback API_HOST. Direct API gateway URLs are shown in Routes; no Next rewrite. No migration/dependency change. Existing manual numeric fixes preserved. Gateway rate settings are saved but not enforced; public exposure forbidden until limits exist. See README Phase 5 for exact private-key PowerShell testing and limitations.
