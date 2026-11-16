import { describe, expect, it } from "vitest";
import { createRedis } from "../src/lib/redis.js";
import { createLogger } from "../src/lib/logger.js";
import { redisGatewayLimiter } from "../src/modules/gateway/limiter.js";
describe("gateway Redis availability", () => {
  it("fails closed with a sanitized 503 for a disconnected real Redis client", async () => {
    const redis = createRedis("redis://127.0.0.1:1", createLogger("silent"));
    await expect(redisGatewayLimiter(redis)("isolated-route", "a".repeat(64), 5)).rejects.toMatchObject({ status: 503, code: "RATE_LIMIT_UNAVAILABLE" });
  });
});
