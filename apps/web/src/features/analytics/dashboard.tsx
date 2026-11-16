"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { analyticsResponseSchema, analyticsRangeSchema, type AnalyticsData, type AnalyticsRange } from "@gateflow/contracts";
import { managementRequest, messageOf } from "@/features/management/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
const number = (value: number | null, suffix = "") => value === null ? "—" : `${value.toLocaleString(undefined,{ maximumFractionDigits: 1 })}${suffix}`;
const utc = (value: string) => value.replace("T"," ").slice(0,19);
export function AnalyticsDashboard() {
  const [range,setRange] = useState<AnalyticsRange>("24h");
  const [data,setData] = useState<AnalyticsData | null>(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const load = useCallback(() => {
    controller.current?.abort(); const request = new AbortController(); controller.current = request;
    return managementRequest(`/analytics?range=${range}`,analyticsResponseSchema,{ signal: request.signal }).then((response) => {
      if (!request.signal.aborted) { setData(response.data); setError(""); }
    }).catch((failure: unknown) => { if (!request.signal.aborted) setError(messageOf(failure)); }).finally(() => { if (!request.signal.aborted) setLoading(false); });
  },[range]);
  useEffect(() => { void load(); return () => controller.current?.abort(); },[load]);
  const current = data?.range === range ? data : null;
  const refresh = () => { setLoading(true); setError(""); void load(); };
  return <section className="space-y-6" aria-labelledby="analytics-title" aria-busy={loading}>
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow">Actual gateway traffic</p><h1 id="analytics-title" className="page-title">Workspace overview</h1><p className="page-description">Recorded requests, completed-response performance, and rate-limit outcomes.</p></div><div className="flex flex-wrap items-end gap-3"><label className="form-label">Time range<select className="auth-input" value={range} onChange={(e) => { setRange(analyticsRangeSchema.parse(e.target.value)); setLoading(true); setError(""); }}><option value="1h">Last hour</option><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option></select></label><Button variant="outline" disabled={loading} onClick={refresh}>{loading ? "Refreshing…" : "Refresh analytics"}</Button></div></div>
    {loading && <p role="status" className="text-sm text-muted-foreground">Loading recorded traffic…</p>}
    {error && <p role="alert" className="rounded-lg border border-destructive p-4 text-sm text-destructive">{error} {current ? "The data below is stale." : "No metrics are shown for the failed query."} <Button variant="ghost" disabled={loading} onClick={refresh}>Retry</Button></p>}
    {current && <>
      <div className="text-xs leading-6 text-muted-foreground"><p>{utc(current.from)} to {utc(current.to)} UTC · Refreshed {utc(current.refreshedAt)} UTC.</p><p>Recorded known-route requests only. No history is backfilled. Retention is manual; seven days is a query range, not a deletion policy.</p></div>
      {(current.recording.unconfirmed > 0 || current.recording.pending > 0) && <p role="status" className="rounded-lg border border-border bg-secondary p-4 text-sm">Recording may be incomplete: {current.recording.unconfirmed} writes dropped or unconfirmed, {current.recording.pending} pending since {utc(current.recording.since)} UTC. A timed-out write may still commit. These process-local counters reset on restart and may forget inactive owners.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
        ["Recorded requests",number(current.metrics.total),`${current.metrics.completed} completed · ${current.metrics.interrupted} interrupted`],
        ["Success rate",number(current.metrics.successRate,"%"),"Completed HTTP 2xx / all completed responses"],
        ["Average latency",number(current.metrics.averageLatencyMs," ms"),"Completed responses; includes gateway and upstream time"],
        ["Rate-limited requests",number(current.metrics.rateLimited),"Completed HTTP 429 responses"],
      ].map(([label,value,help]) => <Card key={label} className="p-5"><h2 className="text-sm text-muted-foreground">{label}</h2><p className="my-4 text-3xl font-semibold tabular-nums">{value}</p><p className="text-xs leading-5 text-muted-foreground">{help}</p></Card>)}</div>
      <p className="text-sm text-muted-foreground">Completed HTTP errors: {current.metrics.errors4xx} client errors (4xx, including 429) · {current.metrics.errors5xx} server errors (5xx).</p>
      {current.metrics.total === 0 ? <Card className="p-6"><h2 className="font-semibold">No recorded requests in this time range</h2><p className="mt-2 text-sm text-muted-foreground">Send a request through an owned gateway route, then refresh. Pre-telemetry traffic cannot appear here.</p></Card> : <Charts data={current} />}
      <section><h2 className="mb-3 font-semibold">Per-route performance</h2><p className="mb-3 text-xs text-muted-foreground">Top 100 routes by recorded requests, including archived routes. Names reflect current configuration.</p><div className="table-region" role="region" aria-label="Per-route performance" tabIndex={0}><table><caption className="sr-only">Recorded route performance</caption><thead><tr><th>Route</th><th>Requests</th><th>Success</th><th>Average latency</th><th>4xx / 5xx</th><th>429 / interrupted</th></tr></thead><tbody>{current.routes.map((row) => <tr key={row.routeId}><td>{row.routeName}<p className="text-xs text-muted-foreground">{row.routeId}</p></td><td>{row.total}</td><td>{number(row.successRate,"%")}</td><td>{number(row.averageLatencyMs," ms")}</td><td>{row.errors4xx} / {row.errors5xx}</td><td>{row.rateLimited} / {row.interrupted}</td></tr>)}</tbody></table>{current.routes.length === 0 && <p className="p-5 text-sm text-muted-foreground">No route performance recorded.</p>}</div></section>
      <section><h2 className="mb-3 font-semibold">Recent requests</h2><div className="table-region" role="region" aria-label="Recent request metadata" tabIndex={0}><table><caption className="sr-only">Latest 20 recorded requests in the range</caption><thead><tr><th>Started (UTC)</th><th>Route / request ID</th><th>Method</th><th>Status</th><th>Latency</th><th>Outcome</th></tr></thead><tbody>{current.recent.map((row) => <tr key={row.id}><td>{utc(row.startedAt)}</td><td>{row.routeName}<p className="text-xs text-muted-foreground">{row.id}</p></td><td>{row.method}</td><td>{row.httpStatus ?? "—"}{!row.responseCompleted && " (interrupted)"}</td><td>{number(row.durationMs," ms")}</td><td>{row.outcome.replaceAll("_"," ")}</td></tr>)}</tbody></table>{current.recent.length === 0 && <p className="p-5 text-sm text-muted-foreground">No recent requests recorded.</p>}</div></section>
      <p className="text-xs leading-5 text-muted-foreground">Telemetry is best effort and can be lost on crashes, write failures, or saturation. Management requests and infrastructure probes are excluded. No completeness or automatic retention guarantee.</p>
    </>}
  </section>;
}
function Charts({ data }: { data: AnalyticsData }) {
  const max = Math.max(1,...data.traffic.map((row) => row.requests)); const width = 600/data.traffic.length;
  return <div className="grid gap-5 xl:grid-cols-2"><Card className="p-5"><h2 className="font-semibold">Request traffic</h2><p className="mt-2 text-xs text-muted-foreground">Requests per {data.range === "1h" ? "minute" : data.range === "24h" ? "15 minutes" : "hour"} · UTC · peak {max}</p><svg role="img" aria-label={`Request traffic: ${data.metrics.total} recorded requests. Exact counts are in the following table.`} viewBox="0 0 600 180" className="my-5 w-full"><line x1="0" y1="175" x2="600" y2="175" stroke="var(--border)" />{data.traffic.map((row,index) => <rect key={row.startedAt} x={index*width} y={175-row.requests/max*160} width={Math.max(.5,width-1)} height={row.requests/max*160} fill="var(--primary)"><title>{utc(row.startedAt)} UTC: {row.requests} requests</title></rect>)}</svg><div className="flex justify-between gap-2 text-xs text-muted-foreground"><span>{utc(data.from)} UTC</span><span>{utc(data.to)} UTC</span></div><details className="mt-4 text-sm"><summary className="min-h-11 cursor-pointer py-3">View exact traffic counts</summary><div className="max-h-64 overflow-auto"><table className="w-full text-left text-xs"><caption className="sr-only">Request counts per bucket</caption><thead><tr><th>Bucket start (UTC)</th><th>Requests</th></tr></thead><tbody>{data.traffic.map((row) => <tr key={row.startedAt}><td>{utc(row.startedAt)}</td><td>{row.requests}</td></tr>)}</tbody></table></div></details></Card><Card className="p-5"><h2 className="font-semibold">Response status distribution</h2><p className="mt-2 text-xs text-muted-foreground">Completed status classes; interrupted requests are separate.</p><ul className="mt-6 space-y-5">{data.distribution.map((group) => <li key={group.category}><div className="mb-2 flex justify-between text-sm"><span>{group.category}</span><span>{group.requests} requests</span></div><div className="h-3 overflow-hidden rounded bg-secondary" aria-hidden="true"><div className="h-full bg-primary" style={{ width: `${group.requests/data.metrics.total*100}%` }} /></div></li>)}</ul></Card></div>;
}
