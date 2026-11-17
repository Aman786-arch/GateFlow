import type { Env } from "../config/env.js";
import { isRegistrationEnabled } from "../config/env.js";

// Pass the operator's effective policy across the child-process boundary.
export function registrationEnvironment(env: Env): { REGISTRATION_ENABLED: string } {
  return { REGISTRATION_ENABLED: String(isRegistrationEnabled(env)) };
}

export function validateDeployment(env: Env) {
  if (env.NODE_ENV !== "production") throw new Error("Launcher requires NODE_ENV=production.");
  const origin = new URL(env.APP_ORIGIN);
  if (origin.protocol !== "https:" || origin.port || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.onrender\.com$/.test(origin.hostname)) throw new Error("Deployment requires APP_ORIGIN to be the exact Render HTTPS origin.");
  if (!env.REDIS_URL.startsWith("rediss://")) throw new Error("Deployment requires REDIS_URL with verified TLS.");
  if (new URL(env.DATABASE_URL).searchParams.get("sslmode") !== "verify-full") throw new Error("Deployment requires DATABASE_URL sslmode=verify-full.");
}
