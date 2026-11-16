# GateFlow

An educational API gateway portfolio project. **Current delivery: Phase 3 — Authentication and Authorization.** Registration, login, logout, expiring sessions, and a protected dashboard work. Routes, API keys, reverse proxying, and analytics remain deferred; no traffic is fabricated. This is not a production-ready service.

## Development setup: Neon + Upstash, without Docker

This machine uses Node 22.17.0, npm 11.4.2, PostgreSQL on Neon, and TCP/TLS Redis on Upstash. Docker is unavailable because hardware virtualization is disabled and BIOS is password protected. Neither Docker nor WSL is required. The existing auth foundation migration is already applied (user-verified checkpoint `034be60`). No schema changes or migrations are introduced by this phase.

Keep the existing root `.env`. Do not copy `.env.example` over it. `DATABASE_URL` and `REDIS_URL` hold private connection strings; the Upstash connection uses `rediss://`, not its REST URL/token. Never disable TLS verification. This phase does not change cloud credentials, provision resources, or write test accounts to Neon.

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

The dashboard layout checks the session on the server without caching user data. A focused client boundary rechecks on focus, visibility changes, and every visible minute, hides children when verification fails, and redirects expired sessions to login. Account changes in another tab reload the workspace. Express independently protects management resource paths. `/auth/me` derives identity from the session, and logout combines session ID with authenticated owner ID. Routes/keys do not exist yet, so their ownership enforcement and full OWN-01 matrix remain next-phase work.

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

`test:services` loads the existing cloud configuration, reads the migrated User table, and runs real Redis Lua with a unique expiring namespace. It concurrently submits 12 admissions against a limit of 5, checks the expiry, and deletes only its own key. It never creates accounts, resets data, or flushes Redis. No migration is run by this check.

Final run results are recorded in TASKS.md. Initial auth runs hit the old five-second timeout during real KDF work under host load. The real-KDF auth tests now allow 15 seconds without weakening hashing or assertions. The initial service-check launch failed in Node startup with an OS user-lookup ENOMEM error inside the sandbox; the same command passed outside the sandbox. This is separate from service connectivity. Subsequent run outcomes supersede these initial failures.

For compiled local API smoke testing, run `npm.cmd run start -w @gateflow/api` after building. The compiled API preserves `.env`'s development cookie policy. `npm.cmd run start -w @gateflow/web` sets Next to production; authenticated production UI testing additionally requires matching API production mode and HTTPS, so use root dev for the documented local login journey. Never run two servers on the same ports.

## Exact manual testing steps

1. Run `npm.cmd run test:services`, then `npm.cmd run dev`. Visit http://localhost:3000/overview in a private window. Expect `/login`, with no dashboard identity displayed.
2. Open `/register`. Submit an invalid email or short password: expect browser/inline validation. Register an email you control with a unique 12–128-character password: expect Account created. This intentionally creates a real development account; automated tests do not.
3. Enter the password again and sign in. Expect `/overview`, your canonical email, and live service cards. Reload: the session persists. Refresh status: actual service checks update. No traffic charts or route/key actions should appear.
4. In browser DevTools Network inspect `/api/v1/auth/me`: expect 200 with only user ID/email and no-store. Inspect the cookie locally: HttpOnly, SameSite=Lax, Path=/, no Domain. Local HTTP cookie lacks Secure; production requires it. Do not copy the value into logs or screenshots. Confirm localStorage/sessionStorage contain no auth token.
5. Sign out. Expect `/login`. Go Back or reopen `/overview`: expect login/session verification, never a usable protected dashboard. GET `/api/v1/auth/me` now returns 401. Old-cookie replay, expiry, and server invalidation are covered automatically in isolated tests.
6. Sign in with a wrong password and with an unknown valid email: both show the same generic error. Register the same canonical email again: expect duplicate-account feedback. Forms keep email and clear the password on server failure.
7. In a separate private browser, create/sign in to a second account. Each browser must show its own identity; signing out of one must leave the other signed in. Full route/key ownership checks are deferred until those resources exist.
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

Study: password KDF versus random-token hashing; cookies and server sessions; CSRF versus CORS; authentication versus ownership; Prisma unique constraints; Redis Lua atomicity; server/client component boundaries. Next task: owned route/key management, then the trusted gateway vertical slice, only when requested. No automatic commit or deployment.
