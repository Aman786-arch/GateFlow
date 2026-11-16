import { createClient } from "redis";
import type { Logger } from "pino";

export function createRedis(url: string, logger: Logger) {
  const client = createClient({
    url,
    disableOfflineQueue: true,
    socket: { connectTimeout: 1500, reconnectStrategy: (attempt) => Math.min(500 * (attempt + 1), 5000) },
  });
  client.on("error", () => logger.warn({ event: "redis_unavailable" }));
  client.on("ready", () => logger.info({ event: "redis_connected" }));
  return client;
}
