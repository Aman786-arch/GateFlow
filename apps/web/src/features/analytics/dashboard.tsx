"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { analyticsResponseSchema, analyticsRangeSchema, type AnalyticsData, type AnalyticsRange } from "@gateflow/contracts";
import { managementRequest, messageOf } from "@/features/management/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RefreshCw } from "lucide-react";
import { EmptyState, StatusBadge } from "@/components/ui/feedback";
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
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="eyebrow">Traffic intelligence</p><h1 id="analytics-title" className="page-title">Overview</h1><p className="page-description">Your gateway at a glance. Every metric comes from recorded requests.</p></div><div className="flex flex-wrap items-end gap-3"><label className="form-label">Time range<select className="auth-input" value={range} onChange={(e) => { setRange(analyticsRangeSchema.parse(e.target.value)); setLoading(true); setError(""); }}><option value="1h">Last hour</option><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option></select></label><Button variant="outline" disabled={loading} onClick={refresh}><RefreshCw aria-hidden="true" />{loading ? "Refreshing…" : "Refresh analytics"}</Button></div></div>
    {loading && <p role="status" className="text-sm text-muted-foreground">Loading recorded traffic…</p>}
    {error && <p role="alert" className="rounded-lg border border-destructive p-4 text-sm text-destructive">{error} {current ? "The data below is stale." : "No metrics are shown for the failed query."} <Button variant="ghost" disabled={loading} onClick={refresh}>Retry</Button></p>}
    {current && <>
      <div className="text-xs leading-6 text-muted-foreground"><p>{utc(current.from)} to {utc(current.to)} UTC · Refreshed {utc(current.refreshedAt)} UTC.</p><p>Recorded known-route requests only. No history is backfilled. Retention is manual; seven days is a query range, not a deletion policy.</p></div>
      {(current.recording.unconfirmed > 0 || current.recording.pending > 0) && <p role="status" className="rounded-lg border border-border bg-secondary p-4 text-sm">Recording may be incomplete: {current.recording.unconfirmed} writes dropped or unconfirmed, {current.recording.pending} pending since {utc(current.recording.since)} UTC. A timed-out write may still commit. These process-local counters reset on restart and may forget inactive owners.</p>}
      <div className="metric-grid">{[
        ["Recorded requests",number(current.metrics.total),`${current.metrics.completed} completed · ${current.metrics.interrupted} interrupted`],
        ["Success rate",number(current.metrics.successRate,"%"),"Completed HTTP 2xx / all completed responses"],
        ["Average latency",number(current.metrics.averageLatencyMs," ms"),"Completed responses; includes gateway and upstream time"],
        ["Rate-limited requests",number(current.metrics.rateLimited),"Completed HTTP 429 responses"],
      ].map(([label,value,help]) => <div key={label} className="metric"><h2 className="text-sm text-muted-foreground">{label}</h2><p className="metric-value">{value}</p><p className="text-xs leading-5 text-muted-foreground">{help}</p></div>)}</div>
      <p className="text-sm text-muted-foreground">Completed HTTP errors: {current.metrics.errors4xx} client errors (4xx, including 429) · {current.metrics.errors5xx} server errors (5xx).</p>
      {current.metrics.total === 0 ? <EmptyState title="A quiet window">No recorded requests in this time range. Send a request through an owned route, then refresh. Traffic from before telemetry was enabled cannot appear here.</EmptyState> : <Charts data={current} />}
      <section><h2 className="mb-3 text-sm font-semibold">Per-route performance</h2><p className="mb-3 text-xs text-muted-foreground">Top 100 routes by recorded requests, including archived routes. Names reflect current configuration.</p><div className="table-region" role="region" aria-label="Per-route performance" tabIndex={0}><table><caption className="sr-only">Recorded route performance</caption><thead><tr><th>Route</th><th>Requests</th><th>Success</th><th>Average latency</th><th>4xx / 5xx</th><th>429 / interrupted</th></tr></thead><tbody>{current.routes.map((row) => <tr key={row.routeId}><td>{row.routeName}<p className="text-xs text-muted-foreground">{row.routeId}</p></td><td>{row.total}</td><td>{number(row.successRate,"%")}</td><td className="technical">{number(row.averageLatencyMs," ms")}</td><td>{row.errors4xx} / {row.errors5xx}</td><td>{row.rateLimited} / {row.interrupted}</td></tr>)}</tbody></table>{current.routes.length === 0 && <p className="p-5 text-sm text-muted-foreground">No route performance recorded.</p>}</div></section>
      <section><h2 className="mb-3 text-sm font-semibold">Recent requests</h2><div className="table-region" role="region" aria-label="Recent request metadata" tabIndex={0}><table><caption className="sr-only">Latest 20 recorded requests in the range</caption><thead><tr><th>Started (UTC)</th><th>Route / request ID</th><th>Method</th><th>Status</th><th>Latency</th><th>Outcome</th></tr></thead><tbody>{current.recent.map((row) => <tr key={row.id}><td>{utc(row.startedAt)}</td><td>{row.routeName}<p className="text-xs text-muted-foreground">{row.id}</p></td><td className="technical">{row.method}</td><td><StatusBadge tone={!row.responseCompleted ? "neutral" : row.httpStatus !== null && row.httpStatus >= 500 ? "danger" : row.httpStatus !== null && row.httpStatus >= 400 ? "warning" : "success"}>{row.httpStatus ?? "—"}{!row.responseCompleted && " · interrupted"}</StatusBadge></td><td>{number(row.durationMs," ms")}</td><td>{row.outcome.replaceAll("_"," ")}</td></tr>)}</tbody></table>{current.recent.length === 0 && <p className="p-5 text-sm text-muted-foreground">No recent requests recorded.</p>}</div></section>
      <p className="text-xs leading-5 text-muted-foreground">Telemetry is best effort and can be lost on crashes, write failures, or saturation. Management requests and infrastructure probes are excluded. No completeness or automatic retention guarantee.</p>
    </>}
  </section>;
}
function Charts({ data }: { data: AnalyticsData }) {
  const max = Math.max(1,...data.traffic.map((row) => row.requests));
  const width = 560/data.traffic.length;
  const tone = (category: string) => category === "2xx" ? "var(--success)" : category === "4xx" ? "var(--warning)" : category === "5xx" ? "var(--destructive)" : "var(--muted-foreground)";
  return <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
    <Card className="p-5"><div className="flex items-start justify-between gap-4"><div><h2 className="text-sm font-semibold">Request traffic</h2><p className="mt-2 text-xs text-muted-foreground">Per {data.range === "1h" ? "minute" : data.range === "24h" ? "15 minutes" : "hour"} · UTC</p></div><span className="font-mono text-xs text-muted-foreground">Peak {max}</span></div>
      <div className="my-6 flex gap-3"><div aria-hidden="true" className="flex w-8 shrink-0 flex-col justify-between text-right font-mono text-[11px] text-muted-foreground"><span>{number(max)}</span><span>{number(max/2)}</span><span>0</span></div><svg role="img" aria-label={data.metrics.total + " recorded requests. Exact bucket counts follow below."} viewBox="0 0 560 160" preserveAspectRatio="none" className="h-40 min-w-0 flex-1">
        {[0,.5,1].map((fraction) => <line key={fraction} x1="0" y1={160-fraction*160} x2="560" y2={160-fraction*160} stroke="var(--border)" strokeDasharray={fraction ? "3 5" : undefined} />)}
        {data.traffic.map((row,index) => <rect key={row.startedAt} x={index*width} y={160-row.requests/max*160} width={Math.max(.5,width-1.5)} height={row.requests/max*160} fill="var(--primary)" rx="1"><title>{utc(row.startedAt)} UTC: {row.requests} requests</title></rect>)}
      </svg></div><div className="flex flex-wrap justify-between gap-2 font-mono text-[11px] text-muted-foreground"><span>{utc(data.from)} UTC</span><span>{utc(data.to)} UTC</span></div>
      <details className="mt-4 border-t border-border text-xs"><summary className="min-h-11 cursor-pointer py-4 text-muted-foreground">Exact traffic counts</summary><div role="region" aria-label="Traffic bucket values" tabIndex={0} className="max-h-64 overflow-auto"><table className="w-full text-left font-mono text-xs"><caption className="sr-only">Request counts per bucket</caption><thead><tr><th className="py-3 font-medium text-muted-foreground">Bucket start (UTC)</th><th className="font-medium text-muted-foreground">Requests</th></tr></thead><tbody>{data.traffic.map((row) => <tr key={row.startedAt} className="border-t border-border"><td className="py-2">{utc(row.startedAt)}</td><td>{row.requests}</td></tr>)}</tbody></table></div></details>
    </Card>
    <Card className="p-5"><h2 className="text-sm font-semibold">Response distribution</h2><p className="mt-2 text-xs leading-5 text-muted-foreground">Completed status classes. Interrupted responses are shown separately.</p><ul className="mt-8 space-y-6">{data.distribution.map((group) => <li key={group.category}><div className="mb-2.5 flex items-center justify-between gap-2 text-xs"><span className="flex items-center gap-2"><span className="size-1.5 rounded-full" style={{ background: tone(group.category) }} aria-hidden="true" />{group.category}</span><span className="font-mono text-muted-foreground">{group.requests} · {number(group.requests/data.metrics.total*100,"%")}</span></div><div className="h-1.5 overflow-hidden rounded-sm bg-secondary" aria-hidden="true"><div className="h-full" style={{ width: (group.requests/data.metrics.total*100) + '%', background: tone(group.category) }} /></div></li>)}</ul><p className="mt-8 border-t border-border pt-4 text-xs leading-5 text-muted-foreground">{data.metrics.total} recorded requests in this window. Recording is best effort.</p></Card>
  </div>;
}
