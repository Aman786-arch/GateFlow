# GateFlow — Design system and user experience

## Phase 9 implementation, 2026-11-17

This is the current frontend specification. It replaces the older blue foundation palette and expanded page proposals. Phase 9 redesigns the working local application; it does not change backend behavior, introduce traffic fixtures, or authorize deployment. [PRD.md](PRD.md) defines product behavior, [DATABASE.md](DATABASE.md) defines analytics populations, and [TASKS.md](TASKS.md) records verification and outstanding acceptance checks.

GateFlow should feel like a focused developer infrastructure product: precise type, compact controls, quiet surfaces, clear boundaries, and useful request information. The original gate-and-arrow mark connects the landing diagram, authentication pages and workspace. There are no gradients, glow effects, animated charts, decorative metric values, or downloaded assets.

## Tokens and typography

The source of truth is `apps/web/src/app/globals.css`, mapped to Tailwind and the existing source-owned Button/Card primitives.

| Token | Value | Usage |
| --- | --- | --- |
| background | #09090B | Near-black canvas |
| card | #141417 | Elevated panels and tables |
| popover | #1C1C21 | Reserved elevated surface |
| secondary | #202025 | Quiet hover/support surfaces |
| border | #27272A | Decorative separators |
| input | #71717A | Visible control boundaries |
| foreground | #FAFAFA | Main text |
| muted-foreground | #A1A1AA | Supporting text |
| primary | #8B5CF6 | Brand mark, chart bars and selected accents |
| primary-button | #7C3AED | White-text action fill; darker for contrast |
| link / ring | #C4B5FD | Readable links and focus outlines |
| success | #86EFAC | Successful/connected/active state |
| warning | #FCD34D | Rate limits, expiry and caution |
| destructive | #FDA4AF | Errors and revocation |

Use Segoe UI Variable / Segoe UI / system sans, with Cascadia Code / SFMono-Regular / Consolas / system monospace for endpoints, methods, secret fields and technical values. These fonts are local fallbacks; Geist is not downloaded or bundled. No network font dependency is introduced.

Workspace titles are 28px, section/form titles 14–16px, body 14px, table data 13px and supporting text 12px. Small 10–11px labels are reserved for nonessential eyebrows, chart annotations and badges; critical instructions stay in body text. KPIs use tabular monospace numerals at 22–28px. Landing typography scales from 38px to 62px. Controls are at least 44px tall, panels have 8px corners, controls 6px and dialogs 12px. Use a 4px spacing rhythm and 20–24px panel padding. Shadows belong only to modal overlays.

Palette calculations executed during this phase: white on action fill 5.70:1, muted text on card 7.17:1, link text on card 9.96:1, control border against card 3.80:1. Primary violet against card is 4.34:1, so ordinary small text uses the lighter link token. These scoped checks do not certify all rendered states or accessibility conformance.

## Pages and layout

- **Landing `/`:** original wordmark, working authentication/workspace links, a labeled architecture diagram and three explanations of implemented capabilities. The diagram is explicitly not live traffic. The home page no longer redirects directly to Overview.
- **Login and registration:** a two-column identity/form layout at desktop sizes and a focused single column on smaller screens. Visible email/password labels, a named password visibility toggle, autofill hints, validation/server feedback, busy submission and registration success remain functional. Password visibility resets when a server attempt clears the password. No fake social login or password recovery controls.
- **Shared workspace:** 232px sticky sidebar from 1024px upward; a native disclosure menu below that breakpoint. Only Overview, Routes and API Keys appear. Active navigation has text, color and an inset indicator. The header shows the current section, signed-in email and functional logout. The environment label describes loopback operation, not service health.
- **Overview:** four compact KPIs, manual refresh and 1h/24h/7d selection, traffic bars, labeled status distribution, route performance and recent safe request metadata. Actual infrastructure observations appear in a compact three-service panel with timestamps and unavailable/degraded states.
- **Routes:** labeled create/edit form, configured service choices, method controls, units for quotas/deadlines, real route rows, semantic enabled badges, and named archive confirmation. Gateway endpoints are selectable and copyable; a disclosure provides a copyable PowerShell command with a placeholder key only. Existing edit, toggle, pagination and ownership behavior are preserved.
- **API Keys:** route filter, issuance form, safe prefix/expiry/status table, revoke confirmation and one-time reveal. Distinct active, expired and revoked badges include text. No list can retrieve a plaintext key.

Page width is capped at 1440px. Padding is 16px on mobile and 28px at wider sizes. Charts and service columns stack; KPIs use two columns below desktop and four above. Table overflow is confined to labeled, keyboard-focusable regions. Long technical values wrap inside their cells. No unrelated navigation, settings, light-theme switch, notification bell, global search, tester or additional analytics pages are added.

## Real data, states and interaction

Data still flows through the existing authenticated Express endpoints. Next.js does not query PostgreSQL or manufacture chart values. Forms preserve useful non-secret input on recoverable errors. Inline Notice, StatusBadge and EmptyState components unify success, error, warning and first-use messages. Loading is explicit; retained data after a failed refresh is labeled stale. Failed service refreshes do not present old observations as current health.

Analytics preserves its existing semantics: recorded known-route requests only, completed 2xx/all completed for success rate, completed responses for mean latency, completed HTTP 429 for rate limits, and interruptions reported separately. A zero-event window displays zero requests with em dashes for undefined success/latency. No historic traffic is backfilled. Health probes and management requests are excluded. The landing architecture illustration is not a synthetic analytics preview.

Traffic uses a lightweight SVG with fixed-height plotting, readable HTML tick labels, per-bucket titles and an expandable exact-count table. Distribution rows show both count and percentage with a labeled category, so color is not the only signal. There is no chart library, client aggregation substitute, interpolation of missing history, or animated polling.

Telemetry remains best effort: at most four unresolved inserts, no queue/retries, bounded confirmation time and safe owner diagnostics. Drops, outages and process restarts can create gaps. Seven days is the largest query range, not a deletion policy. Retention remains manual and separately authorized. These backend limitations are unchanged; consult DATABASE.md and ARCHITECTURE.md for exact populations and bounds.

## Security and accessibility boundaries

The dynamic authenticated layout, client session checks, no-store requests, CSRF protections, ownership rules and logout behavior are retained. API keys remain in transient component memory and clear on close/navigation/tab hiding/session failure/logout. A copy action necessarily puts a secret in the OS clipboard; the success message says so. The app cannot promise to clear clipboard history. Never capture a reveal dialog or paste its secret into documentation, logs, URLs or browser storage.

Native modal dialogs retain focus containment, initial focus on Close, Escape handling and trigger restoration. Close is disabled while a destructive request is pending. Archive explains retained history and key revocation; revoke never offers an unsupported undo. Endpoint/example copy failures offer manual selection.

Every page has a main-content target for the keyboard skip link. Inputs have visible labels or an accessible name, icons are decorative or named through their button, and focused links/controls show a visible ring/outline. Status text accompanies colors. CSS limits transitions to short color changes and a small service-check spinner; reduced-motion preferences disable smooth scrolling and effectively remove animation/transitions. No expensive background effects are used.

## Verification and acceptance

Headless Chrome checks cover the production landing/login/register pages at 360, 768 and 1440px: document width, labels/main targets, keyboard access to the skip link, native required validation, password show/hide, reduced motion, console/runtime errors, and unauthenticated redirects from all three protected pages. Desktop/mobile landing and login screenshots were inspected. These checks use a separate temporary profile, no account credentials and no mutations against live data. The browser renderer requires execution outside the agent sandbox; no application security setting was disabled.

Still requiring manual verification: authenticated Overview/Routes/API Keys at all three widths, 200% browser zoom, mobile menu keyboard behavior, populated table scrolling, actual mutations, clipboard permission success/failure, modal focus restoration, secret removal on tab hiding/logout, assistive-technology announcements, and degraded service interactions. Public-page browser checks and passing backend tests are not evidence that these journeys were exercised. TASKS.md contains exact steps and final command outcomes.

Study concepts: semantic design tokens, responsive grid and overflow containment, server/client component boundaries, native dialog focus, live regions, reduced motion, and honest visualization of incomplete data. No deployment or production-readiness claim accompanies this redesign.
