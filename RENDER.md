# Phase 10: Render deployment preparation

Current registration policy supersedes older mandatory-disabled instructions below: production supports explicit `REGISTRATION_ENABLED=true`, with false/absent defaulting off. The launcher forwards this policy to both child processes. `/register` is served by Next and homepage Get started points there; API registration remains authoritative and protected. The login page reflects the flag at runtime. This code correction does not modify any Render setting or environment file.

This is a deployment runbook, not authorization to publish. Use one **Free Node.js Web Service**, existing Neon PostgreSQL and Upstash TLS Redis, no Docker or custom domain. Local Node remains unchanged. Hosting checks below remain release gates.

## Topology and trust

Render HTTPS → public Node ingress on `0.0.0.0:$PORT` → private Express `127.0.0.1:4000` for `/api/*` and `/gateway/*`, private Next `127.0.0.1:3000` for UI. Express alone connects to private controlled sample `127.0.0.1:4100`. Do not expose any private port. Production Next rewrites are disabled: it is never the gateway data plane.

Ingress copies raw path/query and pipes streams with backpressure, without body parsing or retry. It preserves Origin, custom management header, credentials and response cookies to the intended backend. Existing Express gateway strips credentials/cookies before the sample and still enforces 1 MiB upload, 2 MiB response, safe media, destination, method and absolute deadline rules. Ingress rejects absolute targets, traversal/encoded separators, upgrades, CONNECT, TRACE and Expect; Node's strict parser rejects ambiguous HTTP framing. There are no access logs containing paths, headers or bodies. Only API's existing allowlisted stdout logs are forwarded. Next/sample stdout and all child stderr are suppressed because framework exceptions can contain sensitive input. Child exit/start failures produce only a fixed event and child name. Diagnose private processes locally; never enable raw framework logs with live credentials.

All external `Forwarded`, `X-Forwarded-*`, `X-Real-IP` and internal GateFlow headers are discarded. Express continues `trust proxy=false`; visitors deliberately **share socket-IP auth and management allowances**, including SSR. No Render header is accepted as an identity assertion, and HTTPS cookie flags derive from validated production configuration, not proxy headers. This is conservative and can cause shared 429s. Adding per-client identity later requires provider-chain evidence and spoofing tests; do not set `trust proxy=true`.

## Exact Render settings (operator action, not executed here)

1. Connect the intended repository and reviewed revision; disable automatic deploys while preparing. Never upload `.env`. Choose **Web Service**, **Node**, repository root, **Free**, one instance, and the provider's `onrender.com` hostname. Do not add a paid service, disk, database or preview environment. Creating/saving the service can publish it: do this only when deployment is explicitly authorized and the gates below are accepted.
2. Build command: `npm ci --include=dev && npm run build`
3. Start command: `npm start`
4. Health check path: `/healthz/live`. It reports only process liveness, never dependency addresses, users or credentials. `/healthz/ready` is private. Startup waits up to 90 seconds for API dependency readiness, sample health and Next login before opening the public port. Dependency outages after startup fail closed on affected requests; liveness does not poll Neon/Redis. Internal dashboard status remains available under the bounded management path.
5. Set the runtime environment below in Render's secret environment UI. No secret values in commands, source, `NEXT_PUBLIC_*`, screenshots or logs.

| Name | Value / purpose |
| --- | --- |
| `NODE_VERSION` | `22.23.5` (host only; no local installation) |
| `NODE_ENV` | `production` |
| `APP_ORIGIN` | Exact `https://<service>.onrender.com`, no slash/path/query/userinfo; verify generated hostname before launch |
| `REGISTRATION_ENABLED` | Explicit `true` enables signup; `false` or absent disables it in production |
| `PORT` | Use Render's supplied value, normally `10000`; do not reuse private ports |
| `API_HOST` | `127.0.0.1` |
| `API_PORT` | `4000` |
| `SAMPLE_PORT` | `4100` |
| `DATABASE_URL` | Existing Neon **runtime DML role**, correct database/schema, `sslmode=verify-full`; never disable TLS verification |
| `REDIS_URL` | Existing Upstash `rediss://` connection, verified TLS, ACL permitting existing Lua/TIME/INCR/PEXPIRE/PTTL/HMGET/HSET/PEXPIREAT/PING operations plus client connection commands |
| `LOG_LEVEL` | `info` (safe metadata) or `warn` to reduce runtime log volume |
| `NEXT_TELEMETRY_DISABLED` | `1` during build; launcher also sets it for Next runtime |

Do not set a global `NODE_OPTIONS`: launcher sets individual heap caps and does not pass that variable into children. Database/Redis credentials go only to API; Next/sample get explicit non-secret allowlists. Production processes do not load local `.env`. No database account or Redis ACL is provisioned by this change. Keep admin/migration credentials separate from runtime credentials.

## Migrations and controlled demo access

No new migration is needed for Phase 10. The three existing versioned migrations must exist on the chosen Neon database. Free Render has no paid pre-deploy command; do not run migrations in parallel at every application start or during builds. From a trusted operator terminal with migration-role `DATABASE_URL` supplied through a secret environment mechanism, run:

```text
npm ci
npm run db:generate
npm run db:validate
npm run db:migrate:deploy
```

These are proposed deployment commands, not a request to mutate a database now. Review pending migration SQL, database/schema selection, permissions and a restorable backup first. Never use `db push`, `migrate reset`, seed demo traffic or point tests at the development database. Check migration status through Prisma with output kept private because connection details may be printed. Return to the runtime role after migration; grant only required schema/table/sequence DML rights (no schema creation or migration rights). Verify that `SELECT 1` and normal owned operations work with this role before exposure.

Use an existing dedicated, low-privilege application account from local acceptance, with no personal data. If a new demo account is needed, obtain authorization to create it through the existing local registration flow against the intended database before hosting; keep hosted registration disabled. Do not put passwords or live API keys into this document, shell history or public portfolio text. Share demo credentials privately only when explicitly authorized. Issue short-lived route-bound keys and revoke them after review. Do not publish a shared admin password. Production `/register` is blocked at ingress; login points out controlled access. API registration also stays disabled independently.

## Budgets and memory

Ingress: 64 accepted sockets, 16 active proxied requests globally, 4 gateway requests; 16 KiB headers, 10-second header timeout, 15-second stream deadline/inactivity, 2-second keepalive. API: 8 active requests (no waiting queue). Redis adds shared **120 gateway attempts/minute and 2,000/day**, then **60 attempts/minute and 1,000/day per syntactically valid route UUID before DB lookup**. These are deployment constants, independent of key policy, and include invalid-key attempts. Redis's atomic INCR/expiry script counts denials too; windows start on first attempt. Global admission precedes random route-counter allocation, bounding cardinality. Route/global rejection has Retry-After; unavailable Redis returns 503, never bypasses. Existing atomic per-key quota remains unchanged. Pre-auth/budget rejections before route lookup create no analytics event. Consequently recorded analytics is not a complete ingress-attempt ledger. Existing routes now share a 60/minute deployment ceiling even if their configured per-key policy is larger.

These deployment caps apply in production; local development keeps its existing policy. Redis calls: global minute+day+route minute+day+key admission can cost five script commands per accepted request (plus NOSCRIPT fallback); auth, telemetry and dashboard queries add cost. Default heartbeats add up to 5,760 PINGs/day while running. Check the existing Upstash allowance rather than assuming the app's daily budget equals all Redis commands. Events are best effort, four unresolved writes, no automatic retention; operator must review storage and perform separately authorized retention. Budgets can be exhausted by public abuse: a free demo has no availability guarantee or DDoS protection claim. At `LOG_LEVEL=info`, rejected API attempts still produce sanitized request records; choose `warn` on the demo to reduce log volume. Ingress-only rejections do not produce per-request logs.

The launcher owns three children; no npm supervisor grandchildren. Unexpected child exit (even code 0), listener failure or startup timeout stops siblings and exits nonzero for Render to restart. SIGTERM stops new ingress, drains for at most 11 seconds, closes connections, signals children, waits 6 seconds, then kills survivors. API drains/disconnects pools; pending telemetry can be lost. No child admission replay or automatic in-process restart loop.

Heap caps: ingress/supervisor 48 MiB, Next 128 MiB, API 96 MiB, sample 32 MiB. These are **heap limits, not RSS limits**. Native TLS, buffers, code, Prisma/pg and runtime add memory. Production permits only **one scrypt job**, approximately 128 MiB working memory, retaining the existing KDF parameters and stored hashes; excess auth work returns 503, not a queue. Rough planning range: idle combined RSS 180–320 MiB; one login can add 128–160 MiB; bounded streams/runtime overhead can push total beyond 512 MiB. These are estimates, not measurements. 512 MiB is plausible only for a very low-traffic demo and is **not yet demonstrated safe**; simultaneous UI rendering/login may OOM or be slow on free CPU. If host measurements exceed the budget, stop/reduce workload and report the blocker—do not weaken KDF/TLS/guards or purchase capacity automatically. Builds run separately and are not evidence of runtime RSS.

## Manual acceptance and rollback

Before public deployment, rerun `npm run lint`, `npm run typecheck`, `npm test -- --maxWorkers=1` (including the explicitly named isolated PostgreSQL database), `npm run build`, `npm audit` and `npm run test:services`. Windows uses `npm.cmd`. Real multi-KDF tests use 60-second runner deadlines to accommodate slow CPU; application deadlines, KDF cost and assertions are unchanged. Reinstall/reverify on hosted Node 22.23.5; current local runtime results do not verify that runtime. Use existing masked secret procedures; no fixture traffic in real user data.

After separate deployment authorization, use actual HTTPS and confirm:

1. `/healthz/live` → minimal 200, `/healthz/ready` → 404. Private ports cannot be reached externally. No credentials/queries appear in Render logs.
2. Confirm the provider redirects HTTP to HTTPS. Correct Origin + JSON + `X-GateFlow-Request: 1` login → Secure/HttpOnly/SameSite=Lax `__Host-gateflow-session`, Path=/, no Domain. Reload retains session; rotation/logout invalidates old session. Wrong/missing Origin or missing custom header → 403 on unsafe management operations; spoofed forwarding headers cannot bypass these checks or reset allowances. Registration → disabled. Confirm Next server actions/navigation still work under the operator Host header.
3. Routes show the exact public HTTPS gateway URL. Use an ephemeral key in memory or a masked prompt; trusted sample returns labelled JSON. Missing/revoked/expired/foreign keys fail, redirects/HTML/oversized/chunked/disconnected/timed-out streams retain existing safe behavior through this ingress. Never put the key in a URL.
4. On an isolated test setup, exhaust budgets/concurrency and simulate dependency/child failure; expect 429/Retry-After or 503, no bypass and no pre-auth telemetry. Avoid deliberately exhausting shared hosted demo budgets. Repeat responsive/keyboard UI acceptance against actual hosting.
5. Inspect Render memory during idle, one login, overlapping login+dashboard and four gateway streams. Leave meaningful headroom below 512 MB; validate SIGTERM drain, startup/restart/cold start and provider routing with no secret-bearing logs. These require hosting; local socket tests do not prove them. Free services can sleep/restart and their filesystem is ephemeral; never depend on local persistent data.

Rollback: disable auto-deploys, select the last reviewed compatible revision in Render's rollback/redeploy controls, keep the same secure environment and health path. A revision predating this launcher is not a compatible hosted rollback: stop service rather than launching the old loopback-only scripts publicly. Phase 10 adds no schema migration; do not roll back/drop existing tables. Future additive migrations must remain compatible with both revisions; otherwise stop and plan a reviewed restore. Verify health, HTTPS login and a controlled request after rollback. If credential exposure is suspected, revoke sessions/keys and rotate affected provider secrets through a separately authorized operation; never print them for debugging.

Study: process supervision and signal drain; reverse-proxy streaming/backpressure; socket identity versus untrusted headers; fixed-window atomic budgets; V8 heap versus native RSS; migration compatibility and rollback.

Provider references: [port binding](https://render.com/docs/web-services#port-binding), [Node selection](https://render.com/docs/node-version), [free limitations](https://render.com/docs/free), [deploys and paid pre-deploy commands](https://render.com/docs/deploys), [compute plans](https://render.com/docs/compute-plans).
