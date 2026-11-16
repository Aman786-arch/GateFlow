# GateFlow — Design system and dashboard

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

Status: foundation shell implementation approved, revised 2026-11-16. [PRD.md](PRD.md) is the behavior contract; [DATABASE.md](DATABASE.md) defines metric meanings.

Phase 4 current UI: one protected shared sidebar for Overview, Routes, API Keys; compact native disclosure menu on mobile. Routes has connected inline create/edit forms and a bounded table with toggle, key link, and named archive confirmation. API Keys has route choices/filter, expiry/name form, safe metadata table, idempotent revocation confirmation, and a one-time reveal/copy dialog. Native dialog provides modal focus containment/Escape support without a new library; close/unmount restores the trigger. Reveals clear on close, navigation, tab hiding, session failure, and logout. Clipboard errors keep manual selection available. Keep existing tokens/buttons/cards/status panel; no traffic data or functional proxy claim. Service-path/limit units and archive consequences are explicit. Loading/empty/success/error/stale messages are real. Labels, focus styles, 44px controls, and locally scrollable tables are implemented; browser/keyboard/contrast/clipboard/device acceptance remains unexecuted. The user verified the Phase 3 auth journey before this task, not the full visual acceptance matrix.

Phase 3 update: /login and /register now provide labelled functional forms with pending, validation, failure, and registration-success states. /overview is protected by a dynamic server layout plus client session checks and functional sign out. Existing semantic colors, system typography, focus styles, reduced motion, and real service-status cards are preserved. Inputs have a minimum 44px height. Passwords clear on server failure/success; email remains on recoverable failure. The setup panel describes Neon/Upstash without requiring Docker. No future-feature actions or fabricated analytics were added. Browser/keyboard/contrast/device acceptance remains manual and unexecuted in this phase; source/build checks alone do not establish accessibility conformance. This update supersedes foundation-only UI scope below.

## Reduced initial scope

Keep the professional dark responsive design and accessible components. Foundation displays real backend/dependency status and a clear setup state, without fabricated traffic or nonfunctional navigation. Later add authentication, routes, keys, logs/basic metrics and tester. Defer the dedicated analytics/health pages, p95 visualizations, custom fonts, and nonessential polish. Use system fonts and the shared tokens below. Only expose actions backed by implemented behavior; the foundation is explicitly not an authenticated dashboard yet. The expanded page list below is future design guidance rather than a requirement for this assignment.

## 1. Product character

GateFlow should feel like a focused developer infrastructure tool: quiet surfaces, precise labels, strong hierarchy, and information that helps users understand a request. Learn from Linear's density, Vercel's restraint, Stripe's form clarity, and Better Stack's operational readability without copying layouts, assets, logos, or brand styling.

Use a dark-first theme with one restrained blue accent. Prefer whitespace, borders, and type weight to decorative effects. Avoid glowing cards, gradient backgrounds, fake activity indicators, giant hero statistics, and decorative chart data. A future light theme should reuse semantic tokens; a theme switch without a complete light implementation must not appear.

## 2. Typography and spacing

Use a self-hosted Geist Sans/Geist Mono pair if its assets/license and build setup are verified during implementation. System fallbacks must work offline: `ui-sans-serif, system-ui, sans-serif` and `ui-monospace, Consolas, monospace`. Do not make CI depend on downloading fonts from a third-party runtime endpoint. A system-font-only MVP is acceptable.

| Role | Size / line height | Weight / usage |
| --- | --- | --- |
| Page title | 24 / 32 px | 600; one clear page heading |
| Section title | 16 / 24 px | 600 |
| Main body/form text | 14 / 22 px | 400; 500 for labels |
| Table data | 13 / 20 px | 400; mono for IDs, methods, durations |
| Supporting metadata | 12 / 18 px | 400; never use as sole critical instruction |
| Primary metric | 28 / 36 px | 600, tabular numerals |
| Code/request editor | 13 / 21 px | Monospace; horizontal scroll confined to editor |

Spacing uses a 4 px base: 4, 8, 12, 16, 20, 24, 32, 48. Desktop page padding 32 px, tablet 24 px, mobile 16 px. Cards use 20–24 px padding. Default controls are 36–40 px tall; mobile tap targets are at least 44 × 44 px. Corners: 6 px controls, 8 px panels, 12 px dialogs. Borders: 1 px. Reserve shadows for overlays and floating menus.

## 3. Semantic colors

These are proposed starting tokens. Verify contrast in the actual rendered state before marking accessibility complete; no conformance is claimed from the palette alone.

| Token | Initial value | Usage |
| --- | --- | --- |
| background | #0B0D12 | Page canvas |
| sidebar | #10131A | Navigation shell |
| surface | #141820 | Cards/tables |
| surface-raised | #1B2130 | Menus/dialogs |
| surface-hover | #222A38 | Hovered rows/controls |
| border-subtle | #2A3241 | Decorative separators |
| border-control | #64748B | Visible input/control boundaries where needed |
| text-primary | #F3F4F6 | Main text |
| text-secondary | #B0BACB | Supporting readable text |
| text-muted | #94A3B8 | Timestamps/help text |
| accent | #8BA7FF | Links, focus, selected state |
| accent-solid | #A7BBFF | Primary button fill with #10131A foreground |
| success | #6DD6A0 | Healthy/success label and icon |
| warning | #F3C878 | Rate-limited/stale warning |
| danger | #FF8A94 | Error/revocation/destructive text |
| chart-primary | #8BA7FF | Traffic/primary series |
| chart-secondary | #68C7C1 | Secondary latency series when needed |

Never rely on color alone: pair status with text/icon and use distinct line patterns where series overlap. Low-contrast subtle borders are decorative; interactive controls need discernible boundaries/focus. Target WCAG AA contrast (4.5:1 ordinary text, 3:1 large text and relevant non-text UI) and verify with actual tools during implementation.

Map semantic variables to Tailwind v4 and shadcn conventions in globals.css. Do not scatter unrelated hex values through components. Use Lucide icons at 16–18 px in controls and 20 px in navigation; decorative icons aria-hidden, icon-only buttons have accessible names.

## 4. Shell, navigation, and responsive behavior

Desktop layout: 224 px sidebar, 56 px top bar, flexible content area with a maximum reading width around 1440 px. The sidebar contains the GateFlow wordmark, a small environment badge, navigation, and account/logout controls. Do not add a workspace switcher, billing entry, search box, or notification bell until those capabilities exist.

Navigation order:

1. Overview — current traffic and next actions.
2. Routes — configure destinations and policies.
3. API keys — issue/revoke route-scoped credentials.
4. Request logs — inspect individual outcomes.
5. Analytics — explore time series and status distribution.
6. Upstream health — latest observations for services used by owned routes.
7. API tester — send requests through an owned route.

```text
+----------------------+----------------------------------------------------+
| GateFlow   LOCAL     | Breadcrumbs                      Last refreshed ... |
|                      +----------------------------------------------------+
| Overview             | Overview                    [Last 24 hours v]      |
| Routes               | Real requests through your configured routes       |
| API keys             |                                                    |
| Request logs         | [Requests] [5xx rate] [Mean duration] [p95]        |
| Analytics            |                                                    |
| Upstream health      | Traffic over time             Status distribution  |
| API tester           | [real chart / empty state]    [real counts]        |
|                      |                                                    |
| Account / Log out    | Recent requests               Upstream status      |
+----------------------+----------------------------------------------------+
```

At 1024 px and above, keep the full sidebar. At 768–1023 px, collapse it to a controlled drawer or compact rail with accessible labels. Below 768 px, use a top-bar menu button and modal navigation drawer; stack cards and tester panes. Tables may scroll within a labeled region or show essential columns with row details; the page itself must not scroll horizontally. Verify 360, 768, and 1440 px plus browser zoom at 200%.

Keep filters in URL search parameters when they are non-sensitive (route ID, time preset, status class), so views are shareable within an authorized session. Never put API keys, request body, custom query values, or tester credentials in URLs.

## 5. Page requirements

| Page | Essential components and actions | Important states |
| --- | --- | --- |
| Login/register | Email/password fields, password visibility control, submit state, generic auth failure | Registration unavailable in public-demo mode; no nonfunctional social login or password-reset link |
| Overview | Four concise metrics, real traffic chart, recent requests, health summary, create-route CTA | First-use instructions; zero events; telemetry degraded; dependency error |
| Routes | Owned routes table, create form, enable toggle, edit/archive actions | No routes, saving, validation errors, unavailable trusted service, archived history |
| Route detail | Immutable gateway URL/copy, service label, methods, limits/timeout, key list, recent events | Explain that disabling stops new admissions; no arbitrary target URL field |
| API keys | Route filter, safe prefix, name, expiry, status, issue/revoke | One-time reveal; expired/revoked states; confirmation before revocation |
| Request logs | Route/time/status/outcome filters, paginated table, detail drawer | No matching events; no raw payload/headers; interrupted response distinctly labeled |
| Analytics | Shared time range, request/latency charts, status breakdown, metric definitions | Low sample count; no responses; stale fetch; recording gap |
| Upstream health | Service name, associated owned routes, healthy/unhealthy/unknown, checked-at, probe duration | Stale after 90 seconds; no uptime claims; no raw internal target addresses |
| API tester | Owned route/method selector, relative path/query/body inputs, in-memory key input, Send/Cancel, response panel | Validation failure; key rejection; rate limit; timeout; truncation; network failure |

Keep route create/edit in a focused panel or page rather than a crowded modal. Explain rate limit units beside the input. Form validation appears adjacent to the field and in an accessible error summary for multi-field failures. Preserve non-secret input on recoverable errors. Never preserve a key after leaving the tester/reveal flow.

Destructive confirmations name the affected route/key and the practical result. Archive says 'Archive route' and explains history retention; do not mislabel it as permanent deletion. Revocation never offers undo because the backend does not support it. Clear the raw key from component state when its reveal dialog closes; subsequent access requires generating a new key.

## 6. Reusable components

Build or adapt shadcn primitives only as needed: Button, Input, Label, Select, Textarea, Checkbox, Dialog/AlertDialog, Sheet, DropdownMenu, Tabs, Tooltip, Table, Badge, Skeleton, and toast feedback. Confirm current component APIs against the chosen stable CLI; prefer composable primitives over a large dashboard template.

GateFlow-specific components:

- AppShell, SidebarNav, PageHeader, EnvironmentBadge.
- MetricCard with value, unit, sample context, and empty/error state.
- StatusBadge that distinguishes HTTP outcome, route enabled state, and health state.
- RouteForm, MethodBadge, CopyButton, SecretReveal, RevokeKeyDialog.
- FilterBar, TimeRangeSelect, PaginatedTable, RequestDetailDrawer.
- TrafficChart, DurationChart, StatusBreakdown with accessible text/table alternatives.
- EmptyState, InlineError, TelemetryNotice, LastUpdated.
- RequestEditor and ResponseViewer that render text safely.

Do not build a generic schema-driven table/form framework. Extract a component once there is clear repeated behavior or an important boundary, such as secret handling.

## 7. Charts and data honesty

Use Recharts in client components inside responsive containers. Keep grid lines subtle, axes readable, units explicit, tooltips keyboard-accessible where practical, and data summaries available as text/table. Bar charts suit request counts; simple lines suit duration. Avoid pie charts with many tiny segments, animated counters, and smoothed lines that suggest measurements between sparse samples.

Every chart specifies time range/timezone, sample population, last successful fetch, and retention. The backend owns aggregation and metric definitions. The client must not invent points, add random variation, or substitute sample arrays on error.

- Empty traffic: 'No requests in this time range. Send a request through one of your routes.' Show counts as 0, duration/error ratio as an em dash where undefined.
- Fetch error: 'Traffic data could not be loaded.' Provide retry; do not display zero as if it were measured.
- Stale data: keep the last successful result with its timestamp and a visible stale label.
- Recording gap: 'Some requests may be missing because recording was interrupted.' Show available data without implying completeness.
- Small sample: display completed-response count beside p95; avoid dramatic trend percentages without a valid comparison population.

Overview 5xx rate uses completed responses as its denominator; interrupted requests appear separately in logs/analytics. Health probes are excluded from traffic charts. Real requests to the sample upstream are labeled 'sample service traffic' where relevant; its fictional response content is not described as production data.

## 8. Interaction and accessibility

Use 120–180 ms opacity/color transitions and modest dialog/drawer motion. Honor prefers-reduced-motion; charts do not animate continuously or replay during every poll. No animation should delay an operation or conceal a state change.

All controls have labels; dialogs trap focus, support Escape where appropriate, and restore focus to the trigger. Use visible 2 px focus outlines with offset. Navigation uses landmarks and aria-current. Tables have column headers/captions; sorting controls state their direction. Inline errors use aria-describedby, and important submit results are announced politely. Toasts supplement persistent page/form feedback, never replace it.

Use semantic buttons/links and disabled/loading states that prevent duplicate mutations. Show a spinner only after an operation starts, preserve layout while loading, and provide cancellation for tester requests. Auth expiry clears sensitive client state and leads to login with a safe return destination.

Dates use a consistent readable format and explicit timezone in analytical views. Durations use ms until seconds improve clarity. Bytes have units. IDs have copy controls and truncation with accessible full text. Tooltips cannot be the only place important instructions appear.

## 9. UI acceptance and future work

Before calling the UI complete, manually run registration/login, route creation/edit/archive, key reveal/revocation, successful/failed/limited tester requests, filtered logs, empty analytics, stale health, and logout at the required sizes. Use keyboard-only navigation, zoom, reduced-motion mode, and a contrast check. Check console/hydration errors and visible loading/error states against a stopped backend.

Future enhancements: complete light theme, saved non-sensitive tester presets, command palette, richer accessible chart exploration, custom themes, and team navigation. Do not render disabled placeholders advertising these features in the MVP.

## Phase 5 current checkpoint (supersedes earlier phase scope)

The current user task is Secure Reverse Proxy Engine, stopping before gateway rate limiting/analytics. Existing UUID route namespace maps the bare gateway endpoint to the stored service path; optional plain suffix is appended then revalidated. Native Node HTTP streams enforce 1 MiB upload/2 MiB response caps, absolute deadlines, cancellation, response/media/redirect policy, and minimal allowlisted headers. X-API-Key only; live DB validation of digest, expiry, revocation, route/owner binding, and route state. No positive cache or sample bypass. Exact literal sample loopback target only; external hostnames/HTTPS catalog expansion requires a later reviewed policy. Startup rejects non-loopback API_HOST. Direct API gateway URLs are shown in Routes; no Next rewrite. No migration/dependency change. Existing manual numeric fixes preserved. Gateway rate settings are saved but not enforced; public exposure forbidden until limits exist. See README Phase 5 for exact private-key PowerShell testing and limitations.
