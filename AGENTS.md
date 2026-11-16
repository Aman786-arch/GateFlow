# GateFlow — Instructions for coding agents

GateFlow is an educational engineering portfolio project: a real API gateway with a management dashboard. Build working behavior, teach the user, and avoid claiming production readiness. These instructions apply to the entire repository unless a more specific applicable instruction overrides them. Explicit user instructions take precedence over repository guidance.

## 1. Current authorization and reading order

The user approved implementation after reviewing the plan. Git initialization, application files, compatible project dependencies, and local checks are authorized. The current assignment is the project foundation only: stop after scaffolding, configuring, and verifying it. No OS software installation/security-policy changes, purchases, cloud provisioning, or public deployment are authorized.

The revised total MVP target is 8–12 focused hours, not a guarantee. Essential scope: authentication/ownership, route/key management, trusted reverse proxy, atomic Redis limits, sanitized logs, basic real-request analytics, tester, responsive UI, meaningful tests, and local README. Defer advanced telemetry queues/batching, automatic retention, complex resource quotas, extensive upstream health monitoring, advanced analytics, and production infrastructure. Preserve credential security, input validation, destination restrictions/SSRF defenses, payload bounds, deadlines, and atomic limits. The revised scope notes at the top of each planning document override its older detailed expansion sections. Prefer compatible maintained releases on the installed Node 22.17.0; no mandatory Node 24 upgrade.

Before implementation, read [PRD.md](PRD.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [DESIGN.md](DESIGN.md), and the relevant phase in [TASKS.md](TASKS.md). Inspect the current files and Git status rather than assuming the initial empty workspace still applies. Preserve user changes. Resolve ordinary reversible implementation choices autonomously; explain material deviations and update affected documents.

No paid services, public deployment, destructive database operations, cloud provisioning, or external messages are authorized by these documents. Obtain explicit user authorization when those actions are actually requested/needed. Do not turn routine implementation/testing into an approval loop. Do not delegate to sub-agents unless the user explicitly requests it or a separately applicable instruction requires it.

## 2. Architectural guardrails

- Use the specified stack and the reviewed version-selection process in ARCHITECTURE.md. Recheck actual stable package engines/peers/security advisories before pinning exact releases; source-branch versions are not necessarily published releases.
- Use npm workspaces, one Next.js app, and one modular Express backend. PostgreSQL is durable storage; Redis provides atomic temporary limits. No microservice split, message broker, Kubernetes, plugin framework, or generic repository abstraction without a demonstrated requirement.
- Backend management and proxy paths remain separate: `/api/v1/*` and `/gateway/*`. Next.js does not duplicate Express business logic or access the database directly.
- TypeScript strict mode is mandatory. Validate untrusted values with Zod at runtime. Avoid unjustified any, unsafe assertions, and swallowed promise errors; prefer unknown with narrowing.
- Keep handlers thin, feature rules in services, database operations close to their feature, and small shared helpers for repeated logic. Extract by responsibility, not speculative reuse.
- Share safe DTOs/schemas only. Never import Prisma, secrets, or server-only config into frontend code. Use explicit response projections, not whole database records.
- Use ESM consistently in backend/shared packages and prove compiled imports work. Do not equate a successful dev transpiler run with a working deployment build.
- No fake buttons, hardcoded analytics, silent no-op mutations, or 'success' responses for work that did not occur. Clearly label controlled sample upstream content and isolated test fixtures.

## 3. Security rules that must survive implementation

- Validate authentication and ownership on every resource operation. Derive owner ID from the session; combine it with resource ID in queries. UUIDs alone are not access control. Test with two users.
- Generate API keys with cryptographically secure randomness; store SHA-256 digests only; reveal once; bind each key to one route; enforce revocation/expiry on every admission. Never put raw keys in URLs, logs, persistent browser storage, committed fixtures, or screenshots.
- Use a suitable password KDF with random salt and versioned parameters. Do not hash passwords with plain SHA-256. Bound password size and concurrent expensive verification work.
- Use server-side expiring sessions and protected cookies. Enforce Origin/custom-header/JSON requirements on unsafe management operations, including auth forms. CORS is not authentication. Do not use wildcard credentialed CORS.
- Routes select operator-approved service IDs. Never add an arbitrary URL fetch/proxy endpoint. Verify actual destination addresses at connection time, disable redirects, constrain paths/methods, and retain TLS verification.
- Explicit development/sample private-network exceptions must be narrow. Never implement a blanket private-IP allowance, user-controlled host header, or unchecked DNS lookup after validation.
- Strip gateway credentials, cookies, authorization, forwarded spoofing, and hop-by-hop headers before forwarding. Apply the safe response policy; never serve active upstream HTML/SVG or Set-Cookie on the dashboard origin.
- Apply byte limits and absolute deadlines to streams, not just declared Content-Length. Cancel upstream work on disconnect. Do not retry requests automatically.
- Use atomic Redis scripts for admission and expiry. Fail closed when Redis/DB cannot validate admission; do not silently switch to process-local counters or bypass auth.
- Do not globally parse proxy bodies with express.json(). Scope management body parsing. Verify real streamed and chunked requests against an actual test upstream.
- Persist/log only approved metadata. Replace unsafe default HTTP serializers; never log raw URL/query/body/headers/credentials or connection strings. Test redaction with recognizable sentinel secrets.
- Validate environment variables at startup without printing their values. Commit placeholders only; never put secrets in NEXT_PUBLIC_* or Docker build arguments.

## 4. Data and observability rules

- Use versioned Prisma migrations and reviewed SQL for checks, composite ownership FKs, and partial indexes. Use migrate deploy in CI/deployments; do not use db push there.
- Archive routes and revoke keys; retain referenced history. Never reset a populated database or delete unrelated files without explicit authorization.
- Use parameterized queries, owner/time filters, and bounded ranges/limits. Complex count-based resource quotas are deferred; ownership remains mandatory.
- Implement DATABASE.md's exact analytics populations and null/zero semantics. Display partial/stale telemetry honestly. Health probes do not count as gateway traffic.
- Use simple bounded-time event inserts for the initial MVP; advanced batching/retry queues are deferred. Report recording failures honestly and do not promise lossless logs.
- Seed configuration/sample accounts only when requested; do not fabricate dashboard traffic. Synthetic analytics fixtures belong exclusively in isolated tests.
- Keep tests away from development/hosted data using explicit test database names and Redis namespaces. Never issue FLUSHALL; cleanup only the test resources created by the run.

## 5. Frontend rules

- Follow DESIGN.md's semantic tokens, typography, layout, restrained motion, and real states. Use accessible shadcn primitives and Lucide icons; add components only when required.
- Favor server components for shell/static content and focused client components for interactive forms/charts. Protected data must not enter public/shared caches.
- Provide loading, empty, error, stale, and success states. Show actual backend errors safely; preserve useful non-sensitive input on recoverable failures.
- Keep API-key material in ephemeral component memory only; clear on close/navigation/logout. Render tester responses as escaped text and cap reads.
- Verify mobile/tablet/desktop, keyboard/focus behavior, contrast, reduced motion, and hydration/console errors. Do not call a page complete based only on a screenshot.
- Avoid nonfunctional navigation/actions for future features. Do not introduce UI libraries or global state frameworks without a concrete need.

## 6. Workflow, commands, and testing

- Work within the requested task. Inspect relevant code, implement a complete vertical slice, run appropriate checks, and explain the result. Update TASKS.md only when completion evidence exists.
- Use rg/rg --files for discovery. On this Windows setup, use npm.cmd/npx.cmd if PowerShell blocks .ps1 shims; do not change execution policy automatically. Do not move the OneDrive workspace without permission.
- Respect filesystem/sandbox approvals. Keep destructive Windows file operations in one shell, verify resolved paths are inside the intended target, and preserve unrelated files.
- At initial setup, pin dependencies and commit one lockfile; subsequent CI uses npm ci. Do not suppress peer errors with --force/--legacy-peer-deps. Investigate audit findings before changing major versions.
- Unit-test business rules and boundary cases; integration-test real PostgreSQL, Redis Lua, proxy streams, ownership, revocation, timeouts, and redaction. Mock only the boundary relevant to a unit test; mocked Redis cannot prove atomicity.
- Keep the app factory independent of listening/jobs so tests can control lifecycle. Close sockets, pools, timers, and Redis clients after tests.
- Run lint, strict type checks, relevant tests, and affected builds. Add regression tests for meaningful bugs/security changes; avoid tautological tests for trivial edits. Documentation-only changes require consistency/link review, not application tests.
- Record commands actually executed and outcomes. Clearly label commands that are proposed, blocked, unavailable, or not run. Never claim a test/build/security check passed without evidence.
- Do not commit/push/publish merely because a task changed files. Follow the user's requested delivery scope.

## 7. Beginner mentorship in every feature handoff

Explain in plain language:

1. What was implemented and what the user can now do.
2. Why it is needed and how the request/data moves internally.
3. Which files changed, with useful links.
4. Which commands actually ran and the results.
5. Likely errors, how to recognize them, and the first diagnostic step.
6. Exact manual test steps and expected success/failure behavior.
7. A short list of concepts to study for that feature.
8. Any remaining limitations, failed/unrun checks, and the next relevant task.

Keep explanation proportional to the change. Teach the feature's core ideas rather than overwhelming the user with every dependency's internals. Do not claim scalability, security, accessibility conformance, or production readiness without scoped evidence.

## 8. Definition of done

A feature is done when its PRD acceptance criteria work, ownership/error/empty states are covered, relevant checks pass, manual steps are documented, and changed contracts/schema/design are reflected in the planning files. If a dependency or environment blocks validation, mark it explicitly incomplete instead of replacing the feature with fake behavior.

The documents are living specifications. Keep PRD behavior, architecture, schema, UI labels, and task completion criteria consistent. Later user decisions can change the plan; record the concrete choice and reason without preserving obsolete instructions as if they still applied.
