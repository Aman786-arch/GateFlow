import { Writable } from "node:stream";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { foundationStatusSchema } from "@gateflow/contracts";
import { createApp } from "../src/app.js";
import { parseEnv } from "../src/config/env.js";
import { errorHandler } from "../src/lib/errors.js";
import { createLogger } from "../src/lib/logger.js";
import { requestContext } from "../src/middleware/request-context.js";
import { createSampleApp } from "../../../examples/upstream/src/app.js";
import { createReadinessCheck } from "../src/lib/readiness.js";

// Probe injection tests HTTP behavior only. Real PostgreSQL/Redis checks are test:services.
const up = async () => {};
const down = async () => { throw new Error("private connection string"); };
const logger = createLogger("silent");
const app = () => createApp({ logger, probes: { postgres: up, redis: up } });

describe("foundation HTTP contracts", () => {
  it("liveness stays available when both dependencies fail", async () => {
    const response = await request(createApp({ logger, probes: { postgres: down, redis: down } })).get("/healthz/live");
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "alive" });
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("reports dependency readiness with a valid shared status contract", async () => {
    const response = await request(app()).get("/api/v1/status");
    expect(response.status).toBe(200);
    expect(foundationStatusSchema.parse(response.body).data.readiness.status).toBe("ready");
  });

  it("returns 503 without exposing underlying connection errors", async () => {
    const response = await request(createApp({ logger, probes: { postgres: down, redis: up } })).get("/healthz/ready");
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "not_ready", dependencies: { postgres: "down", redis: "up" } });
    expect(response.text).not.toContain("private");
  });

  it("bounds a hanging dependency probe", async () => {
    const hanging = () => new Promise<void>(() => {});
    const response = await request(createApp({ logger, probes: { postgres: hanging, redis: up }, probeTimeoutMs: 15 })).get("/healthz/ready");
    expect(response.status).toBe(503);
    expect(response.body.dependencies.postgres).toBe("down");
  });

  it("shares unresolved probes after timeout and recovers only when the driver settles", async () => {
    let calls = 0;
    let resolve: () => void = () => {};
    const work = new Promise<void>((done) => { resolve = done; });
    const check = createReadinessCheck({ postgres: () => { calls++; return work; }, redis: up }, 10);
    const results = await Promise.all(Array.from({ length: 20 }, () => check()));
    expect(results.every((value) => value.dependencies.postgres === "down")).toBe(true);
    expect((await check()).status).toBe("not_ready");
    expect(calls).toBe(1);
    resolve();
    await new Promise((done) => setImmediate(done));
    expect((await check()).status).toBe("ready");
    expect(calls).toBe(2);
  });

  it("generates request IDs instead of trusting supplied values", async () => {
    const response = await request(app()).get("/missing").set("X-Request-Id", "caller-secret");
    expect(response.status).toBe(404);
    expect(response.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.error.requestId).toBe(response.headers["x-request-id"]);
    expect(response.text).not.toContain("caller-secret");
  });

  it("rejects malformed JSON and oversized management bodies safely", async () => {
    const malformed = await request(app()).post("/api/v1/unknown").set("Content-Type", "application/json").send('{"password":"SENTINEL",');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe("INVALID_JSON");
    expect(malformed.text).not.toContain("SENTINEL");
    const large = await request(app()).post("/api/v1/unknown").send({ value: "x".repeat(70000) });
    expect(large.status).toBe(413);
  });

  it("does not parse future gateway streams or expose a proxy", async () => {
    const response = await request(app()).post("/gateway/anything").set("Content-Type", "application/json").send("invalid-json");
    expect(response.status).toBe(404);
  });

  it("keeps raw paths, query values, headers and bodies out of logs", async () => {
    let output = "";
    const sink = new Writable({ write(chunk, _encoding, callback) { output += String(chunk); callback(); } });
    const capturing = createLogger("info", sink);
    await request(createApp({ logger: capturing, probes: { postgres: up, redis: up } }))
      .post("/api/v1/path-SENTINEL?token=SENTINEL")
      .set("Authorization", "Bearer SENTINEL").set("Cookie", "session=SENTINEL").set("X-API-Key", "SENTINEL")
      .send({ password: "SENTINEL" });
    expect(output).toContain("http_request");
    expect(output).not.toContain("SENTINEL");
    expect(output).toContain('"endpoint":"unmatched"');
  });

  it("handles async exceptions and Zod failures without leaking internals", async () => {
    const testApp = express();
    testApp.use(requestContext(logger));
    testApp.get("/throw", async () => { throw new Error("postgresql://SECRET/internal"); });
    testApp.get("/validate", () => { z.number().parse("SECRET"); });
    testApp.use(errorHandler(logger));
    const internal = await request(testApp).get("/throw");
    expect(internal.status).toBe(500);
    expect(internal.text).not.toContain("SECRET");
    const invalid = await request(testApp).get("/validate");
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe("INVALID_INPUT");
  });
});

describe("configuration", () => {
  it("rejects wrong URL protocols without printing credential-bearing input", () => {
    expect(() => parseEnv({ DATABASE_URL: "https://SECRET", REDIS_URL: "file:///SECRET" })).toThrow("Invalid environment variables: DATABASE_URL, REDIS_URL");
  });
  it("validates ports and defaults the server to loopback", () => {
    const values = { DATABASE_URL: "postgresql://localhost/gateflow", REDIS_URL: "redis://localhost:6379" };
    expect(parseEnv(values).API_HOST).toBe("127.0.0.1");
    expect(() => parseEnv({ ...values, API_PORT: "70000" })).toThrow("API_PORT");
    expect(() => parseEnv({ ...values, API_HOST: "0.0.0.0" })).toThrow("API_HOST");
    expect(() => parseEnv({ ...values, NODE_ENV: "production" })).toThrow("APP_ORIGIN");
    expect(parseEnv({ ...values, NODE_ENV: "production", APP_ORIGIN: "https://example.test" }).REGISTRATION_ENABLED).toBeUndefined();
  });
});

describe("controlled upstream", () => {
  it("labels sample payloads and restricts status and delay controls", async () => {
    expect((await request(createSampleApp()).get("/products")).body.sample).toBe(true);
    expect((await request(createSampleApp()).get("/status/500")).status).toBe(500);
    expect((await request(createSampleApp()).get("/status/302")).status).toBe(400);
    expect((await request(createSampleApp()).get("/delay/10001")).status).toBe(400);
    expect((await request(createSampleApp()).get("/delay/1")).body.delayedMs).toBe(1);
  });
  it("does not expose malformed sample path input in default Express errors", async () => {
    const response = await request(createSampleApp()).get("/status/%E0%A4%A-SENTINEL");
    expect(response.status).toBe(400);
    expect(response.text).not.toContain("SENTINEL");
    expect(response.text).not.toContain("URIError");
  });
});
