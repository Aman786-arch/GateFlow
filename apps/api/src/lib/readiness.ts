import type { Readiness } from "@gateflow/contracts";

export type DependencyProbes = {
  postgres: () => Promise<void>;
  redis: () => Promise<void>;
};

async function probe(check: () => Promise<void>, timeoutMs: number): Promise<"up" | "down"> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(check),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("Probe timed out")), timeoutMs);
      }),
    ]);
    return "up";
  } catch {
    return "down";
  } finally {
    clearTimeout(timer);
  }
}

export async function checkReadiness(probes: DependencyProbes, timeoutMs = 2000): Promise<Readiness> {
  const [postgres, redis] = await Promise.all([
    probe(probes.postgres, timeoutMs), probe(probes.redis, timeoutMs),
  ]);
  return { status: postgres === "up" && redis === "up" ? "ready" : "not_ready", dependencies: { postgres, redis } };
}
