export async function managementRequest<T>(path: string, schema: { parse: (value: unknown) => T }, options: { method?: "POST" | "PATCH" | "DELETE"; body?: object; signal?: AbortSignal } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: options.method ?? "GET", credentials: "same-origin", cache: "no-store",
      headers: options.method ? { "Content-Type": "application/json", "X-GateFlow-Request": "1" } : {},
      body: options.method ? JSON.stringify(options.body ?? {}) : undefined,
      signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
    });
  } catch { throw new Error("Could not reach the backend. Refresh before retrying: a submitted change may have completed."); }
  if (response.status === 401) {
    window.dispatchEvent(new Event("gateflow:clear-secrets"));
    window.location.replace("/login");
    throw new Error("Your session has expired. Sign in again.");
  }
  if (!response.ok) {
    let message = "Configuration could not be loaded or saved. Please try again.";
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "object" && body.error !== null && "message" in body.error && typeof body.error.message === "string") message = body.error.message;
    } catch { /* A proxy failure may have no JSON response. */ }
    throw new Error(message);
  }
  return schema.parse(response.status === 204 ? null : await response.json());
}
export const emptyResponse = { parse: (): null => null };
export const messageOf = (error: unknown) => error instanceof Error ? error.message : "The operation failed.";
