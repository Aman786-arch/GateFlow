import type { Readiness } from "@gateflow/contracts";

export type DependencyProbes = {
  postgres: () => Promise<void>;
  redis: () => Promise<void>;
};

function singleProbe(check: () => Promise<void>, timeoutMs: number) {
  let inFlight: Promise<"up" | "down"> | undefined;
  return () => {
    if (inFlight) return inFlight;
    let timer: ReturnType<typeof setTimeout>;
    const work = Promise.resolve().then(check).then(() => "up" as const, () => "down" as const);
    const response = Promise.race([work, new Promise<"down">((resolve) => {
      timer = setTimeout(() => resolve("down"), timeoutMs);
    })]);
    inFlight = response;
    // A timeout settles the HTTP response, not the driver operation. Keep its
    // slot until actual completion; concurrent endpoints share the same probe.
    void work.then(() => { clearTimeout(timer); inFlight = undefined; });
    return response;
  };
}

export function createReadinessCheck(probes: DependencyProbes, timeoutMs = 2000) {
  const postgresProbe = singleProbe(probes.postgres, timeoutMs);
  const redisProbe = singleProbe(probes.redis, timeoutMs);
  return async (): Promise<Readiness> => {
    const [postgres, redis] = await Promise.all([postgresProbe(), redisProbe()]);
    return { status: postgres === "up" && redis === "up" ? "ready" : "not_ready", dependencies: { postgres, redis } };
  };
}
