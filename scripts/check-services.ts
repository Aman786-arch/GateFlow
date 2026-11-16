import { randomUUID } from "node:crypto";
import { loadEnv } from "../apps/api/src/config/env.js";
import { createDatabase } from "../apps/api/src/db/client.js";
import { createLogger } from "../apps/api/src/lib/logger.js";
import { createRedis } from "../apps/api/src/lib/redis.js";
import { redisAbuseGuard, digest } from "../apps/api/src/modules/auth/guard.js";
import { redisGatewayLimiter, gatewayCounterKey } from "../apps/api/src/modules/gateway/limiter.js";
import { prismaAnalyticsStore } from "../apps/api/src/modules/analytics/store.js";

const env = loadEnv();
const database = createDatabase(env.DATABASE_URL);
const redis = createRedis(env.REDIS_URL, createLogger("silent"));
let timer: ReturnType<typeof setTimeout> | undefined;
const key = `gf:foundation-check:${randomUUID()}`;
try {
  const results = await Promise.allSettled([
    // Fails if PostgreSQL is absent OR migrations have not been applied.
    (async () => {
      await database.user.count();
      await database.apiRoute.count();
      await database.apiKey.count();
      await database.requestEvent.count();
      // Read-only schema/query compatibility; never reads an existing user's rows.
      const now = new Date();
      const snapshot = await prismaAnalyticsStore(database).snapshot(randomUUID(), new Date(now.getTime()-3600000), now, 60);
      if (snapshot.metrics.total !== 0 || snapshot.metrics.successRate !== null || snapshot.metrics.averageLatencyMs !== null) throw new Error("Unexpected empty analytics population");
      const indexes = await database.$queryRaw<{ indexname: string }[]>`SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND indexname IN ('api_routes_owner_path_active_key', 'api_keys_id_route_id_owner_id_key')`;
      if (indexes.length !== 2) throw new Error("Required management indexes are missing");
    })(),
    (async () => {
      await Promise.race([
        redis.connect(),
        new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new Error("Connection timeout")), 2500); }),
      ]);
      clearTimeout(timer);
      // Real Lua smoke test, not yet the gateway's rate limiter.
      const count = await redis.eval("local n = redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], 10); return n", { keys: [key], arguments: [] });
      if (count !== 1) throw new Error("Unexpected script result");
      await redis.del(key);
      const guard = redisAbuseGuard(redis, key);
      const authKey = `${key}:concurrency:${digest("isolated-service-check")}`;
      try {
        const decisions = await Promise.all(Array.from({ length: 12 }, () => guard("concurrency", "isolated-service-check", 5, 10000)));
        if (decisions.filter((retry) => retry === 0).length !== 5 || !decisions.every((retry) => retry >= 0 && retry <= 10)) throw new Error("Auth admission count mismatch");
        if (await redis.pTTL(authKey) <= 0) throw new Error("Auth counter lacks expiry");
      } finally { await redis.del(authKey); }
      const namespace = `${key}:gateway`;
      const hashes = [digest(randomUUID()), digest(randomUUID())];
      const route = randomUUID();
      const counters = hashes.map((hash) => gatewayCounterKey(namespace, route, hash));
      try {
        // Short test windows only; production always uses 60 seconds.
        const windowMs = 5000;
        const time: unknown = await redis.eval("local t=redis.call('TIME'); return tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)", { keys: [], arguments: [] });
        if (typeof time !== "number") throw new Error("Invalid clock");
        if (time % windowMs > 500) await new Promise((resolve) => setTimeout(resolve, windowMs - time % windowMs + 50));
        const limiter = redisGatewayLimiter(redis, namespace, windowMs);
        const decisions = await Promise.all(Array.from({ length: 20 }, () => limiter(route, hashes[0]!, 5)));
        if (decisions.filter((item) => item.allowed).length !== 5) throw new Error("Concurrent gateway quota bypass");
        if (!(await limiter(route, hashes[1]!, 5)).allowed) throw new Error("Keys share quota");
        const ttl = await redis.pTTL(counters[0]!);
        if (ttl <= 0 || ttl > windowMs) throw new Error("Invalid expiry");
        await new Promise((resolve) => setTimeout(resolve, ttl + 100));
        if (await redis.exists(counters[0]!) !== 0) throw new Error("Counter did not expire");
        if (!(await limiter(route, hashes[0]!, 5)).allowed) throw new Error("Quota did not reset");
        console.info("PASS real gateway Lua: 5/20 concurrent admissions, independent keys, expiry and reset.");
      } finally { await redis.del(counters); }
    })(),
  ]);
  const labels = ["PostgreSQL tables/indexes and owner-scoped empty analytics queries (read-only)", "real Redis Lua increment/expiry and concurrent auth guard (5 of 12 admitted)"];
  results.forEach((result, index) => {
    console.info(`${result.status === "fulfilled" ? "PASS" : "FAIL"} ${labels[index]}.`);
  });
  if (results.some((result) => result.status === "rejected")) {
    console.error("Start PostgreSQL/Redis, check .env, and apply migrations. No mock fallback was used.");
    process.exitCode = 1;
  }
} finally {
  clearTimeout(timer);
  if (redis.isOpen) redis.destroy();
  await database.$disconnect();
}
