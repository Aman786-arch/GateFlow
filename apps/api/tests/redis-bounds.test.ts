import { createServer, type Socket } from "node:net";
import { expect, it } from "vitest";
import { createRedis } from "../src/lib/redis.js";
import { createLogger } from "../src/lib/logger.js";
import { redisGatewayLimiter } from "../src/modules/gateway/limiter.js";
import { redisAbuseGuard } from "../src/modules/auth/guard.js";

// Controlled RESP transport: verifies queue bounds and failure handling.
async function transport(onCommand: (parts: string[], socket: Socket, connection: number) => void) {
  const sockets = new Set<Socket>();
  let connections = 0;

  const server = createServer((socket) => {
    const connection = ++connections;
    sockets.add(socket);
    socket.on("error", () => { /* Client timeouts deliberately close test sockets. */ });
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
          onCommand(parts, socket, connection);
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

  return {
    url: `redis://127.0.0.1:${address.port}`,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

it("bounds the real Redis client's stalled queue and fails both guards closed", async () => {
  let stalled = 0;
  const fixture = await transport(() => { stalled++; });

  const redis = createRedis(
    fixture.url,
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

    await fixture.close();
  }
});

it("reconnects a silent socket without replaying admissions and keeps healthy idle sockets alive", async () => {
  const commands: { command: string; connection: number }[] = [];
  const fixture = await transport((parts, socket, connection) => {
    const command = parts[0] ?? "";
    commands.push({ command, connection });
    if (connection === 1) return; // First connection stalls after handshake.
    if (command === "PING") socket.write("+PONG\r\n");
    else if (command === "EVALSHA") socket.write("*3\r\n:1\r\n:4\r\n:60\r\n");
    else if (command === "EVAL") socket.write("*2\r\n:1\r\n:60000\r\n");
  });
  const redis = createRedis(fixture.url, createLogger("silent"));
  let ready = 0;
  redis.on("ready", () => { ready++; });
  try {
    await redis.connect();
    const gateway = redisGatewayLimiter(redis);
    const auth = redisAbuseGuard(redis);
    expect(await Promise.allSettled([
      gateway("test-route", "a".repeat(64), 5), auth("test", "identifier", 5, 60000),
    ])).toMatchObject([
      { status: "rejected", reason: { status: 503 } },
      { status: "rejected", reason: { status: 503 } },
    ]);
    // Uses actual production timers: one heartbeat at 15s then a 30s silent
    // socket deadline. No tests touch hosted Redis or retry the old request.
    await expect.poll(() => ready, { timeout: 50000, interval: 100 }).toBe(2);
    expect(commands.filter((row) => row.connection > 1 && row.command !== "PING")).toEqual([]);
    expect(await redis.ping()).toBe("PONG");
    expect(await gateway("test-route", "a".repeat(64), 5)).toMatchObject({ allowed: true, remaining: 4 });
    expect(await auth("test", "identifier", 5, 60000)).toBe(0);
    await expect.poll(() => commands.filter((row) => row.connection === 2 && row.command === "PING").length, { timeout: 35000, interval: 100 }).toBeGreaterThanOrEqual(3);
    expect(ready).toBe(2);
  } finally {
    if (redis.isOpen) redis.destroy();
    await fixture.close();
  }
}, 90000);
