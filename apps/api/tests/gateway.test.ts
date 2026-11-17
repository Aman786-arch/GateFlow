import { createServer, request as httpRequest, type Server } from "node:http";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { Writable } from "node:stream";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/lib/logger.js";
import type { GatewayRoute, GatewayKey, GatewayStore } from "../src/modules/gateway/store.js";
import type { GatewayTarget } from "../src/modules/gateway/http.js";
import type { GatewayLimiter } from "../src/modules/gateway/limiter.js";
import { AppError } from "../src/lib/errors.js";
import { createRecorder, type GatewayEvent, type Recorder } from "../src/modules/analytics/recorder.js";
import { createIngress } from "../src/deployment/ingress.js";

let upstream: Server;
let port: number;
let hits = 0;
let cancelled = 0;
beforeAll(async () => {
  upstream = createServer((req, res) => {
    hits++;
    if (req.url === "/slow") { const timer = setTimeout(() => { res.setHeader("Content-Type", "text/plain"); res.end("late"); }, 1000); res.on("close", () => { clearTimeout(timer); cancelled++; }); return; }
    if (req.url === "/redirect") { res.writeHead(302, { Location: "http://169.254.169.254/" }); res.end(); return; }
    if (req.url === "/html") { res.setHeader("Content-Type", "text/html"); res.end("<script>bad</script>"); return; }
    if (req.url === "/large") { res.setHeader("Content-Type", "text/plain"); res.setHeader("Content-Length", "3000000"); res.end(); return; }
    if (req.url === "/chunked-large") { res.setHeader("Content-Type", "text/plain"); for (let i=0;i<40;i++) res.write(Buffer.alloc(65536)); res.end(); return; }
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      res.writeHead(req.url === "/error" ? 503 : 200, { "Content-Type": "application/json", "Set-Cookie": "SENTINEL=bad", "Access-Control-Allow-Origin": "*", "Connection": "x-internal", "X-Internal": "SENTINEL", "Retry-After": "3" });
      res.end(JSON.stringify({ path: req.url, method: req.method, headers: req.headers, body: Buffer.concat(chunks).toString() }));
    });
  });
  await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const address = upstream.address(); if (!address || typeof address === "string") throw new Error("No port"); port = address.port;
});
afterAll(async () => { upstream.closeAllConnections(); await new Promise<void>((resolve) => upstream.close(() => resolve())); });

function fixture(path = "/echo", limiter: GatewayLimiter = async () => ({ allowed: true, limit: 5, remaining: 4, reset: 60 }), recorder?: Recorder, routeBudget?: (id: string) => Promise<number>) {
  const raw = `gf_live_${randomBytes(32).toString("hex")}`;
  const route: GatewayRoute = { id: randomUUID(), ownerId: randomUUID(), path, upstreamServiceId: "sample-catalog", methods: ["GET", "POST", "HEAD"], timeoutMs: 1000, rateLimitPerMinute: 5, enabled: true, archivedAt: null };
  const key: GatewayKey = { routeId: route.id, ownerId: route.ownerId, expiresAt: new Date(Date.now() + 60000), revokedAt: null };
  const store: GatewayStore = { route: async (id) => id === route.id ? route : null, key: async (hash) => hash === createHash("sha256").update(raw).digest("hex") ? key : null };
  const target: GatewayTarget = { id: "sample-catalog", baseUrl: `http://127.0.0.1:${port}`, allowedAddress: "127.0.0.1", methods: ["GET", "POST", "HEAD"], allowsPath: (value) => ["/echo", "/echo/child", "/error", "/slow", "/redirect", "/html", "/large", "/chunked-large"].includes(value) };
  let logs = "";
  const sink = new Writable({ write(chunk, _encoding, done) { logs += String(chunk); done(); } });
  const app = createApp({ logger: createLogger("info", sink), probes: { postgres: async () => {}, redis: async () => {} }, gateway: { routeBudget, recorder, limiter, store, catalog: [target] } });
  return { app, route, key, raw, store, target, logs: () => logs, get: (suffix = "") => request(app).get(`/gateway/${route.id}${suffix}`).set("X-API-Key", raw) };
}
async function chunked(body: string) {
  const f = fixture(); const server = f.app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("No port");
  try {
    return await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const client = httpRequest({ hostname: "127.0.0.1", port: address.port, path: `/gateway/${f.route.id}`, method: "POST", headers: { "X-API-Key": f.raw, "Content-Type": "text/plain" } }, (response) => {
        let data = ""; response.on("data", (chunk: Buffer) => { data += chunk.toString(); }); response.on("end", () => resolve({ status: response.statusCode ?? 0, body: data })); response.on("error", reject);
      });
      client.on("error", reject); client.write(body); client.end();
    });
  } finally { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); }
}
describe("real socket gateway", () => {
  it("preserves real gateway response policy and deadlines through deployment ingress", async () => {
    const f = fixture();
    const api = f.app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => api.once("listening", resolve));
    const address = api.address(); if (!address || typeof address === "string") throw new Error("No port");
    const ingress = createIngress({ origin: "https://demo.onrender.com", apiPort: address.port, webPort: address.port });
    await new Promise<void>((resolve) => ingress.listen(0, "127.0.0.1", resolve));
    const edge = ingress.address(); if (!edge || typeof edge === "string") throw new Error("No port");
    const get = () => request(`http://127.0.0.1:${edge.port}`).get(`/gateway/${f.route.id}`).set("X-API-Key", f.raw).set("Cookie", "SENTINEL").set("Authorization", "SENTINEL");
    try {
      const success = await get(); expect(success.status).toBe(200);
      expect(success.body.headers["x-api-key"]).toBeUndefined(); expect(success.body.headers.cookie).toBeUndefined();
      expect(success.headers["set-cookie"]).toBeUndefined(); expect(success.headers["cache-control"]).toBe("no-store");
      for (const path of ["/redirect", "/html", "/large"]) { f.route.path = path; expect((await get()).status).toBe(502); }
      f.route.path = "/slow"; f.route.timeoutMs = 40; expect((await get()).status).toBe(504);
    } finally {
      ingress.closeAllConnections(); api.closeAllConnections();
      await Promise.all([new Promise<void>((resolve) => ingress.close(() => resolve())), new Promise<void>((resolve) => api.close(() => resolve()))]);
    }
  });
  it("enforces a route-wide attempt budget before DB lookup or key quota and fails closed", async () => {
    const budget = vi.fn(async () => 20);
    const f = fixture("/echo", undefined, undefined, budget);
    const route = vi.spyOn(f.store, "route");
    const denied = await f.get();
    expect(denied.status).toBe(429); expect(denied.headers["retry-after"]).toBe("20");
    expect(budget).toHaveBeenCalledWith(f.route.id); expect(route).not.toHaveBeenCalled();
    await request(f.app).get(`/gateway/${f.route.id.toUpperCase()}`);
    expect(budget).toHaveBeenLastCalledWith(f.route.id);
    budget.mockRejectedValueOnce(new AppError(503, "RATE_LIMIT_UNAVAILABLE", "Unavailable."));
    expect((await f.get()).status).toBe(503); expect(route).not.toHaveBeenCalled();
  });
  it("keeps the total deadline monotonic when the wall clock moves backwards during admission", async () => {
    const f = fixture("/slow"); f.route.timeoutMs = 40;
    const route = f.store.route;
    let clock: ReturnType<typeof vi.spyOn> | undefined;
    f.store.route = async (id) => {
      const value = await route(id);
      const earlier = Date.now() - 60000;
      clock = vi.spyOn(Date, "now").mockReturnValue(earlier);
      return value;
    };
    try { expect((await f.get()).status).toBe(504); }
    finally { clock?.mockRestore(); }
  });
  it("records actual success, rejection and authenticated 429 exactly once without sensitive data", async () => {
    const rows: GatewayEvent[] = []; const recorder = createRecorder(async (row) => { rows.push(row); },createLogger("silent"));
    const f = fixture("/echo",undefined,recorder);
    await f.get("?query=SENTINEL").set("Cookie","SENTINEL").set("Authorization","SENTINEL");
    await request(f.app).get(`/gateway/${f.route.id}`).set("X-API-Key","invalid");
    const limited = fixture("/echo",async () => ({ allowed: false, limit: 5, remaining: 0, reset: 30 }),recorder); await limited.get();
    await expect.poll(() => rows.length).toBe(3);
    expect(rows.map((row) => row.httpStatus)).toEqual([200,401,429]); expect(rows.map((row) => row.outcome)).toEqual(["completed","rejected","rate_limited"]);
    expect(rows.every((row) => row.responseCompleted && row.durationMs >= 0)).toBe(true);
    expect(new Set(rows.map((row) => row.id)).size).toBe(3);
    expect(JSON.stringify(rows)).not.toContain("SENTINEL"); expect(JSON.stringify(rows)).not.toContain(f.raw);
  });
  it("telemetry insert failure cannot break an actual successful upstream response", async () => {
    const recorder = createRecorder(async () => { throw new Error("SENTINEL"); },createLogger("silent"));
    const f = fixture("/echo",undefined,recorder); expect((await f.get()).status).toBe(200);
    await expect.poll(() => recorder.health(f.route.ownerId).unconfirmed).toBe(1);
  });
  it("records timeouts and partial-response failures using actual committed status", async () => {
    const rows: GatewayEvent[] = []; const recorder = createRecorder(async (row) => { rows.push(row); },createLogger("silent"));
    const slow = fixture("/slow",undefined,recorder); slow.route.timeoutMs = 50;
    expect((await slow.get()).status).toBe(504);
    await expect(fixture("/chunked-large",undefined,recorder).get()).rejects.toThrow();
    expect((await fixture("/error",undefined,recorder).get()).status).toBe(503);
    await expect.poll(() => rows.length).toBe(3);
    expect(rows[0]).toMatchObject({ httpStatus: 504, responseCompleted: true, outcome: "timeout" });
    expect(rows[1]).toMatchObject({ httpStatus: 200, responseCompleted: false, outcome: "payload_limit" });
    expect(rows[2]).toMatchObject({ httpStatus: 503, responseCompleted: true, outcome: "completed" });
  });
  it("limits before forwarding, exposes consistent headers, and skips invalid credentials", async () => {
    let calls = 0;
    const f = fixture("/echo", async (_route, hash, limit) => {
      expect(hash).toMatch(/^[a-f0-9]{64}$/); expect(limit).toBe(5);
      calls++; return { allowed: calls <= 5, limit, remaining: Math.max(0, 5-calls), reset: 30 };
    });
    await request(f.app).get(`/gateway/${f.route.id}`).set("X-API-Key", "invalid"); expect(calls).toBe(0);
    for (let i=0;i<5;i++) expect((await f.get()).status).toBe(200);
    const before = hits; const denied = await f.get();
    expect(denied.status).toBe(429); expect(hits).toBe(before);
    expect(denied.headers).toMatchObject({ "ratelimit-limit": "5", "ratelimit-remaining": "0", "ratelimit-reset": "30", "retry-after": "30" });
  });
  it("fails closed when Redis admission fails", async () => {
    const f = fixture("/echo", async () => { throw new AppError(503, "RATE_LIMIT_UNAVAILABLE", "Gateway admission is temporarily unavailable."); });
    const before = hits; expect((await f.get()).status).toBe(503); expect(hits).toBe(before);
  });
  it("forwards configured path, permitted suffix, query bytes and status", async () => {
    const f = fixture(); const response = await f.get("/child?q=hello%20world&q=two");
    expect(response.status).toBe(200); expect(response.body.path).toBe("/echo/child?q=hello%20world&q=two");
    expect((await fixture("/error").get()).status).toBe(503);
    expect(response.headers["cache-control"]).toBe("no-store");
  });
  it("rejects missing, malformed, unknown and query credentials without upstream work", async () => {
    const f = fixture(); const before = hits;
    expect((await request(f.app).get(`/gateway/${f.route.id}`)).status).toBe(401);
    expect((await request(f.app).get(`/gateway/${f.route.id}`).set("X-API-Key", "bad")).status).toBe(401);
    expect((await request(f.app).get(`/gateway/${f.route.id}`).set("X-API-Key", `gf_live_${"0".repeat(64)}`)).status).toBe(401);
    expect((await f.get("?api_key=SENTINEL")).status).toBe(400);
    expect(hits).toBe(before);
  });
  it("rejects expired, revoked, wrong-route and wrong-owner keys", async () => {
    for (const change of [{ expiresAt: new Date(0) }, { revokedAt: new Date() }, { routeId: randomUUID() }, { ownerId: randomUUID() }]) {
      const f = fixture(); Object.assign(f.key, change); expect((await f.get()).status).toBe(401);
    }
  });
  it("rejects disabled, archived, missing routes and disallowed methods", async () => {
    for (const change of [{ enabled: false }, { archivedAt: new Date() }]) { const f = fixture(); Object.assign(f.route, change); expect((await f.get()).status).toBe(404); }
    const f = fixture(); expect((await request(f.app).get(`/gateway/${randomUUID()}`).set("X-API-Key", f.raw)).status).toBe(404);
    expect((await request(f.app).delete(`/gateway/${f.route.id}`).set("X-API-Key", f.raw)).status).toBe(405);
    f.route.methods = ["GET"]; expect((await request(f.app).head(`/gateway/${f.route.id}`).set("X-API-Key", f.raw)).status).toBe(405);
  });
  it("strips credentials, spoofing, connection-nominated headers and unsafe response headers", async () => {
    const f = fixture(); const r = await f.get().set("Cookie", "SENTINEL").set("Authorization", "SENTINEL").set("X-Forwarded-For", "SENTINEL").set("Forwarded", "SENTINEL").set("Connection", "accept").set("Accept", "SENTINEL");
    for (const name of ["cookie", "authorization", "x-api-key", "x-forwarded-for", "forwarded", "accept"]) expect(r.body.headers[name]).toBeUndefined();
    for (const name of ["set-cookie", "access-control-allow-origin", "x-internal", "location"]) expect(r.headers[name]).toBeUndefined();
    expect(r.headers["retry-after"]).toBe("3"); expect(r.headers["content-security-policy"]).toContain("sandbox");
    expect(f.logs()).not.toContain("SENTINEL"); expect(f.logs()).not.toContain(f.raw);
  });
  it("streams chunked text bodies without JSON parsing", async () => {
    const result = await chunked("body SENTINEL");
    expect(result.status).toBe(200); expect(JSON.parse(result.body).body).toBe("body SENTINEL");
  });
  it("bounds chunked requests and declared responses; blocks compressed/active content and redirects", async () => {
    const f = fixture();
    expect((await chunked("x".repeat(1048577))).status).toBe(413);
    expect((await f.get().set("Content-Encoding", "gzip")).status).toBe(415);
    for (const path of ["/redirect", "/html", "/large"]) expect((await fixture(path).get()).status).toBe(502);
    await expect(fixture("/chunked-large").get()).rejects.toThrow();
  });
  it("enforces deadlines, cancels upstream work, and sanitizes connection/database failures", async () => {
    const f = fixture("/slow"); f.route.timeoutMs = 50;
    expect((await f.get()).status).toBe(504);
    await new Promise((resolve) => setTimeout(resolve, 30)); expect(cancelled).toBeGreaterThan(0);
    const failed = fixture(); failed.target.baseUrl = "http://127.0.0.1:1"; expect((await failed.get()).status).toBe(502);
    failed.store.route = async () => { throw new Error("SENTINEL connection"); }; const response = await failed.get(); expect(response.status).toBe(503); expect(response.text).not.toContain("SENTINEL");
  });
  it("cancels a running upstream on downstream disconnect", async () => {
    const f = fixture("/slow"); const server = f.app.listen(0, "127.0.0.1"); await new Promise<void>((resolve) => server.once("listening", resolve));
    const addr = server.address(); if (!addr || typeof addr === "string") throw new Error("No port");
    const before = cancelled;
    const client = httpRequest({ hostname: "127.0.0.1", port: addr.port, path: `/gateway/${f.route.id}`, headers: { "X-API-Key": f.raw } }); client.on("error", () => {}); client.end();
    await new Promise((resolve) => setTimeout(resolve, 50)); client.destroy();
    await new Promise((resolve) => setTimeout(resolve, 50));
    server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); expect(cancelled).toBeGreaterThan(before);
  });
  it("rejects traversal, arbitrary hosts, unknown catalog services, and non-approved paths before connection", async () => {
    const f = fixture(); const before = hits;
    for (const suffix of ["/%2e%2e", "//evil", "/a%2fb", "/admin", "/https:evil"]) expect((await f.get(suffix)).status).toBe(400);
    for (const url of ["http://169.254.169.254:80", "http://localhost:4100", "https://example.com:443", "http://127.0.0.1:4100@evil:80", "http://127.0.0.1:4100/base"]) { f.target.baseUrl = url; expect((await f.get()).status).toBe(502); }
    f.route.upstreamServiceId = "arbitrary"; expect((await f.get()).status).toBe(400); expect(hits).toBe(before);
  });
});
