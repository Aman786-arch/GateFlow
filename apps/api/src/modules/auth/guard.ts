import { createHash } from "node:crypto";
import { AppError } from "../../lib/errors.js";
import type { createRedis } from "../../lib/redis.js";

// Increment and expiry are one atomic operation, using a Redis-clock TTL.
export const authLimitScript = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {count, redis.call('PTTL', KEYS[1])}
`;
export type AbuseGuard = (scope: string, identifier: string, limit: number, windowMs: number) => Promise<number>;
export const digest = (value: string) => createHash("sha256").update(value).digest("hex");

export function redisAbuseGuard(redis: ReturnType<typeof createRedis>, namespace = "gf:auth:v1"): AbuseGuard {
  return async (scope, identifier, limit, windowMs) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!redis.isReady) throw new Error("Unavailable");
      const result: unknown = await Promise.race([
        redis.eval(authLimitScript, { keys: [`${namespace}:${scope}:${digest(identifier)}`], arguments: [String(windowMs)] }),
        new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error("Timeout")), 1800); }),
      ]);
      if (!Array.isArray(result) || result.length !== 2 || !result.every((value: unknown) => typeof value === "number" && Number.isSafeInteger(value)) || result[0] < 1 || result[1] < 0 || result[1] > windowMs) throw new Error("Invalid counter");
      return result[0] > limit ? Math.max(1, Math.ceil(result[1] / 1000)) : 0;
    } catch {
      throw new AppError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.");
    } finally { clearTimeout(timer); }
  };
}
