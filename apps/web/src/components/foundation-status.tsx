"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FoundationStatus } from "@gateflow/contracts";
import { Activity, ArrowRight, CircleCheck, Database, LoaderCircle, RefreshCw, Server, ShieldCheck, Unplug, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchFoundationStatus } from "@/lib/api";
import { cn } from "@/lib/utils";

export function FoundationStatusPanel() {
  const [result, setResult] = useState<FoundationStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const controller = useRef<AbortController | null>(null);
    const loadStatus = useCallback(() => {
    controller.current?.abort();

    const request = new AbortController();
    controller.current = request;

    const timer = setTimeout(() => {
      request.abort("timeout");
    }, 6000);

    void Promise.resolve()
      .then(() => fetchFoundationStatus(request.signal))
      .then((data) => {
        if (controller.current === request && !request.signal.aborted) {
          setResult(data);
        }
      })
      .catch(() => {
        if (
          controller.current === request &&
          request.signal.reason !== "cleanup"
        ) {
          setFailed(true);
        }
      })
      .finally(() => {
        clearTimeout(timer);

        if (
          controller.current === request &&
          request.signal.reason !== "cleanup"
        ) {
          setLoading(false);
        }
      });
  }, []);

  useEffect(() => {
    loadStatus();

    return () => {
      controller.current?.abort("cleanup");
    };
  }, [loadStatus]);

  const ready = result?.data.readiness.status === "ready";
  const services = [
    { title: "Gateway backend", icon: Server, up: Boolean(result), detail: "Express · local management API" },
    { title: "PostgreSQL", icon: Database, up: result?.data.readiness.dependencies.postgres === "up", detail: "Durable configuration & request data" },
    { title: "Redis", icon: Activity, up: result?.data.readiness.dependencies.redis === "up", detail: "Atomic traffic-control counters" },
  ];
  return <div className="space-y-6" aria-busy={loading}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p aria-live="polite" className="flex items-center gap-2 text-sm text-muted-foreground">
        {loading ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <span className={cn("size-2 rounded-full", failed ? "bg-destructive" : ready ? "bg-[#6dd6a0]" : "bg-[#f3c878]")} />}
        {loading ? "Checking local services…" : failed ? "Could not reach the backend. Check that npm run dev is running." : ready ? "All dependencies are reachable" : "Backend online · dependencies need attention"}
      </p>
      <Button variant="outline" onClick={() => { setLoading(true); setFailed(false); void loadStatus(); }} disabled={loading}><RefreshCw aria-hidden="true" />Refresh status</Button>
    </div>
    <div className="grid gap-4 md:grid-cols-3">
      {services.map((service) => <Card key={service.title} className="p-5">
        <div className="mb-6 flex items-center justify-between"><span className="text-sm text-muted-foreground">{service.title}</span><service.icon className="size-4 text-muted-foreground" aria-hidden="true" /></div>
        <p className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          {loading && !result ? "Checking…" : failed ? "Unavailable" : service.up ? "Connected" : "Not connected"}
          {!loading && !failed && service.up && <CircleCheck className="size-4 text-[#6dd6a0]" aria-hidden="true" />}
        </p>
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{service.detail}</p>
      </Card>)}
    </div>
    <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
      <Card className="p-5 sm:p-6">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Connection path</h2><Workflow className="size-4 text-muted-foreground" aria-hidden="true" /></div>
        <p className="mt-2 text-sm text-muted-foreground">The browser reaches Express through the Next.js origin.</p>
        <div className="my-8 flex flex-wrap items-center gap-3">
          {["Browser", "Next.js", "Express"].map((label, index) => <div className="flex items-center gap-3" key={label}>{index > 0 && <ArrowRight className="size-4 text-muted-foreground" aria-hidden="true" />}<span className="rounded-md border border-border bg-background px-4 py-3 font-mono text-xs">{label}</span></div>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-xs text-muted-foreground"><code>GET /api/v1/status</code><span>{result && !failed ? `Checked ${new Date(result.data.checkedAt).toLocaleTimeString()}` : "No current observation"}</span></div>
      </Card>
      <Card className="p-5 sm:p-6">
        <span className="mb-5 inline-flex rounded-md border border-border bg-background p-2"><ShieldCheck className="size-5 text-primary" aria-hidden="true" /></span>
        <h2 className="font-semibold">Your protected workspace</h2>
        <p className="mt-3 text-sm leading-6 text-muted-foreground">Authentication, routes, and API keys are connected. This workspace reports live service checks. Local gateway forwarding is available; Redis gateway rate limiting is active per route and API key.</p>
        <p className="mt-5 flex items-center gap-2 text-xs text-muted-foreground"><Unplug className="size-3.5" aria-hidden="true" />Gateway access requires a valid route key.</p>
      </Card>
    </div>
  </div>;
}
