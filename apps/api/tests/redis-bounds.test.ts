import { createServer, type Socket } from "node:net";
import { expect, it } from "vitest";
import { createRedis } from "../src/lib/redis.js";
import { createLogger } from "../src/lib/logger.js";
import { redisGatewayLimiter } from "../src/modules/gateway/limiter.js";
import { redisAbuseGuard } from "../src/modules/auth/guard.js";

// Controlled RESP transport: verifies queue bounds and failure handling.
it("bounds the real Redis client's stalled queue and fails both guards closed", async () => {
  const sockets = new Set<Socket>();
  let stalled = 0;

  const server = createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));

    let buffered = Buffer.alloc(0);

    socket.on("data", (chunk) => {
      buffered = Buffer.concat([buffered, chunk]);

      while (buffered.length) {
        const line = buffered.indexOf("\r\n");
        if (line < 0) return;

        const size = Number(buffered.subarray(1, line).toString());
        let offset = line + 2;
        const parts: string[] = [];

        for (let index = 0; index < size; index++) {
          const end = buffered.indexOf("\r\n", offset);
          if (end < 0) return;

          const bytes = Number(
            buffered.subarray(offset + 1, end).toString()
          );

          if (buffered.length < end + 2 + bytes + 2) return;

          parts.push(
            buffered.subarray(end + 2, end + 2 + bytes).toString()
          );

          offset = end + 2 + bytes + 2;
        }

        buffered = buffered.subarray(offset);

        if (parts[0] === "HELLO") {
          socket.write("%1\r\n+proto\r\n:3\r\n");
        } else if (parts[0] === "CLIENT") {
          socket.write("+OK\r\n");
        } else {
          stalled++;
        }
      }
    });
  });

  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", resolve)
  );

  const address = server.address();

  if (!address || typeof address === "string") {
    throw new Error("Missing test port");
  }

  const redis = createRedis(
    `redis://127.0.0.1:${address.port}`,
    createLogger("silent")
  );

  try {
    await redis.connect();

    const pending = Promise.allSettled(
      Array.from({ length: 126 }, () => redis.ping())
    );

    const guarded = Promise.allSettled([
      redisGatewayLimiter(redis)("test-route", "a".repeat(64), 5),
      redisAbuseGuard(redis)("test", "identifier", 5, 60000),
    ]);

    await expect.poll(() => stalled).toBe(128);

    const overflow = await Promise.allSettled(
      Array.from({ length: 12 }, () => redis.ping())
    );

    expect(
      overflow.every((result) => result.status === "rejected")
    ).toBe(true);

    expect(await guarded).toMatchObject([
      { status: "rejected", reason: { status: 503 } },
      { status: "rejected", reason: { status: 503 } },
    ]);

    await expect(redis.ping()).rejects.toThrow("queue is full");

    await expect(
      redisGatewayLimiter(redis)("test-route", "a".repeat(64), 5)
    ).rejects.toMatchObject({ status: 503 });

    await expect(
      redisAbuseGuard(redis)("test", "identifier", 5, 60000)
    ).rejects.toMatchObject({ status: 503 });

    expect(stalled).toBe(128);

    redis.destroy();

    const results = await pending;

    expect(
      results.every((result) => result.status === "rejected")
    ).toBe(true);
  } finally {
    if (redis.isOpen) redis.destroy();

    for (const socket of sockets) socket.destroy();

    await new Promise<void>((resolve) =>
      server.close(() => resolve())
    );
  }
});