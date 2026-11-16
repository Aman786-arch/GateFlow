import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/lib/logger.js";
import { createRecorder, type GatewayEvent } from "../src/modules/analytics/recorder.js";
import { trafficBuckets, windows } from "../src/modules/analytics/http.js";
import type { AnalyticsStore, Snapshot } from "../src/modules/analytics/store.js";
import type { AuthStore } from "../src/modules/auth/store.js";
import { digest } from "../src/modules/auth/guard.js";
const logger = createLogger("silent");
const event = (ownerId: string = randomUUID()): GatewayEvent => ({ id: randomUUID(), ownerId, routeId: randomUUID(), startedAt: new Date(), method: "GET", httpStatus: 200, durationMs: 10, responseCompleted: true, outcome: "completed" });
const empty: Snapshot = { metrics: { total: 0, completed: 0, successRate: null, averageLatencyMs: null, errors4xx: 0, errors5xx: 0, rateLimited: 0, interrupted: 0 }, routes: [], recent: [], distribution: [], buckets: [] };
describe("bounded telemetry writer", () => {
  it("reports failures privately without throwing or exposing raw errors", async () => {
    const recorder = createRecorder(async () => { throw new Error("SENTINEL password/cookie"); },logger);
    const row = event(); recorder.record(row);
    await expect.poll(() => recorder.health(row.ownerId).unconfirmed).toBe(1);
    expect(recorder.health(randomUUID()).unconfirmed).toBe(0);
    expect(JSON.stringify(recorder.health(row.ownerId))).not.toContain("SENTINEL");
  });
  it("drops overflow, has no queue, and retains slots for timed-out unresolved writes", async () => {
    let release: (() => void) | undefined; let inserts = 0;
    const recorder = createRecorder(() => { inserts++; return new Promise<void>((resolve) => { release = resolve; }); },logger,1,10);
    const row = event(); recorder.record(row); recorder.record(event(row.ownerId));
    await expect.poll(() => recorder.health(row.ownerId).unconfirmed).toBe(2);
    recorder.record(event(row.ownerId));
    expect(inserts).toBe(1); expect(recorder.health(row.ownerId)).toMatchObject({ pending: 1, unconfirmed: 3 });
    release?.(); await expect.poll(() => recorder.health(row.ownerId).pending).toBe(0);
  });
  it("records successful metadata without retaining an error state", async () => {
    const records: GatewayEvent[] = []; const recorder = createRecorder(async (row) => { records.push(row); },logger);
    const row = event(); recorder.record(row);
    await expect.poll(() => records.length).toBe(1);
    expect(records[0]).toEqual(row); expect(recorder.health(row.ownerId).unconfirmed).toBe(0);
  });
});
describe("analytics boundary", () => {
  it("fills only empty buckets in the requested bounded interval", () => {
    const from = new Date("2026-11-16T00:00:00Z"); const to = new Date("2026-11-16T01:00:00Z");
    const rows = trafficBuckets({ ...empty, buckets: [{ bucket: 2, requests: 3 },{ bucket: 59, requests: 1 }] },from,to,60);
    expect(rows).toHaveLength(60); expect(rows[0]?.requests).toBe(0); expect(rows[2]?.requests).toBe(3); expect(rows.reduce((sum,row) => sum+row.requests,0)).toBe(4);
    expect(Object.keys(windows)).toEqual(["1h","24h","7d"]);
  });
  it("requires auth, derives ownership from session, rejects foreign route filters and unsafe query fields", async () => {
    const owners = [randomUUID(),randomUUID()]; const tokens = [randomBytes(32).toString("hex"),randomBytes(32).toString("hex")];
    const seen: string[] = []; const routeId = randomUUID();
    const store: AnalyticsStore = { insert: async () => {}, ownsRoute: async (owner,id) => owner === owners[0] && id === routeId,
      snapshot: async (owner) => { seen.push(owner); return empty; } };
    const auth: AuthStore = { createUser: async () => { throw new Error("Unused"); }, findUser: async () => null, createSession: async () => {}, revokeSession: async () => {}, findSession: async (hash) => {
      const index = tokens.findIndex((token) => digest(token) === hash); const id = owners[index];
      return id ? { id: randomUUID(), userId: id, tokenHash: hash, expiresAt: new Date(Date.now()+60000), revokedAt: null, user: { id, email: `user${index}@isolated.test` } } : null;
    } };
    const recorder = createRecorder(store.insert,logger);
    const app = createApp({ logger, probes: { postgres: async () => {}, redis: async () => {} }, auth: { store: auth, guard: async () => 0, origin: "http://localhost:3000", production: false, registrationEnabled: false }, analytics: { store, recorder } });
    const get = (path: string, user = 0) => request(app).get(path).set("Cookie", `gateflow-dev-session=${tokens[user]}`);
    expect((await request(app).get("/api/v1/analytics")).status).toBe(401);
    for (let user=0;user<2;user++) for (const range of ["1h","24h","7d"]) {
      const response = await get(`/api/v1/analytics?range=${range}`,user);
      expect(response.status).toBe(200); expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.body.data.metrics).toEqual(empty.metrics); expect(seen.at(-1)).toBe(owners[user]);
    }
    expect((await get(`/api/v1/analytics?routeId=${routeId}`,1)).status).toBe(404);
    expect((await get(`/api/v1/analytics?routeId=${routeId}`)).status).toBe(200);
    for (const query of ["range=30d","ownerId="+owners[1],"routeId=bad"]) expect((await get(`/api/v1/analytics?${query}`)).status).toBe(400);
    store.snapshot = async () => { throw new Error("SENTINEL database secret"); };
    const response = await get("/api/v1/analytics"); expect(response.status).toBe(503); expect(response.text).not.toContain("SENTINEL");
  });
});
