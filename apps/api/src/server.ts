import { redisGatewayLimiter } from "./modules/gateway/limiter.js";
import { createServer } from "node:http";
import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createDatabase } from "./db/client.js";
import { createLogger } from "./lib/logger.js";
import { createRedis } from "./lib/redis.js";
import { prismaAuthStore } from "./modules/auth/store.js";
import { redisAbuseGuard } from "./modules/auth/guard.js";
import { createTrustedServices } from "./config/trusted-services.js";
import { prismaManagementStore } from "./modules/management/store.js";
import { prismaGatewayStore } from "./modules/gateway/store.js";
import { prismaAnalyticsStore } from "./modules/analytics/store.js";
import { createRecorder } from "./modules/analytics/recorder.js";
import { deploymentLimits } from "./middleware/deployment-limits.js";

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);
const database = createDatabase(env.DATABASE_URL);
const redis = createRedis(env.REDIS_URL, logger);
const analyticsStore = prismaAnalyticsStore(database);
const recorder = createRecorder(analyticsStore.insert, logger);
void redis.connect().catch(() => logger.warn({ event: "redis_connect_failed" }));

const abuse = redisAbuseGuard(redis, "gf:deployment:v1");
const production = env.NODE_ENV === "production";
const app = createApp({ logger, publicStatus: !production, admission: production ? deploymentLimits(abuse) : undefined, analytics: { store: analyticsStore, recorder }, gateway: { recorder, routeBudget: production ? async (id) => (await abuse("route-minute", id, 60, 60000)) || (await abuse("route-day", id, 1000, 86400000)) : undefined, limiter: redisGatewayLimiter(redis), store: prismaGatewayStore(database), catalog: createTrustedServices(env.SAMPLE_PORT) }, auth: {
  store: prismaAuthStore(database), guard: redisAbuseGuard(redis), origin: env.APP_ORIGIN,
  production: env.NODE_ENV === "production",
  registrationEnabled: env.REGISTRATION_ENABLED === "true" || (env.REGISTRATION_ENABLED === undefined && env.NODE_ENV === "development"),
}, management: { store: prismaManagementStore(database), catalog: createTrustedServices(env.SAMPLE_PORT) }, probes: {
  postgres: async () => { await database.$queryRaw`SELECT 1`; },
  redis: async () => {
    if (!redis.isReady) throw new Error("Redis is not ready");
    await redis.ping();
  },
} });
const server = createServer({ maxHeaderSize: 16384 }, app);
server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.keepAliveTimeout = 5000;
server.listen(env.API_PORT, env.API_HOST, () => {
  logger.info({ event: "api_started", host: env.API_HOST, port: env.API_PORT });
});

let closing = false;
async function shutdown(exitCode = 0) {
  if (closing) return;
  closing = true;
  logger.info({ event: "api_stopping" });
  const deadline = setTimeout(() => { server.closeAllConnections(); process.exit(1); }, 5000);
  deadline.unref();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (redis.isOpen) redis.destroy();
  await database.$disconnect();
  clearTimeout(deadline);
  process.exitCode = exitCode;
}
server.on("error", () => { logger.error({ event: "api_listener_failed" }); void shutdown(1); });
process.on("SIGINT", () => { void shutdown(); });
process.on("SIGTERM", () => { void shutdown(); });
