import type { ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { request } from "node:http";
import { loadEnv } from "../config/env.js";
import { createIngress } from "./ingress.js";
import { spawnSupervised, stopChildren } from "./supervisor.js";
import { registrationEnvironment, validateDeployment } from "./config.js";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const env = loadEnv();
validateDeployment(env);
const children: ChildProcess[] = [];
let stopping = false;
let ready = false;
const ingress = createIngress({ origin: env.APP_ORIGIN, apiPort: env.API_PORT, webPort: 3000, ready: () => ready });
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function stop(code: number) {
  if (stopping) return;
  stopping = true; ready = false;
  console.info(JSON.stringify({ event: "deployment_stopping", code }));
  const closed = new Promise<void>((resolve) => ingress.close(() => resolve()));
  ingress.closeIdleConnections();
  // Drain ingress before stopping the private listeners it uses.
  await Promise.race([closed, delay(11000)]);
  ingress.closeAllConnections();
  await stopChildren(children);
  process.exit(code);
}
function start(name: string, args: string[], heap: number, childEnv: NodeJS.ProcessEnv) {
  const child = spawnSupervised([`--max-old-space-size=${heap}`, ...args], { cwd: root, env: childEnv, stdout: name === "api" ? "inherit" : "ignore" }, () => {
    if (!stopping) { console.error(JSON.stringify({ event: "child_failed", name })); void stop(1); }
  });
  children.push(child);
}
function probe(port: number, path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (value: boolean) => { clearTimeout(timer); resolve(value); };
    const req = request({ hostname: "127.0.0.1", port, path, agent: false }, (res) => { res.resume(); finish(res.statusCode === 200); req.destroy(); });
    const timer = setTimeout(() => { req.destroy(); finish(false); }, 2000);
    req.on("error", () => finish(false)); req.end();
  });
}
async function main() {
  // Explicit environment allowlists keep DB/Redis credentials out of Next/sample.
  const base = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1" };
  const registration = registrationEnvironment(env);
  start("sample", ["examples/upstream/dist/server.js"], 32, { ...base, SAMPLE_PORT: String(env.SAMPLE_PORT) });
  start("api", ["apps/api/dist/server.js"], 96, { ...base, ...registration, PORT: String(env.PORT), API_HOST: env.API_HOST, API_PORT: String(env.API_PORT), SAMPLE_PORT: String(env.SAMPLE_PORT), APP_ORIGIN: env.APP_ORIGIN, DATABASE_URL: env.DATABASE_URL, REDIS_URL: env.REDIS_URL, LOG_LEVEL: env.LOG_LEVEL });
  start("web", ["node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "127.0.0.1", "--port", "3000"], 128, { ...base, ...registration, APP_ORIGIN: env.APP_ORIGIN, API_PORT: String(env.API_PORT) });
  const until = performance.now() + 90000;
  while (!stopping && performance.now() < until) {
    const checks = await Promise.all([probe(env.API_PORT, "/healthz/ready"), probe(env.SAMPLE_PORT, "/health"), probe(3000, "/login")]);
    if (checks.every(Boolean)) {
      ready = true;
      ingress.listen(env.PORT, "0.0.0.0", () => console.info(JSON.stringify({ event: "ingress_started" })));
      return;
    }
    await delay(500);
  }
  if (!stopping) { console.error(JSON.stringify({ event: "startup_deadline" })); await stop(1); }
}
ingress.on("error", () => { console.error(JSON.stringify({ event: "ingress_failed" })); void stop(1); });
for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => { void stop(0); });
void main().catch(() => { console.error(JSON.stringify({ event: "startup_failed" })); void stop(1); });
