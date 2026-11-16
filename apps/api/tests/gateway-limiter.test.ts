import { describe, expect, it, vi } from "vitest";
import { createRedis } from "../src/lib/redis.js";
import { createLogger } from "../src/lib/logger.js";
import { redisGatewayLimiter } from "../src/modules/gateway/limiter.js";
import { redisAbuseGuard } from "../src/modules/auth/guard.js";
describe("gateway Redis availability", () => {
  it("fails the auth guard closed on malformed counts or missing counter expiry", async () => {
    const redis = createRedis("redis://127.0.0.1:1", createLogger("silent"));
    vi.spyOn(redis, "isReady", "get").mockReturnValue(true);
    const evalScript = vi.spyOn(redis, "eval");
    const guard = redisAbuseGuard(redis);
    try {
      for (const result of [[NaN, 10], [0, 10], [1, -1], [1, 60001], [1, 10, 1]]) {
        evalScript.mockResolvedValueOnce(result);
        await expect(guard("test", "identifier", 5, 60000)).rejects.toMatchObject({ status: 503, code: "AUTH_UNAVAILABLE" });
      }
      evalScript.mockResolvedValueOnce([6, 0]);
      expect(await guard("test", "identifier", 5, 60000)).toBe(1);
    } finally { vi.restoreAllMocks(); }
  });
  it("fails closed with a sanitized 503 for a disconnected real Redis client", async () => {
    const redis = createRedis("redis://127.0.0.1:1", createLogger("silent"));
    await expect(redisGatewayLimiter(redis)("isolated-route", "a".repeat(64), 5)).rejects.toMatchObject({ status: 503, code: "RATE_LIMIT_UNAVAILABLE" });
  });
  it("uses EVAL only after NOSCRIPT and rejects inconsistent or failed decisions", async () => {
    const redis = createRedis("redis://127.0.0.1:1", createLogger("silent"));
    vi.spyOn(redis, "isReady", "get").mockReturnValue(true);
    const sha = vi.spyOn(redis, "evalSha"); const evalScript = vi.spyOn(redis, "eval");
    const limit = redisGatewayLimiter(redis);
    try {
      sha.mockRejectedValueOnce(new Error("NOSCRIPT script missing"));
      evalScript.mockResolvedValueOnce([1, 4, 60]);
      expect(await limit("test-route", "a".repeat(64), 5)).toEqual({ allowed: true, limit: 5, remaining: 4, reset: 60 });
      expect(evalScript).toHaveBeenCalledTimes(1);
      for (const result of [[0, 3, 60], [1, 5, 60], [1, 4, 61], [1, -1, 60], [1, 4, 0], "SENTINEL"]) {
        sha.mockResolvedValueOnce(result);
        await expect(limit("test-route", "a".repeat(64), 5)).rejects.toMatchObject({ status: 503, code: "RATE_LIMIT_UNAVAILABLE" });
      }
      sha.mockRejectedValueOnce(new Error("SENTINEL connection failed"));
      await expect(limit("test-route", "a".repeat(64), 5)).rejects.toMatchObject({ status: 503 });
      expect(evalScript).toHaveBeenCalledTimes(1);
    } finally { vi.restoreAllMocks(); }
  });
});
