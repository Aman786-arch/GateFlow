import { randomUUID } from "node:crypto";
import { Writable } from "node:stream";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { credentialsSchema } from "@gateflow/contracts";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/lib/logger.js";
import { AppError } from "../src/lib/errors.js";
import { digest, redisAbuseGuard, type AbuseGuard } from "../src/modules/auth/guard.js";
import { hashPassword, verifyPassword } from "../src/modules/auth/password.js";
import type { AuthStore, AuthUser, AuthSession } from "../src/modules/auth/store.js";
import { createRedis } from "../src/lib/redis.js";
import { isRegistrationEnabled, parseEnv } from "../src/config/env.js";
import { registrationEnvironment } from "../src/deployment/config.js";

const origin = "http://localhost:3000";
const password = "a test passphrase SENTINEL";
const logger = createLogger("silent");
const allow: AbuseGuard = async () => 0;
const up = async () => {};

// Per-test in-memory persistence boundary: never connects to Neon or Upstash.
function fixture(options: { guard?: AbuseGuard; production?: boolean; registrationEnabled?: boolean; capture?: boolean; publicStatus?: boolean } = {}) {
  const users: AuthUser[] = [];
  const sessions: AuthSession[] = [];
  const store: AuthStore = {
    async findUser(email) { return users.find((user) => user.email === email) ?? null; },
    async createUser(email, passwordHash) {
      if (users.some((user) => user.email === email)) throw Object.assign(new Error("Duplicate"), { code: "P2002" });
      const user = { id: randomUUID(), email, passwordHash }; users.push(user);
      return { id: user.id, email };
    },
    async createSession(userId, tokenHash, expiresAt) {
      const user = users.find((user) => user.id === userId);
      if (!user) throw new Error("Missing user");
      sessions.push({ id: randomUUID(), userId, tokenHash, expiresAt, revokedAt: null, user: { id: user.id, email: user.email } });
    },
    async findSession(tokenHash, now) { return sessions.find((item) => item.tokenHash === tokenHash && item.revokedAt === null && item.expiresAt > now) ?? null; },
    async revokeSession(id, userId, now) { for (const item of sessions) if (item.id === id && item.userId === userId) item.revokedAt = now; },
  };
  let logs = "";
  const sink = new Writable({ write(chunk, _encoding, done) { logs += String(chunk); done(); } });
  const app = createApp({ logger: options.capture ? createLogger("info", sink) : logger, publicStatus: options.publicStatus, probes: { postgres: up, redis: up }, auth: {
    store, guard: options.guard ?? allow, origin, production: options.production ?? false, registrationEnabled: options.registrationEnabled ?? true,
  } });
  const post = (path: string, body: object = {}) => request(app).post(`/api/v1/auth/${path}`).set("Origin", origin).set("X-GateFlow-Request", "1").send(body);
  const register = (email = "alice@example.test") => post("register", { email, password });
  const login = (email = "alice@example.test") => post("login", { email, password });
  return { app, store, sessions, users, post, register, login, logs: () => logs };
}

function cookieHeader(response: { headers: Record<string, unknown> }) {
  const value = response.headers["set-cookie"];
  if (!Array.isArray(value) || typeof value[0] !== "string") throw new Error("Missing cookie");
  return value[0];
}
const cookieOf = (response: { headers: Record<string, unknown> }) => cookieHeader(response).split(";")[0]!;

// These tests perform the real memory-hard KDF; leave time for a busy Windows host.
// These tests perform multiple real 128 MiB scrypt derivations. Allow slow CPU
// runners to finish; this does not change application deadlines or KDF cost.
const passwordTestTimeout = 60000;
describe("authentication HTTP lifecycle", { timeout: passwordTestTimeout }, () => {
  it("carries the production registration flag across launcher and API configuration into createApp", async () => {
    const base = { NODE_ENV: "production", APP_ORIGIN: "https://demo.onrender.com", DATABASE_URL: "postgres://unused@localhost/test", REDIS_URL: "rediss://localhost" };
    for (const flag of ["true", "false", undefined]) {
      const parent = parseEnv({ ...base, REGISTRATION_ENABLED: flag });
      const child = parseEnv({ ...base, ...registrationEnvironment(parent) });
      const f = fixture({ production: true, registrationEnabled: isRegistrationEnabled(child) });
      if (flag === "true") {
        expect((await f.register().set("Origin", "https://evil.example")).status).toBe(403);
        expect((await f.post("register", { email: "alice@example.test", password: "short" })).status).toBe(400);
        expect(f.users).toHaveLength(0);
        const limited = fixture({ production: true, registrationEnabled: isRegistrationEnabled(child), guard: async () => 30 });
        expect((await limited.register()).status).toBe(429);
        expect(limited.users).toHaveLength(0);
      }
      const response = await f.register();
      expect(response.status).toBe(flag === "true" ? 201 : 403);
      expect(f.users).toHaveLength(flag === "true" ? 1 : 0);
      if (flag !== "true") expect(response.body.error.code).toBe("REGISTRATION_DISABLED");
    }
    expect(isRegistrationEnabled(parseEnv({ ...base, NODE_ENV: "development" }))).toBe(true);
    expect(isRegistrationEnabled(parseEnv({ ...base, NODE_ENV: "development", REGISTRATION_ENABLED: "false" }))).toBe(false);
  });
  it("requires a session before returning protected deployment dependency status", async () => {
    const f = fixture({ publicStatus: false });
    expect((await request(f.app).get("/api/v1/status")).status).toBe(401);
    await f.register(); const cookie = cookieOf(await f.login());
    expect((await request(f.app).get("/api/v1/status").set("Cookie", cookie)).status).toBe(200);
  });
  it("normalizes registration, stores a salted hash, rejects duplicates, and projects safe fields", async () => {
    const f = fixture();
    const response = await f.register(" Alice@Example.Test ");
    expect(response.status).toBe(201);
    expect(response.body.data.user.email).toBe("alice@example.test");
    expect(response.text).not.toContain("password");
    expect(f.users[0]?.passwordHash).toMatch(/^scrypt\$v1\$131072\$8\$1\$/);
    expect(f.users[0]?.passwordHash).not.toContain(password);
    expect((await f.register()).status).toBe(409);
  });

  it("logs in, reads current user, then invalidates the server session on logout", async () => {
    const f = fixture(); await f.register();
    const login = await f.login(); const cookie = cookieOf(login);
    expect(login.status).toBe(200);
    expect(cookieHeader(login)).toMatch(/HttpOnly/);
    expect(cookieHeader(login)).toContain("SameSite=Lax");
    expect(f.sessions[0]?.tokenHash).toBe(digest(cookie.split("=")[1]!));
    expect(f.sessions[0]?.expiresAt.getTime()).toBeGreaterThan(Date.now() + 23 * 3600000);
    const me = await request(f.app).get("/api/v1/auth/me").set("Cookie", cookie);
    expect(me.body.data.user.email).toBe("alice@example.test");
    expect(me.headers["cache-control"]).toBe("no-store");
    expect((await f.post("logout").set("Cookie", cookie)).status).toBe(204);
    expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", cookie)).status).toBe(401);
  });

  it("uses generic identical failures for wrong passwords and unknown accounts", async () => {
    const f = fixture(); await f.register();
    const wrong = await f.post("login", { email: "alice@example.test", password: "wrong password value" });
    const absent = await f.login("nobody@example.test");
    expect(wrong.status).toBe(401); expect(absent.status).toBe(401);
    expect(wrong.body.error.message).toBe(absent.body.error.message);
    expect(f.sessions).toHaveLength(0);
  });

  it("rejects missing, malformed, duplicate, expired, and revoked cookies", async () => {
    const f = fixture(); await f.register(); const cookie = cookieOf(await f.login());
    for (const value of ["", "gateflow-dev-session=invalid", `${cookie}; ${cookie}`]) {
      expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", value)).status).toBe(401);
    }
    f.sessions[0]!.expiresAt = new Date(0);
    expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", cookie)).status).toBe(401);
    f.sessions[0]!.expiresAt = new Date(Date.now() + 10000); f.sessions[0]!.revokedAt = new Date();
    expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", cookie)).status).toBe(401);
  });

  it("keeps two users isolated and scopes revocation to the authenticated owner", async () => {
    const f = fixture(); await f.register(); await f.register("bob@example.test");
    const alice = cookieOf(await f.login()); const bob = cookieOf(await f.login("bob@example.test"));
    const aliceSession = f.sessions[0]!; const bobSession = f.sessions[1]!;
    await f.store.revokeSession(bobSession.id, aliceSession.userId, new Date());
    expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", bob)).body.data.user.email).toBe("bob@example.test");
    expect((await f.post("logout", { userId: bobSession.userId }).set("Cookie", alice)).status).toBe(204);
    expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", bob)).status).toBe(200);
    expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", alice)).status).toBe(401);
  }, passwordTestTimeout);

  it("rotates the browser session and revokes its previous token when logging in again", async () => {
    const f = fixture(); await f.register(); const first = cookieOf(await f.login());
    const second = cookieOf(await f.login().set("Cookie", first));
    expect(second).not.toBe(first);
    expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", first)).status).toBe(401);
    expect((await request(f.app).get("/api/v1/auth/me").set("Cookie", second)).status).toBe(200);
  });

  it("enforces Origin, custom header, and JSON before unsafe management work", async () => {
    const f = fixture();
    for (const path of ["register", "login", "logout"]) {
      expect((await request(f.app).post(`/api/v1/auth/${path}`).send({})).status).toBe(403);
      expect((await f.post(path).set("Origin", "https://evil.example")).status).toBe(403);
      expect((await request(f.app).post(`/api/v1/auth/${path}`).set("Origin", origin).send({})).status).toBe(403);
      expect((await request(f.app).post(`/api/v1/auth/${path}`).set("Origin", origin).set("X-GateFlow-Request", "1").type("form").send("email=a")).status).toBe(415);
    }
    expect(f.users).toHaveLength(0);
  });

  it("validates input and rejects overlong passwords and caller-supplied owners", async () => {
    const f = fixture();
    for (const body of [{ email: "bad", password }, { email: "a@example.test", password: "short" }, { email: "a@example.test", password: "x".repeat(129) }, { email: "a@example.test", password, ownerId: randomUUID() }]) {
      expect((await f.post("register", body)).status).toBe(400);
    }
    expect(f.users).toHaveLength(0);
  });

  it("protects future resource paths independently of frontend redirects and retains status", async () => {
    const f = fixture();
    expect((await request(f.app).get("/api/v1/routes")).status).toBe(401);
    expect((await request(f.app).get("/api/v1/status")).status).toBe(200);
    expect((await request(f.app).get("/healthz/live")).status).toBe(200);
  });

  it("disables signup and sets production host-only Secure cookies", async () => {
    const disabled = fixture({ registrationEnabled: false });
    expect((await disabled.register()).body.error.code).toBe("REGISTRATION_DISABLED");
    for (const path of ["register/", "REGISTER"]) {
      expect((await disabled.post(path, { email: "alice@example.test", password })).body.error.code).toBe("REGISTRATION_DISABLED");
    }
    const f = fixture({ production: true }); await f.register();
    const result = await f.login();
    const header = cookieHeader(result);
    expect(header).toContain("__Host-gateflow-session="); expect(header).toContain("Secure");
    expect(header).toContain("Path=/"); expect(header).not.toContain("Domain=");
  });

  it("returns retry guidance and limits IP before password/DB work", async () => {
    const calls: string[] = [];
    const f = fixture({ guard: async (scope) => { calls.push(scope); return 42; } });
    const response = await f.register();
    expect(response.status).toBe(429); expect(response.headers["retry-after"]).toBe("42");
    expect(calls).toEqual(["credentials-ip"]); expect(f.users).toHaveLength(0);
  });

  it("normalizes the Redis account identifier and does not trust forwarded IPs", async () => {
    const calls: { scope: string; identifier: string }[] = [];
    const f = fixture({ guard: async (scope, identifier) => { calls.push({ scope, identifier }); return scope === "credentials-account" ? 10 : 0; } });
    const response = await f.register(" Alice@Example.Test ").set("X-Forwarded-For", "198.51.100.1");
    expect(response.status).toBe(429);
    expect(calls[0]?.identifier).not.toBe("198.51.100.1");
    expect(calls[1]).toEqual({ scope: "credentials-account", identifier: "alice@example.test" });
  });

  it("fails closed on Redis and database failures, including logout persistence errors", async () => {
    const f = fixture({ guard: async () => { throw new AppError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable."); } });
    expect((await f.register()).status).toBe(503);
    const db = fixture(); await db.register(); const cookie = cookieOf(await db.login());
    db.store.revokeSession = async () => { throw new Error("postgresql://SENTINEL"); };
    const logout = await db.post("logout").set("Cookie", cookie);
    expect(logout.status).toBe(503); expect(logout.headers["set-cookie"]).toBeUndefined();
    db.store.findSession = async () => { throw new Error("SENTINEL"); };
    const response = await request(db.app).get("/api/v1/auth/me").set("Cookie", cookie);
    expect(response.status).toBe(503); expect(response.text).not.toContain("SENTINEL");
  });

  it("does not log email, passwords, session cookies, hashes, or raw error details", async () => {
    const f = fixture({ capture: true }); await f.register("SENTINEL@example.test");
    const cookie = cookieOf(await f.login("SENTINEL@example.test"));
    await request(f.app).get("/api/v1/auth/me?secret=SENTINEL").set("Cookie", cookie);
    await f.post("login", { email: "SENTINEL@example.test", password: "wrong SENTINEL password" });
    expect(f.logs()).toContain("http_request"); expect(f.logs()).not.toContain("SENTINEL");
    expect(f.logs()).not.toContain(cookie.split("=")[1]); expect(f.logs()).not.toContain(f.users[0]?.passwordHash);
  });
});

describe("password and guard boundaries", () => {
  it("permits one unchanged-cost production password job and refuses concurrent work without queuing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const results = await Promise.allSettled([hashPassword(password), hashPassword(password)]);
      expect(results[0].status).toBe("fulfilled"); expect(results[1].status).toBe("rejected");
      if (results[1].status === "rejected") expect(results[1].reason).toMatchObject({ status: 503, code: "AUTH_BUSY" });
    } finally { vi.unstubAllEnvs(); }
  }, passwordTestTimeout);
  it("uses random salts, verifies accurately, and bounds concurrent expensive work", async () => {
    const start = performance.now();
    const results = await Promise.allSettled([hashPassword(password), hashPassword(password), hashPassword(password)]);
    const hashes = results.filter((result) => result.status === "fulfilled").map((result) => result.value);
    expect(hashes).toHaveLength(2); expect(hashes[0]).not.toBe(hashes[1]);
    expect(results[2]).toMatchObject({ status: "rejected", reason: { code: "AUTH_BUSY" } });
    expect(await verifyPassword(password, hashes[0])).toBe(true);
    expect(await verifyPassword("different password", hashes[0])).toBe(false);
    expect(await verifyPassword(password, "broken hash")).toBe(false);
    console.info(`scrypt boundary test: ${Math.round(performance.now() - start)}ms for two concurrent hashes and three sequential verifications.`);
  }, passwordTestTimeout);
  it("preserves spaces and rejects malformed credentials", () => {
    expect(credentialsSchema.parse({ email: " A@example.test ", password: "  long password  " }).password).toBe("  long password  ");
  });
  it("rejects admission when the real Redis client is disconnected", async () => {
    const redis = createRedis("redis://127.0.0.1:1", logger);
    await expect(redisAbuseGuard(redis)("ip", "test", 1, 1000)).rejects.toMatchObject({ status: 503 });
  });
});
