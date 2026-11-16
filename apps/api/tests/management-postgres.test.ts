import { randomBytes, randomUUID, createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { prismaManagementStore, type KeyInsert, type ManagementStore } from "../src/modules/management/store.js";
import type { RouteInput } from "@gateflow/contracts";
import { prismaAnalyticsStore } from "../src/modules/analytics/store.js";

// Opt-in only: never load .env or use DATABASE_URL. A disposable test database is
// required even though every run also uses its own random schema.
const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)("isolated PostgreSQL migrations and management store", () => {
  const schema = `gf_test_${randomBytes(12).toString("hex")}`;
  let pool: Pool;
  let db: PrismaClient;
  let store: ManagementStore;
  let created = false;
  const alice = randomUUID(); const bob = randomUUID();
  const input: RouteInput = { name: "Isolated catalog", path: "/products", upstreamServiceId: "sample-catalog", methods: ["GET"], enabled: true, timeoutMs: 5000, rateLimitPerMinute: 60 };
  const keyInput = (): KeyInsert => {
    const material = randomBytes(32).toString("hex"); const now = new Date();
    return { name: "Isolated key", keyHash: createHash("sha256").update(material).digest("hex"), displayPrefix: "test-only-prefix", createdAt: now, expiresAt: new Date(now.getTime() + 86400000) };
  };
  beforeAll(async () => {
    if (!testUrl) throw new Error("TEST_DATABASE_URL is required.");
    const url = new URL(testUrl);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !/^gateflow_test(?:_[a-z0-9]+)?$/.test(decodeURIComponent(url.pathname.slice(1)))) {
      throw new Error("Refusing test connection: database must be named gateflow_test or gateflow_test_<suffix>.");
    }
    for (const name of url.searchParams.keys()) {
      if (["options", "database", "dbname", "host", "hostaddr", "port", "user", "password", "service", "schema", "search_path"].includes(name)) {
        throw new Error("Refusing connection overrides in TEST_DATABASE_URL; keep only TLS connection parameters.");
      }
    }
    if (!/^gf_test_[a-f0-9]{24}$/.test(schema)) throw new Error("Invalid test schema.");
    const config = { connectionString: testUrl, connectionTimeoutMillis: 2000, statement_timeout: 4000, options: `-c search_path=${schema}` };
    pool = new Pool({ ...config, max: 2 });
    await pool.query(`CREATE SCHEMA "${schema}"`); created = true;
    for (const migration of ["20261116000100_auth_foundation", "20261116000200_routes_and_keys", "20261116000300_gateway_events"]) {
      await pool.query(await readFile(new URL(`../prisma/migrations/${migration}/migration.sql`, import.meta.url), "utf8"));
    }
    db = new PrismaClient({ adapter: new PrismaPg(config, { schema }), log: [] });
    store = prismaManagementStore(db);
    await db.user.createMany({ data: [{ id: alice, email: "alice@isolated.test", passwordHash: "not-an-auth-account" }, { id: bob, email: "bob@isolated.test", passwordHash: "not-an-auth-account" }] });
  }, 20000);
  afterAll(async () => {
    try {
      if (db) await db.$disconnect();
      // Only this run's validated random schema inside the explicitly named test DB.
      if (created && /^gf_test_[a-f0-9]{24}$/.test(schema)) await pool.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally { if (pool) await pool.end(); }
  }, 10000);
  it("enforces owner/path uniqueness, safe projections, scoped updates, and independent owners", async () => {
    const route = await store.createRoute(alice, input);
    expect(JSON.stringify(route)).not.toContain("ownerId");
    await expect(store.createRoute(alice, input)).rejects.toMatchObject({ code: "P2002" });
    await store.createRoute(bob, input);
    expect(await store.findRoute(bob, route.id)).toBeNull();
    expect(await store.updateRoute(bob, route.id, { ...input, enabled: false })).toBeNull();
    expect(await store.archiveRoute(bob, route.id, new Date())).toBe(false);
    expect(await store.createKey(bob, route.id, keyInput())).toBeNull();
    const key = await store.createKey(alice, route.id, keyInput());
    if (!key) throw new Error("Key not inserted");
    expect(await store.revokeKey(bob, key.id, new Date())).toBeNull();
    const revoked = await store.revokeKey(alice, key.id, new Date());
    expect((await store.revokeKey(alice, key.id, new Date()))?.revokedAt).toBe(revoked?.revokedAt);
    expect((await store.listKeys(bob)).length).toBe(0);
    expect(JSON.stringify(await store.listKeys(alice))).not.toContain("keyHash");
  });
  it("enforces composite ownership and database boundary checks", async () => {
    const route = await store.createRoute(alice, { ...input, path: "/status/500" });
    await expect(pool.query('INSERT INTO api_keys (id,owner_id,route_id,name,key_hash,display_prefix,expires_at) VALUES ($1,$2,$3,$4,$5,$6,now()+interval \'1 day\')', [randomUUID(), bob, route.id, "Wrong owner", keyInput().keyHash, "test-prefix"])).rejects.toMatchObject({ code: "23503" });
    await expect(pool.query('UPDATE api_routes SET rate_limit_per_minute=0 WHERE id=$1', [route.id])).rejects.toMatchObject({ code: "23514" });
    await expect(pool.query('UPDATE api_routes SET path=$1 WHERE id=$2', ["//untrusted", route.id])).rejects.toMatchObject({ code: "23514" });
    await expect(pool.query('UPDATE api_routes SET methods=ARRAY[\'TRACE\'] WHERE id=$1', [route.id])).rejects.toMatchObject({ code: "23514" });
  });
  it("serializes archive versus issuance without leaving live keys and frees the path", async () => {
    const route = await store.createRoute(alice, { ...input, path: "/health" });
    const [issued, archived] = await Promise.all([store.createKey(alice, route.id, keyInput()), store.archiveRoute(alice, route.id, new Date())]);
    expect(archived).toBe(true);
    expect(await store.findRoute(alice, route.id)).toBeNull();
    expect(await store.createKey(alice, route.id, keyInput())).toBeNull();
    const keys = await store.listKeys(alice, undefined, route.id);
    if (issued) expect(keys.find((key) => key.id === issued.id)?.revokedAt).toBeTruthy();
    expect(keys.every((key) => key.revokedAt !== null && key.routeArchived)).toBe(true);
    expect((await store.createRoute(alice, { ...input, path: "/health" })).id).not.toBe(route.id);
  });
  it("aggregates isolated actual SQL fixtures with owner/time filters and exact null semantics", async () => {
    const analytics = prismaAnalyticsStore(db);
    const a = await store.createRoute(alice,{ ...input, path: "/delay/1" }); const b = await store.createRoute(bob,{ ...input, path: "/delay/2" });
    const now = new Date(); const from = new Date(now.getTime()-3600000); const to = new Date(now.getTime()+1000);
    const base = { ownerId: alice, routeId: a.id, startedAt: now, method: "GET", responseCompleted: true, outcome: "completed" };
    await db.requestEvent.createMany({ data: [
      { ...base, id: randomUUID(), httpStatus: 200, durationMs: 10 },
      { ...base, id: randomUUID(), httpStatus: 500, durationMs: 30 },
      { ...base, id: randomUUID(), httpStatus: 429, durationMs: 20, outcome: "rate_limited" },
      { ...base, id: randomUUID(), httpStatus: 200, durationMs: 900, responseCompleted: false, outcome: "timeout" },
      { ...base, id: randomUUID(), ownerId: bob, routeId: b.id, httpStatus: 200, durationMs: 1234 },
      { ...base, id: randomUUID(), startedAt: new Date(from.getTime()-1), httpStatus: 200, durationMs: 9999 },
    ] });
    const snapshot = await analytics.snapshot(alice,from,to,60);
    expect(snapshot.metrics).toMatchObject({ total: 4, completed: 3, averageLatencyMs: 20, errors4xx: 1, errors5xx: 1, rateLimited: 1, interrupted: 1 });
    expect(snapshot.metrics.successRate).toBeCloseTo(100/3);
    expect(snapshot.recent).toHaveLength(4); expect(snapshot.routes.map((row) => row.routeId)).toEqual([a.id]);
    expect(snapshot.buckets.reduce((sum,row) => sum+row.requests,0)).toBe(4);
    expect(snapshot.distribution).toContainEqual({ category: "Interrupted", requests: 1 });
    expect((await analytics.snapshot(bob,from,to,60)).metrics.total).toBe(1);
    const zero = await analytics.snapshot(randomUUID(),from,to,60);
    expect(zero.metrics).toMatchObject({ total: 0, successRate: null, averageLatencyMs: null });
    await expect(analytics.insert({ ...base, id: randomUUID(), ownerId: bob, httpStatus: 200, durationMs: 1, outcome: "completed" })).rejects.toMatchObject({ code: "P2003" });
  });
});
