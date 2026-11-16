import { createHash } from "node:crypto";
import type { createRedis } from "../../lib/redis.js";
import { AppError } from "../../lib/errors.js";
export type LimitDecision = { allowed: boolean; limit: number; remaining: number; reset: number };
export type GatewayLimiter = (routeId: string, keyHash: string, limit: number) => Promise<LimitDecision>;
// State keeps the Redis-clock window ID so policy changes retain existing counts.
export const gatewayLimitScript = `
local t = redis.call('TIME')
local now = tonumber(t[1])*1000 + math.floor(tonumber(t[2])/1000)
local size = tonumber(ARGV[2])
local window = math.floor(now/size)
local ends = (window+1)*size
local state = redis.call('HMGET', KEYS[1], 'window', 'count')
local count = 0
if tonumber(state[1]) == window then count = tonumber(state[2]) or 0 end
local allowed = 0
if count < tonumber(ARGV[1]) then
 count = count+1
 allowed = 1
 redis.call('HSET', KEYS[1], 'window', window, 'count', count)
 redis.call('PEXPIREAT', KEYS[1], ends)
end
return {allowed, math.max(0,tonumber(ARGV[1])-count), math.ceil((ends-now)/1000)}
`;
const sha = createHash("sha1").update(gatewayLimitScript).digest("hex");
export function gatewayCounterKey(namespace: string, routeId: string, keyHash: string) { return `${namespace}:${routeId}:${keyHash}`; }
export function redisGatewayLimiter(redis: ReturnType<typeof createRedis>, namespace = "gf:gateway:v1", windowMs = 60000): GatewayLimiter {
  return async (routeId, keyHash, limit) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!redis.isReady || !Number.isInteger(windowMs) || windowMs < 1 || !Number.isInteger(limit) || limit < 1 || limit > 120 || !/^[a-f0-9]{64}$/.test(keyHash)) throw new Error("Invalid admission");
      const args = { keys: [gatewayCounterKey(namespace, routeId, keyHash)], arguments: [String(limit), String(windowMs)] };
      const command = async () => {
        try { return await redis.evalSha(sha, args); }
        catch (error) {
          if (!(error instanceof Error) || !error.message.startsWith("NOSCRIPT")) throw error;
          return redis.eval(gatewayLimitScript, args);
        }
      };
      const result: unknown = await Promise.race([command(), new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error("Timeout")), 1800); })]);
      if (!Array.isArray(result) || result.length !== 3 || !result.every((value: unknown) => typeof value === "number" && Number.isInteger(value)) || ![0,1].includes(result[0]) || result[1] < 0 || result[1] >= limit || result[2] < 1 || result[2] > Math.ceil(windowMs / 1000) || (result[0] === 0 && result[1] !== 0)) throw new Error("Invalid decision");
      return { allowed: result[0] === 1, limit, remaining: result[1], reset: result[2] };
    } catch { throw new AppError(503, "RATE_LIMIT_UNAVAILABLE", "Gateway admission is temporarily unavailable."); }
    finally { clearTimeout(timer); }
  };
}
