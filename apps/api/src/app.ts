import express from "express";
import type { FoundationStatus } from "@gateflow/contracts";
import type { Logger } from "pino";
import { AppError, errorHandler } from "./lib/errors.js";
import { checkReadiness, type DependencyProbes } from "./lib/readiness.js";
import { requestContext } from "./middleware/request-context.js";

export function createApp(options: { logger: Logger; probes: DependencyProbes; probeTimeoutMs?: number }) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", false);
  app.use(requestContext(options.logger));

  // Liveness intentionally does not require a database or Redis connection.
  app.get("/healthz/live", (_req, res) => res.json({ status: "alive" }));
  app.get("/healthz/ready", async (_req, res) => {
    const readiness = await checkReadiness(options.probes, options.probeTimeoutMs);
    res.status(readiness.status === "ready" ? 200 : 503).json(readiness);
  });

  // Restrict parsing to management paths. Future gateway streams stay untouched.
  app.use("/api/v1", express.json({ limit: "64kb", inflate: false }));
  app.get("/api/v1/status", async (_req, res) => {
    const readiness = await checkReadiness(options.probes, options.probeTimeoutMs);
    const body: FoundationStatus = {
      data: { name: "GateFlow", stage: "foundation", version: "0.1.0", checkedAt: new Date().toISOString(), readiness },
    };
    res.status(readiness.status === "ready" ? 200 : 503).json(body);
  });
  app.use((_req, _res, next) => next(new AppError(404, "NOT_FOUND", "This endpoint does not exist.")));
  app.use(errorHandler(options.logger));
  return app;
}
