import { currentUserSchema } from "@gateflow/contracts";

export class AuthApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function authRequest(action: "login" | "register" | "logout" | "me", input?: { email: string; password: string }) {
  let response: Response;
  try {
    response = await fetch(`/api/v1/auth/${action}`, {
      method: action === "me" ? "GET" : "POST", credentials: "same-origin", cache: "no-store",
      headers: action === "me" ? {} : { "Content-Type": "application/json", "X-GateFlow-Request": "1" },
      body: action === "me" ? undefined : JSON.stringify(input ?? {}), signal: AbortSignal.timeout(10000),
    });
  } catch { throw new AuthApiError(0, "Could not reach the backend. Check your connection and try again."); }
  if (!response.ok) {
    let message = "The request failed. Please try again.";
    try {
      const body: unknown = await response.json();
      if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "object" && body.error !== null && "message" in body.error && typeof body.error.message === "string") message = body.error.message;
    } catch { /* A proxy/network error may have no JSON envelope. */ }
    throw new AuthApiError(response.status, message);
  }
  return action === "logout" ? null : currentUserSchema.parse(await response.json()).data.user;
}
