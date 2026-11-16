import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { routeInputSchema, type ApiKey, type ApiRoute, type RouteInput } from "@gateflow/contracts";
import { createApp } from "../src/app.js";
import { createTrustedServices } from "../src/config/trusted-services.js";
import { createLogger } from "../src/lib/logger.js";
import { digest } from "../src/modules/auth/guard.js";
import type { AuthStore } from "../src/modules/auth/store.js";
import type { KeyInsert, ManagementStore } from "../src/modules/management/store.js";

const origin = "http://localhost:3000";
const valid: RouteInput = { name: "Catalog", path: "/products", upstreamServiceId: "sample-catalog", methods: ["GET"], rateLimitPerMinute: 60, timeoutMs: 5000, enabled: true };
function fixture() {
  const owners = [randomUUID(), randomUUID()];
  const tokens = [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")];
  const hashes = tokens.map(digest);
  const routes: (ApiRoute & { ownerId: string; archivedAt: Date | null })[] = [];
  const keys: (ApiKey & { ownerId: string; keyHash: string })[] = [];
  const routeDto = (route: typeof routes[number]): ApiRoute => ({ id: route.id, name: route.name, path: route.path, upstreamServiceId: route.upstreamServiceId, methods: route.methods, rateLimitPerMinute: route.rateLimitPerMinute, timeoutMs: route.timeoutMs, enabled: route.enabled, createdAt: route.createdAt, updatedAt: route.updatedAt });
  const keyDto = (key: typeof keys[number]): ApiKey => {
    const route = routes.find((route) => route.id === key.routeId)!;
    return { id: key.id, name: key.name, routeId: key.routeId, routeName: route.name, displayPrefix: key.displayPrefix, createdAt: key.createdAt, expiresAt: key.expiresAt, revokedAt: key.revokedAt, routeArchived: route.archivedAt !== null };
  };
  const owned = (ownerId: string, id: string) => routes.find((route) => route.ownerId === ownerId && route.id === id && !route.archivedAt);
  const conflict = (ownerId: string, input: RouteInput, id?: string) => { if (routes.some((route) => route.ownerId === ownerId && route.path === input.path && !route.archivedAt && route.id !== id)) throw Object.assign(new Error("SENTINEL SQL"), { code: "P2002" }); };
  const store: ManagementStore = {
    async listRoutes(ownerId, after) { return routes.filter((route) => route.ownerId === ownerId && !route.archivedAt && (!after || route.id > after)).sort((a, b) => a.id.localeCompare(b.id)).slice(0, 51).map(routeDto); },
    async findRoute(ownerId, id) { const route = owned(ownerId, id); return route ? routeDto(route) : null; },
    async createRoute(ownerId, input) {
      conflict(ownerId, input);
      const now = new Date().toISOString();
      const route = { ...input, ownerId, id: randomUUID(), archivedAt: null, createdAt: now, updatedAt: now }; routes.push(route); return routeDto(route);
    },
    async updateRoute(ownerId, id, input) { const route = owned(ownerId, id); if (!route) return null; conflict(ownerId, input, id); Object.assign(route, input, { updatedAt: new Date().toISOString() }); return routeDto(route); },
    async archiveRoute(ownerId, id, now) {
      const route = owned(ownerId, id); if (!route) return false;
      route.archivedAt = now; route.enabled = false;
      for (const key of keys) if (key.ownerId === ownerId && key.routeId === id && !key.revokedAt) key.revokedAt = now.toISOString();
      return true;
    },
    async listKeys(ownerId, after, routeId) { return keys.filter((key) => key.ownerId === ownerId && (!after || key.id > after) && (!routeId || key.routeId === routeId)).sort((a, b) => a.id.localeCompare(b.id)).slice(0, 51).map(keyDto); },
    async createKey(ownerId, routeId, input: KeyInsert) {
      if (!owned(ownerId, routeId)) return null;
      const key = { id: randomUUID(), ownerId, routeId, routeName: "", name: input.name, displayPrefix: input.displayPrefix, keyHash: input.keyHash, createdAt: input.createdAt.toISOString(), expiresAt: input.expiresAt.toISOString(), revokedAt: null, routeArchived: false };
      keys.push(key); return keyDto(key);
    },
    async revokeKey(ownerId, id, now) { const key = keys.find((key) => key.id === id && key.ownerId === ownerId); if (!key) return null; key.revokedAt ??= now.toISOString(); return keyDto(key); },
  };
  const auth: AuthStore = {
    findUser: async () => null,
    createUser: async () => { throw new Error("Unused"); }, createSession: async () => {}, revokeSession: async () => {},
    async findSession(tokenHash) {
      const index = hashes.indexOf(tokenHash); const ownerId = owners[index]; if (!ownerId) return null;
      return { id: randomUUID(), userId: ownerId, tokenHash, expiresAt: new Date(Date.now() + 60000), revokedAt: null, user: { id: ownerId, email: `user${index}@example.test` } };
    },
  };
  let logs = "";
  const sink = new Writable({ write(chunk, _encoding, done) { logs += String(chunk); done(); } });
  const app = createApp({ logger: createLogger("info", sink), probes: { postgres: async () => {}, redis: async () => {} }, auth: { store: auth, guard: async () => 0, origin, production: false, registrationEnabled: false }, management: { store, catalog: createTrustedServices() } });
  const get = (path: string, user = 0) => request(app).get(`/api/v1${path}`).set("Cookie", `gateflow-dev-session=${tokens[user]}`);
  const mutate = (method: "post" | "patch" | "delete", path: string, body: object = {}, user = 0) => request(app)[method](`/api/v1${path}`).set("Cookie", `gateflow-dev-session=${tokens[user]}`).set("Origin", origin).set("X-GateFlow-Request", "1").send(body);
  const createRoute = (body: object = valid, user = 0) => mutate("post", "/routes", body, user);
  return { app, store, owners, routes, keys, get, mutate, createRoute, logs: () => logs };
}

describe("route and API key management", () => {
  it("requires authentication on all management endpoints and rejects CSRF", async () => {
    const f = fixture();
    for (const path of ["/routes", `/routes/${randomUUID()}`, "/api-keys", "/upstreams"]) expect((await request(f.app).get(`/api/v1${path}`)).status).toBe(401);
    for (const [method, path] of [["post", "/routes"], ["patch", `/routes/${randomUUID()}`], ["delete", `/routes/${randomUUID()}`], ["post", `/routes/${randomUUID()}/api-keys`], ["post", `/api-keys/${randomUUID()}/revoke`]] as const) {
      expect((await request(f.app)[method](`/api/v1${path}`).set("Origin", origin).set("X-GateFlow-Request", "1").send(valid)).status).toBe(401);
      expect((await request(f.app)[method](`/api/v1${path}`).send(valid)).status).toBe(403);
    }
  });
  it("lists only safe trusted-service metadata and cannot create arbitrary targets", async () => {
    const f = fixture(); const response = await f.get("/upstreams");
    expect(response.status).toBe(200); expect(response.body.data[0].id).toBe("sample-catalog");
    expect(response.text).not.toContain("127.0.0.1"); expect(response.text).not.toContain("baseUrl");
    for (const body of [{ ...valid, upstreamServiceId: "http://169.254.169.254" }, { ...valid, upstreamUrl: "http://127.0.0.1" }, { ...valid, methods: ["POST"] }, { ...valid, path: "/admin" }]) expect((await f.createRoute(body)).status).toBe(400);
    expect(f.routes).toHaveLength(0);
  });
  it("creates, lists, reads, edits, disables, and enables owned routes", async () => {
    const f = fixture(); const response = await f.createRoute(); const id: string = response.body.data.id;
    expect(response.status).toBe(201); expect(response.body.data.path).toBe("/products"); expect(response.text).not.toContain("ownerId");
    expect((await f.get("/routes")).body.data).toHaveLength(1);
    expect((await f.get(`/routes/${id}`)).status).toBe(200);
    const update = await f.mutate("patch", `/routes/${id}`, { name: "Updated", rateLimitPerMinute: 5, enabled: false, methods: ["GET", "HEAD"] });
    expect(update.body.data).toMatchObject({ id, name: "Updated", enabled: false, rateLimitPerMinute: 5 });
    expect((await f.mutate("patch", `/routes/${id}`, { enabled: true })).body.data.enabled).toBe(true);
  });
  it("rejects duplicate active paths on create and edit, including disabled routes", async () => {
    const f = fixture(); await f.createRoute({ ...valid, enabled: false });
    expect((await f.createRoute()).status).toBe(409);
    const second = await f.createRoute({ ...valid, path: "/health" });
    expect((await f.mutate("patch", `/routes/${second.body.data.id}`, { path: "/products" })).status).toBe(409);
    expect((await f.createRoute(valid, 1)).status).toBe(201);
  });
  it("validates bounds, methods, safe paths, and rejects supplied IDs/owners", async () => {
    const f = fixture();
    const changes = [{ name: " " }, { name: "x".repeat(81) }, { path: "https://example.test" }, { path: "//host" }, { path: "/products/../health" }, { path: "/products%2fhealth" }, { path: "/products?secret=x" }, { path: "/products/" }, { path: "/products\\health" }, { methods: [] }, { methods: ["GET", "GET"] }, { methods: ["TRACE"] }, { rateLimitPerMinute: 0 }, { rateLimitPerMinute: 121 }, { rateLimitPerMinute: 1.5 }, { timeoutMs: 999 }, { timeoutMs: 10001 }, { enabled: "true" }, { ownerId: f.owners[1] }, { id: randomUUID() }];
    for (const change of changes) expect((await f.createRoute({ ...valid, ...change })).status).toBe(400);
    const created = await f.createRoute();
    for (const change of [{}, { ownerId: f.owners[1] }, { methods: [] }, { path: "/admin" }]) expect((await f.mutate("patch", `/routes/${created.body.data.id}`, change)).status).toBe(400);
  });
  it("supports configured sample paths without allowing encoded or out-of-range delays", () => {
    const service = createTrustedServices()[0];
    for (const path of ["/products", "/health", "/status/500", "/delay/0", "/delay/10000"]) expect(service.allowsPath(path)).toBe(true);
    for (const path of ["/delay/10001", "/delay/-1", "/delay/00", "/status/302", "/status/200/else", "/%2e%2e"]) expect(service.allowsPath(path)).toBe(false);
    expect(routeInputSchema.safeParse({ ...valid, path: "/a\u0000b" }).success).toBe(false);
  });
  it("returns indistinguishable 404 for foreign/missing resource IDs across all operations", async () => {
    const f = fixture(); const own = await f.createRoute(); const foreign = await f.createRoute({ ...valid, path: "/health" }, 1);
    const foreignId: string = foreign.body.data.id; const key = await f.mutate("post", `/routes/${foreignId}/api-keys`, { name: "Bob's key" }, 1);
    const keyId: string = key.body.data.key.id;
    for (const id of [foreignId, randomUUID()]) {
      expect((await f.get(`/routes/${id}`)).status).toBe(404);
      expect((await f.mutate("patch", `/routes/${id}`, { enabled: false })).status).toBe(404);
      expect((await f.mutate("delete", `/routes/${id}`)).status).toBe(404);
      expect((await f.mutate("post", `/routes/${id}/api-keys`, { name: "Intruder" })).status).toBe(404);
      expect((await f.get(`/api-keys?routeId=${id}`)).status).toBe(404);
    }
    expect((await f.mutate("post", `/api-keys/${keyId}/revoke`)).status).toBe(404);
    expect((await f.mutate("post", `/api-keys/${randomUUID()}/revoke`)).status).toBe(404);
    expect((await f.get("/routes")).body.data.map((row: ApiRoute) => row.id)).toEqual([own.body.data.id]);
    expect((await f.get("/api-keys")).body.data).toEqual([]);
    expect((await f.get("/api-keys", 1)).body.data).toHaveLength(1);
  });
  it("creates distinct high-entropy keys, persists only hashes, and reveals exactly in creation", async () => {
    const f = fixture(); const route = await f.createRoute(); const id: string = route.body.data.id;
    const first = await f.mutate("post", `/routes/${id}/api-keys`, { name: "Client", expiresInDays: 7 });
    const second = await f.mutate("post", `/routes/${id}/api-keys`, { name: "Another" });
    expect(first.status).toBe(201);
    const raw: string = first.body.data.plaintext;
    expect(raw).toMatch(/^gf_live_[a-f0-9]{64}$/); expect(second.body.data.plaintext).not.toBe(raw);
    expect(f.keys[0]?.keyHash).toBe(createHash("sha256").update(raw).digest("hex"));
    expect(JSON.stringify(f.keys)).not.toContain(raw);
    expect(new Date(first.body.data.key.expiresAt).getTime() - new Date(first.body.data.key.createdAt).getTime()).toBe(7 * 86400000);
    const list = await f.get("/api-keys");
    expect(list.text).not.toContain(raw); expect(list.text).not.toContain("keyHash"); expect(list.text).not.toContain("ownerId");
    expect((await f.get(`/api-keys/${first.body.data.key.id}`)).status).toBe(404);
    const revoked = await f.mutate("post", `/api-keys/${first.body.data.key.id}/revoke`);
    expect(revoked.text).not.toContain(raw); expect(f.logs()).not.toContain(raw); expect(f.logs()).not.toContain(f.keys[0]?.keyHash);
  });
  it("revokes idempotently, keeps metadata, and isolates route key lists", async () => {
    const f = fixture(); const one = await f.createRoute(); const two = await f.createRoute({ ...valid, path: "/health" });
    const key = await f.mutate("post", `/routes/${one.body.data.id}/api-keys`, { name: "Revoke me" });
    const path = `/api-keys/${key.body.data.key.id}/revoke`;
    const first = await f.mutate("post", path); const second = await f.mutate("post", path);
    expect(first.status).toBe(200); expect(second.body.data.revokedAt).toBe(first.body.data.revokedAt);
    expect((await f.get(`/api-keys?routeId=${two.body.data.id}`)).body.data).toHaveLength(0);
    expect((await f.get("/api-keys")).body.data).toHaveLength(1);
  });
  it("archives instead of deleting, revokes keys, and blocks edits/new keys afterward", async () => {
    const f = fixture(); const created = await f.createRoute(); const id: string = created.body.data.id;
    await f.mutate("post", `/routes/${id}/api-keys`, { name: "First" }); await f.mutate("post", `/routes/${id}/api-keys`, { name: "Second" });
    expect((await f.mutate("delete", `/routes/${id}`)).status).toBe(204);
    expect(f.routes).toHaveLength(1); expect(f.routes[0]?.enabled).toBe(false); expect(f.keys.every((key) => key.revokedAt !== null)).toBe(true);
    expect((await f.get("/routes")).body.data).toHaveLength(0);
    expect((await f.get(`/routes/${id}`)).status).toBe(404);
    expect((await f.mutate("patch", `/routes/${id}`, { enabled: true })).status).toBe(404);
    expect((await f.mutate("post", `/routes/${id}/api-keys`, { name: "Late key" })).status).toBe(404);
    expect((await f.get("/api-keys")).body.data.every((key: ApiKey) => key.routeArchived)).toBe(true);
    expect((await f.createRoute()).status).toBe(201);
  });
  it("validates expiry and key name; never accepts client-supplied key material", async () => {
    const f = fixture(); const route = await f.createRoute(); const path = `/routes/${route.body.data.id}/api-keys`;
    for (const body of [{ name: "" }, { name: "x".repeat(81) }, { name: "Valid", expiresInDays: 0 }, { name: "Valid", expiresInDays: 91 }, { name: "Valid", expiresInDays: 1.1 }, { name: "Valid", plaintext: "SENTINEL" }, { name: "Valid", ownerId: f.owners[1] }]) expect((await f.mutate("post", path, body)).status).toBe(400);
    expect(f.keys).toHaveLength(0);
  });
  it("bounds lists with stable cursors and rejects invalid IDs/query fields", async () => {
    const f = fixture();
    for (let index = 0; index < 55; index++) await f.store.createRoute(f.owners[0]!, { ...valid, path: `/test${index}` });
    const first = await f.get("/routes");
    expect(first.body.data).toHaveLength(50); expect(first.body.meta.nextCursor).toBeTruthy();
    const second = await f.get(`/routes?after=${first.body.meta.nextCursor}`);
    expect(second.body.data).toHaveLength(5); expect(second.body.meta.nextCursor).toBeNull();
    expect(new Set([...first.body.data, ...second.body.data].map((route: ApiRoute) => route.id)).size).toBe(55);
    for (const path of ["/routes/not-a-uuid", "/routes?limit=99999", "/routes?after=bad", "/api-keys?routeId=bad"]) expect((await f.get(path)).status).toBe(400);
  });
  it("keeps failures and sensitive configured values out of responses and operational logs", async () => {
    const f = fixture(); const response = await f.createRoute({ ...valid, name: "SENTINEL_NAME" }); const id: string = response.body.data.id;
    await f.mutate("post", `/routes/${id}/api-keys`, { name: "SENTINEL_KEYNAME" });
    f.store.listRoutes = vi.fn().mockRejectedValue(new Error("postgresql://SENTINEL_PASSWORD"));
    const failed = await f.get("/routes?after=" + randomUUID());
    expect(failed.status).toBe(503); expect(failed.text).not.toContain("SENTINEL"); expect(f.logs()).not.toContain("SENTINEL");
  });
});
