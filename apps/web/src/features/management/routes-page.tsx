"use client";
import Link from "next/link";
import { GatewayExample } from "./gateway-example";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { routeInputSchema, routeResponseSchema, routesResponseSchema, servicesResponseSchema, type ApiRoute, type RouteInput, type TrustedService } from "@gateflow/contracts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { emptyResponse, managementRequest, messageOf } from "./api";
import { useCollection } from "./use-collection";
import { Route as RouteIcon, RefreshCw } from "lucide-react";
import { EmptyState, Notice, StatusBadge } from "@/components/ui/feedback";

const defaults: RouteInput = { name: "", path: "/products", upstreamServiceId: "sample-catalog", methods: ["GET"], rateLimitPerMinute: 60, timeoutMs: 5000, enabled: true };
export function RoutesPage({ gatewayOrigin }: { gatewayOrigin: string }) {
  const list = useCollection("/routes", routesResponseSchema);
  const [services, setServices] = useState<TrustedService[]>([]);
  const [serviceError, setServiceError] = useState("");
  const [draft, setDraft] = useState<RouteInput>(defaults);
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [archive, setArchive] = useState<ApiRoute | null>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void managementRequest("/upstreams", servicesResponseSchema, { signal: controller.signal }).then((response) => { if (!controller.signal.aborted) setServices(response.data); }).catch((failure: unknown) => { if (!controller.signal.aborted) setServiceError(messageOf(failure)); });
    return () => controller.abort();
  }, []);
  const selected = services.find((service) => service.id === draft.upstreamServiceId);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSuccess("");
    const input = routeInputSchema.safeParse(draft);
    if (!input.success) { setError(input.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(" ")); return; }
    setBusy(true);
    try {
      await managementRequest(editing ? `/routes/${editing}` : "/routes", routeResponseSchema, { method: editing ? "PATCH" : "POST", body: input.data });
      setSuccess(editing ? "Route updated." : "Route created. You can now issue a key."); setDraft(defaults); setEditing(null); await list.refresh();
    } catch (failure) { setError(messageOf(failure)); } finally { setBusy(false); }
  }
  async function toggle(route: ApiRoute) {
    setBusy(true); setError(""); setSuccess("");
    try { await managementRequest(`/routes/${route.id}`, routeResponseSchema, { method: "PATCH", body: { enabled: !route.enabled } }); setSuccess(route.enabled ? "Route disabled." : "Route enabled."); await list.refresh(); }
    catch (failure) { setError(messageOf(failure)); } finally { setBusy(false); }
  }
  async function confirmArchive() {
    if (!archive) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      await managementRequest(`/routes/${archive.id}`, emptyResponse, { method: "DELETE" });
      if (editing === archive.id) { setEditing(null); setDraft(defaults); }
      setArchive(null); setSuccess("Route archived and its keys revoked."); await list.refresh();
    } catch (failure) { setError(messageOf(failure)); } finally { setBusy(false); }
  }
  return <main id="main-content" tabIndex={-1} className="workspace-page">
    <div><p className="eyebrow">Gateway configuration</p><h1 className="page-title">Routes</h1><p className="page-description">A deliberate path to your upstream. Configure destinations, methods and the limits every key follows.</p></div>
    <Card className="p-5 sm:p-6"><div className="form-heading"><RouteIcon aria-hidden="true" /><div><h2>{editing ? "Edit route" : "Create route"}</h2><p>Only operator-approved services can receive traffic.</p></div></div>
      {serviceError && <p role="alert" className="mt-3 text-sm text-destructive">{serviceError} Reload this page to retry loading services.</p>}
      <form ref={form} onSubmit={save} className="mt-5 space-y-5" aria-busy={busy} aria-describedby="route-error">
        <fieldset disabled={busy} className="grid gap-5 md:grid-cols-2">
          <label className="form-label">Route name<input className="auth-input" required maxLength={80} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="form-label">Trusted service<select className="auth-input" required value={draft.upstreamServiceId} onChange={(e) => setDraft({ ...draft, upstreamServiceId: e.target.value, methods: ["GET"] })}>{services.length === 0 && <option value="">Loading services…</option>}{services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}</select></label>
          <label className="form-label md:col-span-2">Service path<input className="auth-input font-mono" required maxLength={200} value={draft.path} onChange={(e) => setDraft({ ...draft, path: e.target.value })} aria-describedby="path-help" /><span id="path-help" className="mt-2 block text-xs font-normal text-muted-foreground">{selected?.pathHelp ?? "Select a configured service."} Paths use plain segments, with no URLs, query, or trailing slash. An active path is unique within your account.</span></label>
          <label className="form-label">Rate limit (requests per key per minute)<input className="auth-input" type="number" required min={1} max={120} value={Number.isFinite(draft.rateLimitPerMinute) ? draft.rateLimitPerMinute : ""} onChange={(e) => setDraft({ ...draft, rateLimitPerMinute: e.target.valueAsNumber })} /></label>
          <label className="form-label">Timeout (milliseconds)<input className="auth-input" type="number" required min={1000} max={10000} step={1} value={Number.isFinite(draft.timeoutMs) ? draft.timeoutMs : ""} onChange={(e) => setDraft({ ...draft, timeoutMs: e.target.valueAsNumber })} /></label>
          <fieldset><legend className="form-label">Allowed HTTP methods</legend><div className="mt-2 flex flex-wrap gap-4">{selected?.methods.map((method) => <label key={method} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.methods.includes(method)} onChange={(e) => setDraft({ ...draft, methods: e.target.checked ? [...draft.methods, method] : draft.methods.filter((item) => item !== method) })} />{method}</label>)}</div></fieldset>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />Enabled</label>
        </fieldset>
        <p id="route-error" role="alert" className="text-sm text-destructive">{!archive && error}</p>
        <div className="flex flex-wrap gap-3"><Button disabled={busy || services.length === 0} type="submit">{busy ? "Saving…" : editing ? "Save changes" : "Create route"}</Button>{editing && <Button type="button" variant="outline" disabled={busy} onClick={() => { setEditing(null); setDraft(defaults); setError(""); }}>Cancel edit</Button>}</div>
      </form>
    </Card>
    {success && <Notice tone="success">{success}</Notice>}
    <section aria-labelledby="routes-title" aria-busy={list.loading}>
      <div className="mb-4 flex items-center justify-between gap-3"><h2 id="routes-title" className="text-sm font-semibold">Your routes</h2><Button variant="outline" onClick={() => void list.refresh()} disabled={list.loading || busy}><RefreshCw aria-hidden="true" />Refresh</Button></div>
      {list.loading && <p role="status" className="mb-3 text-sm text-muted-foreground">Loading routes…</p>}
      {list.error && <p role="alert" className="mb-3 text-sm text-destructive">{list.error} Any rows shown may be stale.</p>}
      {!list.loading && !list.error && list.rows.length === 0 && <EmptyState title="Your first route starts here">Choose a trusted service above, then issue a key to send your first request.</EmptyState>}
      {list.rows.length > 0 && <div role="region" aria-label="Your route configurations" tabIndex={0} className="table-region"><table><caption className="sr-only">Owned active route configurations</caption><thead><tr><th>Name / path</th><th>Methods / limit</th><th>Status</th><th>Actions</th></tr></thead><tbody>{list.rows.map((route) => <tr key={route.id}><td><p className="font-medium">{route.name}</p><code className="text-xs text-muted-foreground">{route.path}</code><GatewayExample endpoint={`${gatewayOrigin}/gateway/${route.id}`} /></td><td><code className="text-xs">{route.methods.join(" · ")}</code><p className="mt-2 font-mono text-xs text-muted-foreground">{route.rateLimitPerMinute}/minute · {route.timeoutMs} ms</p></td><td><StatusBadge tone={route.enabled ? "success" : "neutral"}>{route.enabled ? "Enabled" : "Disabled"}</StatusBadge></td><td><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => { setEditing(route.id); setDraft({ name: route.name, path: route.path, upstreamServiceId: route.upstreamServiceId, methods: route.methods, rateLimitPerMinute: route.rateLimitPerMinute, timeoutMs: route.timeoutMs, enabled: route.enabled }); setError(""); form.current?.scrollIntoView({ block: "center" }); form.current?.querySelector("input")?.focus(); }}>Edit<span className="sr-only"> {route.name}</span></Button><Button variant="outline" disabled={busy} onClick={() => void toggle(route)}>{route.enabled ? "Disable" : "Enable"}<span className="sr-only"> {route.name}</span></Button><Link className="inline-flex min-h-11 items-center px-2 text-link underline" href={`/api-keys?routeId=${route.id}`}>Keys<span className="sr-only"> for {route.name}</span></Link><Button variant="ghost" disabled={busy} onClick={() => { setError(""); setArchive(route); }}>Archive<span className="sr-only"> {route.name}</span></Button></div></td></tr>)}</tbody></table></div>}
      <p className="mt-4 text-xs leading-6 text-muted-foreground">Each key has an independent fixed-minute quota. To test Catalog at 5/minute, send six requests: the sixth returns 429. Wait for Retry-After before retrying.</p>{list.cursor && <Button className="mt-4" variant="outline" disabled={list.loading || busy} onClick={() => void list.more()}>Load more routes</Button>}
    </section>
    {archive && <Modal title={`Archive ${archive.name}?`} busy={busy} onClose={() => { setArchive(null); setError(""); }}><p className="mb-5 text-sm leading-6 text-muted-foreground">This disables the route and permanently revokes all of its keys. Its history is retained. The path becomes available for a new route.</p><p role="alert" className="mb-3 text-sm text-destructive">{error}</p><Button variant="danger" disabled={busy} onClick={() => void confirmArchive()}>{busy ? "Archiving…" : "Archive route"}</Button></Modal>}
  </main>;
}
