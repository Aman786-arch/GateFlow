import { createServer, request as httpRequest, type Server, type IncomingMessage, type ServerResponse } from "node:http";
import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import { createIngress } from "../src/deployment/ingress.js";
import { parseEnv } from "../src/config/env.js";
import { deploymentLimits } from "../src/middleware/deployment-limits.js";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/lib/logger.js";
import { createRecorder } from "../src/modules/analytics/recorder.js";
import { AppError } from "../src/lib/errors.js";
import { spawnSupervised, stopChildren } from "../src/deployment/supervisor.js";
import { validateDeployment } from "../src/deployment/config.js";
import { createConnection } from "node:net";

const servers: Server[] = [];
async function listen(server: Server) {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("No listener"); return address.port;
}
afterEach(async () => { await Promise.all(servers.splice(0).map(async (server) => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); })); });
it("accepts explicit production signup but rejects invalid flags, insecure origins and colliding ports", () => {
  const base = { NODE_ENV: "production", APP_ORIGIN: "https://demo.onrender.com", DATABASE_URL: "postgres://SENTINEL@localhost/db", REDIS_URL: "rediss://localhost" };
  expect(parseEnv(base).API_HOST).toBe("127.0.0.1");
  expect(parseEnv({ ...base, REGISTRATION_ENABLED: "true" }).REGISTRATION_ENABLED).toBe("true");
  for (const overrides of [{ REGISTRATION_ENABLED: "invalid" }, { APP_ORIGIN: "http://demo.onrender.com" }, { APP_ORIGIN: "https://demo.onrender.com/" }, { PORT: "4000" }, { API_HOST: "0.0.0.0" }]) {
    expect(() => parseEnv({ ...base, ...overrides })).toThrow(/Invalid environment/);
    try { parseEnv({ ...base, ...overrides }); } catch (error) { expect(String(error)).not.toContain("SENTINEL"); }
  }
});
it("requires verified dependency TLS before starting deployment children", () => {
  const values = { NODE_ENV: "production", APP_ORIGIN: "https://demo.onrender.com", DATABASE_URL: "postgres://SENTINEL@localhost/db?sslmode=verify-full", REDIS_URL: "rediss://localhost" };
  expect(() => validateDeployment(parseEnv(values))).not.toThrow();
  expect(() => validateDeployment(parseEnv({ ...values, APP_ORIGIN: "https://localhost" }))).toThrow("APP_ORIGIN");
  expect(() => validateDeployment(parseEnv({ ...values, APP_ORIGIN: "https://demo.onrender.com.evil.test" }))).toThrow("APP_ORIGIN");
  expect(() => validateDeployment(parseEnv({ ...values, REDIS_URL: "redis://localhost" }))).toThrow("REDIS_URL");
  expect(() => validateDeployment(parseEnv({ ...values, DATABASE_URL: "postgres://SENTINEL@localhost/db?sslmode=require" }))).toThrow("DATABASE_URL sslmode=verify-full");
});
it("routes raw chunked gateway and management traffic directly to API; strips spoofing and preserves Origin/cookies", async () => {
  const api = await listen(createServer((req, res) => {
    let body = ""; req.on("data", (chunk: Buffer) => { body += chunk.toString(); });
    req.on("end", () => { res.setHeader("Set-Cookie", "test=1; Secure; HttpOnly"); res.end(JSON.stringify({ path: req.url, headers: req.headers, body })); });
  }));
  const web = await listen(createServer((_req, res) => res.end("web")));
  const port = await listen(createIngress({ origin: "https://demo.onrender.com", apiPort: api, webPort: web }));
  const result = await new Promise<{ body: string; cookie: unknown }>((resolve, reject) => {
    const client = httpRequest({ hostname: "127.0.0.1", port, method: "POST", path: "/gateway/test?x=a%2Fb&x=2", headers: { Origin: "https://evil.example", Cookie: "session=SENTINEL", "X-API-Key": "SENTINEL", "X-Forwarded-For": "1.2.3.4", Forwarded: "for=evil", "X-GateFlow-Request": "1", "Content-Type": "text/plain" } }, (res) => {
      let body = ""; res.on("data", (chunk: Buffer) => { body += chunk.toString(); }); res.on("end", () => resolve({ body, cookie: res.headers["set-cookie"] })); res.on("error", reject);
    }); client.on("error", reject); client.write("first"); client.end("second");
  });
  const value = JSON.parse(result.body);
  expect(value.path).toBe("/gateway/test?x=a%2Fb&x=2"); expect(value.body).toBe("firstsecond");
  expect(value.headers.origin).toBe("https://evil.example"); expect(value.headers.cookie).toBe("session=SENTINEL");
  expect(value.headers["x-api-key"]).toBe("SENTINEL"); expect(value.headers["x-gateflow-request"]).toBe("1");
  expect(value.headers["x-forwarded-for"]).toBeUndefined(); expect(value.headers.forwarded).toBeUndefined();
  expect(result.cookie).toEqual(["test=1; Secure; HttpOnly"]);
  expect((await request(`http://127.0.0.1:${port}`).get("/api/v1/test")).text).toContain("/api/v1/test");
  expect((await request(`http://127.0.0.1:${port}`).get("/login")).text).toBe("web");
  expect((await request(`http://127.0.0.1:${port}`).get("/register")).text).toBe("web");
  expect((await request(`http://127.0.0.1:${port}`).get("/healthz/live")).body).toEqual({ status: "alive" });
  expect((await request(`http://127.0.0.1:${port}`).get("/healthz/ready")).status).toBe(404);
});
it("refuses ambiguous paths, upgrades, saturation and unavailable children", async () => {
  const backend = await listen(createServer((_req, res) => res.end("ok")));
  const port = await listen(createIngress({ origin: "https://demo.onrender.com", apiPort: backend, webPort: backend, maxActive: 0 }));
  const client = request(`http://127.0.0.1:${port}`);
  expect((await client.get("/login")).status).toBe(503);
  expect((await client.get("/gateway/%2fsecret")).status).toBe(400);
  expect((await client.get("//evil.example/")).status).toBe(400);
  expect((await client.get("/register")).status).toBe(503); // Same saturation protection as other pages.
  expect((await client.get("/login").set("Upgrade", "websocket")).status).toBe(400);
  const cold = await listen(createIngress({ origin: "https://demo.onrender.com", apiPort: backend, webPort: backend, ready: () => false }));
  expect((await request(`http://127.0.0.1:${cold}`).get("/healthz/live")).status).toBe(503);
});
it("supervises real child exits and stops a running sibling with a bounded wait", async () => {
  const failed = vi.fn();
  const options = { cwd: process.cwd(), env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot }, stdout: "ignore" as const };
  const sibling = spawnSupervised(["-e", "setInterval(() => {}, 1000)"], options, failed);
  const exited = spawnSupervised(["-e", "process.exit(0)"], options, failed);
  try {
    await expect.poll(() => exited.exitCode, { timeout: 4000 }).toBe(0);
    expect(failed).toHaveBeenCalled();
    await stopChildren([sibling, exited], 500);
    await expect.poll(() => sibling.exitCode !== null || sibling.signalCode !== null).toBe(true);
  } finally { if (sibling.exitCode === null && sibling.signalCode === null) sibling.kill("SIGKILL"); }
});
it("caps API work globally and releases admission slots on completed requests", async () => {
  const guard = vi.fn(() => new Promise<number>(() => {}));
  const app = createApp({ logger: createLogger("silent"), probes: { postgres: async () => {}, redis: async () => {} }, admission: deploymentLimits(guard) });
  const port = await listen(createServer(app));
  const clients = Array.from({ length: 8 }, () => {
    const client = httpRequest({ hostname: "127.0.0.1", port, path: "/gateway/held" }); client.on("error", () => {}); client.end(); return client;
  });
  try {
    await expect.poll(() => guard.mock.calls.length).toBe(8);
    expect((await request(`http://127.0.0.1:${port}`).get("/healthz/live")).status).toBe(503);
  } finally { clients.forEach((client) => client.destroy()); }
  await expect.poll(async () => (await request(`http://127.0.0.1:${port}`).get("/healthz/live")).status).toBe(200);
});
it("caps gateway streams independently and cancels upstream work on disconnect", async () => {
  let active = 0; let cancelled = 0;
  const backend = await listen(createServer((req, res) => {
    if (req.url === "/login") { res.end("web"); return; }
    active++; res.once("close", () => { cancelled++; });
  }));
  const edge = await listen(createIngress({ origin: "https://demo.onrender.com", apiPort: backend, webPort: backend }));
  const clients = Array.from({ length: 4 }, () => {
    const client = httpRequest({ hostname: "127.0.0.1", port: edge, path: "/gateway/held" }); client.on("error", () => {}); client.end(); return client;
  });
  try {
    await expect.poll(() => active).toBe(4);
    const client = request(`http://127.0.0.1:${edge}`);
    expect((await client.get("/gateway/held")).status).toBe(503);
    expect((await client.get("/login")).text).toBe("web");
  } finally { clients.forEach((client) => client.destroy()); }
  await expect.poll(() => cancelled).toBe(4);
});
it("rejects ambiguous HTTP framing before it can reach a private listener", async () => {
  const hit = vi.fn((_req: IncomingMessage, res: ServerResponse) => { res.end("unexpected"); });
  const backend = await listen(createServer(hit));
  const edge = await listen(createIngress({ origin: "https://demo.onrender.com", apiPort: backend, webPort: backend }));
  for (const framing of ["Content-Length: 1\r\nContent-Length: 2", "Content-Length: 1\r\nTransfer-Encoding: chunked"]) {
    await new Promise<void>((resolve, reject) => {
      const socket = createConnection({ host: "127.0.0.1", port: edge }, () => socket.write(`POST /gateway/held HTTP/1.1\r\nHost: demo.onrender.com\r\n${framing}\r\n\r\nx`));
      socket.on("data", () => {}); socket.on("close", () => resolve()); socket.on("error", reject);
    });
  }
  expect(hit).not.toHaveBeenCalled();
});
it("applies shared pre-auth budgets before route lookup, fails closed and does not create analytics", async () => {
  const route = vi.fn(); const record = vi.fn();
  const guard = vi.fn(async () => 30);
  const logger = createLogger("silent");
  const app = createApp({ logger, probes: { postgres: async () => {}, redis: async () => {} }, admission: deploymentLimits(guard), gateway: { store: { route, key: vi.fn() }, catalog: [], limiter: vi.fn(), recorder: createRecorder(record, logger) } });
  const response = await request(app).get("/gateway/invalid").set("X-Forwarded-For", "spoof");
  expect(response.status).toBe(429); expect(response.headers["retry-after"]).toBe("30");
  expect(guard).toHaveBeenCalledWith("gateway-minute", "all", 120, 60000);
  expect(route).not.toHaveBeenCalled(); expect(record).not.toHaveBeenCalled();
  guard.mockRejectedValueOnce(new AppError(503, "AUTH_UNAVAILABLE", "Admission unavailable."));
  const failed = await request(app).get("/gateway/invalid"); expect(failed.status).toBe(503);
});
