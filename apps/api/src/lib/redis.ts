import { createClient } from "redis";
import type { Logger } from "pino";

export function createRedis(url: string, logger: Logger) {
  const client = createClient({
    url,
    disableOfflineQueue: true,
    // HTTP timeouts cannot cancel commands already sent to Redis. Bound both
    // waiting-to-write and waiting-for-reply work inside the shared client.
    commandsQueueMaxLength: 128,
    commandOptions: { timeout: 1800 },
    // Sent commands retain reply slots until a reply or disconnect. Heartbeats
    // keep healthy idle sockets alive; a silent socket is destroyed/reconnected.
    // node-redis waits for each heartbeat reply before scheduling the next.
    pingInterval: 15000,
    socket: { connectTimeout: 10000, socketTimeout: 30000, reconnectStrategy: (attempt) => Math.min(500 * (attempt + 1), 5000) },
  });
  client.on("error", (err) => {
    const message = err instanceof Error ? err.message : String(err);

    logger.warn({
      event: "redis_unavailable",
      reason: message.replace(/rediss?:\/\/\S+/gi, "[REDACTED_URL]"),
    });
  });
  client.on("ready", () => logger.info({ event: "redis_connected" }));
  return client;
}
