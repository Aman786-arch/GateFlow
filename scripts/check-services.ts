import { randomUUID } from "node:crypto";
import { loadEnv } from "../apps/api/src/config/env.js";
import { createDatabase } from "../apps/api/src/db/client.js";
import { createLogger } from "../apps/api/src/lib/logger.js";
import { createRedis } from "../apps/api/src/lib/redis.js";
import { redisAbuseGuard, digest } from "../apps/api/src/modules/auth/guard.js";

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
    })(),
  ]);
  const labels = ["PostgreSQL migrated User/ApiRoute/ApiKey tables and management indexes (read-only)", "real Redis Lua increment/expiry and concurrent auth guard (5 of 12 admitted)"];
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
