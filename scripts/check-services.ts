import { randomUUID } from "node:crypto";
import { loadEnv } from "../apps/api/src/config/env.js";
import { createDatabase } from "../apps/api/src/db/client.js";
import { createLogger } from "../apps/api/src/lib/logger.js";
import { createRedis } from "../apps/api/src/lib/redis.js";

const env = loadEnv();
const database = createDatabase(env.DATABASE_URL);
const redis = createRedis(env.REDIS_URL, createLogger("silent"));
let timer: ReturnType<typeof setTimeout> | undefined;
const key = `gf:foundation-check:${randomUUID()}`;
try {
  const results = await Promise.allSettled([
    // Fails if PostgreSQL is absent OR migrations have not been applied.
    database.user.count(),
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
    })(),
  ]);
  const labels = ["PostgreSQL connection and migrated User table", "real Redis Lua increment and expiry"];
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
