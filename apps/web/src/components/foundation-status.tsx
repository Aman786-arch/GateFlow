"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FoundationStatus } from "@gateflow/contracts";
import { Activity, Database, LoaderCircle, RefreshCw, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fetchFoundationStatus } from "@/lib/api";
import { StatusBadge } from "@/components/ui/feedback";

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
  return <Card className="overflow-hidden" aria-busy={loading}>
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
      <p aria-live="polite" className="flex items-center gap-2 text-xs text-muted-foreground">{loading && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}{loading ? "Checking dependencies…" : failed ? "Backend unreachable. Last observations are unavailable." : ready ? "All dependencies reachable" : "Dependencies need attention"}</p>
      <Button variant="ghost" onClick={() => { setLoading(true); setFailed(false); void loadStatus(); }} disabled={loading}><RefreshCw aria-hidden="true" />Refresh status</Button>
    </div>
    <div className="grid divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0">{services.map((service) => <div key={service.title} className="min-w-0 p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><span className="flex items-center gap-2 text-sm"><service.icon className="size-4 text-muted-foreground" aria-hidden="true" />{service.title}</span><StatusBadge tone={loading ? "neutral" : failed ? "danger" : service.up ? "success" : "warning"}>{loading ? "Checking" : failed ? "Unavailable" : service.up ? "Connected" : "Disconnected"}</StatusBadge></div><p className="text-xs leading-5 text-muted-foreground">{service.detail}</p></div>)}</div>
    <p className="border-t border-border px-5 py-3 font-mono text-[11px] text-muted-foreground">{result && !failed ? 'Last observation: ' + result.data.checkedAt.replace('T', ' ').slice(0,19) + ' UTC' : 'No current observation'} · Infrastructure probes are excluded from traffic.</p>
  </Card>;
}
