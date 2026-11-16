import type { Logger } from "pino";
import type { z } from "zod";
import type { eventOutcomeSchema } from "@gateflow/contracts";
export type GatewayEvent = { id: string; ownerId: string; routeId: string; startedAt: Date; method: string; httpStatus: number | null; durationMs: number; responseCompleted: boolean; outcome: z.infer<typeof eventOutcomeSchema> };
export type RecordingHealth = { since: string; pending: number; unconfirmed: number; lastFailureAt: string | null };
export function createRecorder(insert: (event: GatewayEvent) => Promise<unknown>, logger: Logger, maxActive = 4, timeoutMs = 1500) {
  const since = new Date().toISOString();
  const owners = new Map<string, RecordingHealth>();
  let active = 0;
  function health(ownerId: string): RecordingHealth { return { ...(owners.get(ownerId) ?? { since, pending: 0, unconfirmed: 0, lastFailureAt: null }) }; }
  function state(ownerId: string) {
    let value = owners.get(ownerId);
    if (!value) {
      if (owners.size >= 1000) {
        const oldest = owners.keys().next().value;
        if (oldest) owners.delete(oldest);
      }
      value = { since, pending: 0, unconfirmed: 0, lastFailureAt: null }; owners.set(ownerId, value);
    }
    return value;
  }
  return {
    health,
    record(event: GatewayEvent) {
      const owner = state(event.ownerId);
      const failure = () => { owner.unconfirmed++; owner.lastFailureAt = new Date().toISOString(); logger.warn({ event: "telemetry_write_unconfirmed" }); };
      if (active >= maxActive) { failure(); return; }
      active++; owner.pending++;
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; failure(); }, timeoutMs);
      // Keep the slot until the underlying insert settles, even after timeout.
      // A hanging driver can never create an unbounded background queue.
      void Promise.resolve().then(() => insert(event)).catch(() => { if (!timedOut) failure(); }).finally(() => { clearTimeout(timer); active--; owner.pending--; });
    },
  };
}
export type Recorder = ReturnType<typeof createRecorder>;
