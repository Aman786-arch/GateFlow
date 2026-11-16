import { foundationStatusSchema, type FoundationStatus } from "@gateflow/contracts";

export async function fetchFoundationStatus(signal?: AbortSignal): Promise<FoundationStatus> {
  const response = await fetch("/api/v1/status", { cache: "no-store", signal });
  if (response.status !== 200 && response.status !== 503) throw new Error("Backend unavailable");
  // A valid 503 document is useful dependency state, not a fabricated successful check.
  return foundationStatusSchema.parse(await response.json());
}
