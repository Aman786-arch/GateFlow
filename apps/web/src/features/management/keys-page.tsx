"use client";
import Link from "next/link";
import { flushSync } from "react-dom";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createdKeyResponseSchema, keyInputSchema, keyResponseSchema, keysResponseSchema, routesResponseSchema, type ApiKey } from "@gateflow/contracts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import { managementRequest, messageOf } from "./api";
import { useCollection } from "./use-collection";
import { Copy, KeyRound, RefreshCw, ShieldCheck } from "lucide-react";
import { EmptyState, Notice, StatusBadge } from "@/components/ui/feedback";

export function KeysPage({ initialRouteId = "" }: { initialRouteId?: string }) {
  const routes = useCollection("/routes", routesResponseSchema);
  const [filter, setFilter] = useState(initialRouteId);
  const list = useCollection(`/api-keys${filter ? `?routeId=${encodeURIComponent(filter)}` : ""}`, keysResponseSchema);
  const [routeId, setRouteId] = useState(initialRouteId);
  const [name, setName] = useState("");
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [reveal, setReveal] = useState<{ name: string; plaintext: string } | null>(null);
  const [copyState, setCopyState] = useState("");
  const [revoke, setRevoke] = useState<ApiKey | null>(null);
  const creating = useRef<AbortController | null>(null);
  useEffect(() => {
    const clear = () => { flushSync(() => { setReveal(null); setCopyState(""); }); creating.current?.abort(); };
    const visibility = () => { if (document.visibilityState === "hidden") clear(); };
    window.addEventListener("pagehide", clear);
    window.addEventListener("gateflow:clear-secrets", clear);
    document.addEventListener("visibilitychange", visibility);
    return () => { creating.current?.abort(); window.removeEventListener("pagehide", clear); window.removeEventListener("gateflow:clear-secrets", clear); document.removeEventListener("visibilitychange", visibility); };
  }, []);
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setSuccess("");
    const input = keyInputSchema.safeParse({ name, expiresInDays: days });
    if (!input.success || !routeId) { setError("Select an owned route, a name of 1–80 characters, and an expiry of 1–90 days."); return; }
    const request = new AbortController(); creating.current = request;
    setBusy(true);
    try {
      const response = await managementRequest(`/routes/${encodeURIComponent(routeId)}/api-keys`, createdKeyResponseSchema, { method: "POST", body: input.data, signal: request.signal });
      if (request.signal.aborted) { setError("Creation was interrupted. Refresh the key list; revoke any key whose secret you did not save before creating another."); return; }
      setReveal({ name: response.data.key.name, plaintext: response.data.plaintext }); setCopyState(""); setName("");
      setSuccess("Key created. Save its secret in a safe place; it cannot be retrieved later."); await list.refresh();
    } catch (failure) { setError(messageOf(failure)); } finally { setBusy(false); }
  }
  async function confirmRevoke() {
    if (!revoke) return;
    setBusy(true); setError(""); setSuccess("");
    try { await managementRequest(`/api-keys/${revoke.id}/revoke`, keyResponseSchema, { method: "POST" }); setRevoke(null); setSuccess("Key revoked permanently."); await list.refresh(); }
    catch (failure) { setError(messageOf(failure)); } finally { setBusy(false); }
  }
  async function copy() {
    if (!reveal) return;
    try { await navigator.clipboard.writeText(reveal.plaintext); setCopyState("Copied. Your clipboard now contains this secret."); }
    catch { setCopyState("Clipboard access failed. Select and copy the secret manually before closing."); }
  }
  return <main id="main-content" tabIndex={-1} className="workspace-page">
    <div><p className="eyebrow">Access control</p><h1 className="page-title">API Keys</h1><p className="page-description">One key. One route. Issue scoped credentials with independent quotas, and revoke access when you’re done.</p></div>
    <Card className="p-5 sm:p-6"><div className="form-heading"><KeyRound aria-hidden="true" /><div><h2>Create API key</h2><p>The secret is shown once. Only its hash is stored.</p></div></div>
      <form onSubmit={create} className="mt-5 space-y-5" aria-busy={busy} aria-describedby="key-error">
        <fieldset disabled={busy} className="grid gap-5 md:grid-cols-3">
          <label className="form-label">Route<select required className="auth-input" value={routeId} onChange={(event) => setRouteId(event.target.value)}><option value="">Select a route</option>{initialRouteId && !routes.rows.some((route) => route.id === initialRouteId) && <option value={initialRouteId}>Selected route (checking access)</option>}{routes.rows.map((route) => <option key={route.id} value={route.id}>{route.name} · {route.path}{route.enabled ? "" : " (disabled)"}</option>)}</select></label>
          <label className="form-label">Key name<input required maxLength={80} className="auth-input" value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label className="form-label">Expires after (days)<input required type="number" min={1} max={90} className="auth-input" value={Number.isFinite(days) ? days : ""} onChange={(event) => setDays(event.target.valueAsNumber)} /></label>
        </fieldset>
        <p id="key-error" role="alert" className="text-sm text-destructive">{!revoke && error}</p>
        <Button type="submit" disabled={busy || routes.loading || Boolean(routes.error) || !routeId}>{busy ? "Working…" : "Create key"}</Button>
      </form>
      {routes.loading && <p role="status" className="mt-3 text-sm text-muted-foreground">Loading owned routes…</p>}
      {routes.error && <div role="alert" className="mt-3 text-sm text-destructive">{routes.error}<Button variant="ghost" onClick={() => void routes.refresh()}>Retry routes</Button></div>}
      {!routes.loading && !routes.error && routes.rows.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Create a route first. <Link href="/routes" className="text-link underline">Open Routes</Link></p>}
      {routes.cursor && <Button variant="ghost" disabled={routes.loading} onClick={() => void routes.more()}>Load more route choices</Button>}
    </Card>
    {success && <Notice tone="success">{success}</Notice>}
    <section aria-labelledby="keys-title" aria-busy={list.loading}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 id="keys-title" className="text-sm font-semibold">Your API keys</h2><div className="flex flex-wrap gap-3"><label className="text-sm"><span className="sr-only">Filter keys by route</span><select className="auth-input flush-input" value={filter} disabled={busy} onChange={(event) => setFilter(event.target.value)}><option value="">All routes, including archived</option>{initialRouteId && !routes.rows.some((route) => route.id === initialRouteId) && <option value={initialRouteId}>Selected route</option>}{routes.rows.map((route) => <option key={route.id} value={route.id}>{route.name}</option>)}</select></label><Button variant="outline" disabled={list.loading || busy} onClick={() => void list.refresh()}><RefreshCw aria-hidden="true" />Refresh</Button></div></div>
      {list.loading && <p role="status" className="mb-3 text-sm text-muted-foreground">Loading API keys…</p>}
      {list.error && <p role="alert" className="mb-3 text-sm text-destructive">{list.error} Any rows shown may be stale.</p>}
      {list.observedAt > 0 && <p className="mb-3 text-xs text-muted-foreground">Status as of last successful refresh: {new Date(list.observedAt).toISOString().replace("T", " ").slice(0, 19)} UTC. Refresh to check expiry.</p>}
      {!list.loading && !list.error && list.rows.length === 0 && <EmptyState title="No keys in this view">Create a key for an owned route, or choose a different route filter.</EmptyState>}
      {list.rows.length > 0 && <div role="region" aria-label="Your API key metadata" tabIndex={0} className="table-region"><table><caption className="sr-only">API key metadata; plaintext secrets cannot be recovered here</caption><thead><tr><th>Name / prefix</th><th>Route</th><th>Expiry (UTC)</th><th>Status</th><th>Action</th></tr></thead><tbody>{list.rows.map((key) => <tr key={key.id}><td><p className="font-medium">{key.name}</p><code className="text-xs text-muted-foreground">{key.displayPrefix}…</code></td><td>{key.routeName}{key.routeArchived && <p className="text-xs text-muted-foreground">Archived route</p>}</td><td>{key.expiresAt.slice(0, 19).replace("T", " ")}</td><td><StatusBadge tone={key.revokedAt ? "danger" : new Date(key.expiresAt).getTime() <= list.observedAt ? "warning" : "success"}>{key.revokedAt ? "Revoked" : new Date(key.expiresAt).getTime() <= list.observedAt ? "Expired" : "Active"}</StatusBadge></td><td><Button variant="outline" disabled={busy || Boolean(key.revokedAt)} onClick={() => { setError(""); setRevoke(key); }}>Revoke<span className="sr-only"> {key.name}</span></Button></td></tr>)}</tbody></table></div>}
      {list.cursor && <Button className="mt-4" variant="outline" disabled={list.loading || busy} onClick={() => void list.more()}>Load more keys</Button>}
    </section>
    {reveal && <Modal title={`Save ${reveal.name}`} onClose={() => { setReveal(null); setCopyState(""); }}><div className="mb-5 flex items-center gap-2 text-sm text-warning"><ShieldCheck aria-hidden="true" className="size-4" />One-time secret reveal</div><p className="mb-4 text-sm leading-6 text-muted-foreground">This is the only reveal. Closing, leaving this page, hiding this tab, or signing out clears this secret from the app. Keep it out of URLs, logs, and screenshots.</p><label className="text-sm">New API key<textarea className="auth-input min-h-28 break-all font-mono text-sm" readOnly value={reveal.plaintext} spellCheck={false} /></label><Button className="mt-4 w-full" onClick={() => void copy()}><Copy aria-hidden="true" />Copy key</Button><p role="status" className="mt-3 text-sm text-link">{copyState}</p></Modal>}
    {revoke && <Modal title={`Revoke ${revoke.name}?`} busy={busy} onClose={() => { setRevoke(null); setError(""); }}><p className="mb-4 text-sm leading-6 text-muted-foreground">This permanently revokes the key for {revoke.routeName}. It cannot be restored. Generate a new key if access is needed again.</p><p role="alert" className="mb-3 text-sm text-destructive">{error}</p><Button variant="danger" disabled={busy} onClick={() => void confirmRevoke()}>{busy ? "Revoking…" : "Revoke key"}</Button></Modal>}
  </main>;
}

