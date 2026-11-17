import express from "express";
import type { FoundationStatus } from "@gateflow/contracts";
import type { Logger } from "pino";
import { AppError, errorHandler } from "./lib/errors.js";
import { createReadinessCheck, type DependencyProbes } from "./lib/readiness.js";
import { requestContext } from "./middleware/request-context.js";
import { createAuthHttp, managementProtection, type AuthOptions } from "./modules/auth/http.js";
import { createManagementHttp, type ManagementOptions } from "./modules/management/http.js";
import { gateway, type GatewayOptions } from "./modules/gateway/http.js";
import { analyticsHttp, type AnalyticsOptions } from "./modules/analytics/http.js";

export function createApp(options: { logger: Logger; probes: DependencyProbes; probeTimeoutMs?: number; publicStatus?: boolean; admission?: import("express").RequestHandler; auth?: AuthOptions; management?: ManagementOptions; gateway?: GatewayOptions; analytics?: AnalyticsOptions }) {
  if ((options.management || options.analytics) && !options.auth) throw new Error("Management requires authentication.");
  const app = express();
  const checkReadiness = createReadinessCheck(options.probes, options.probeTimeoutMs);
  app.disable("x-powered-by");
  app.set("trust proxy", false);
  app.use(requestContext(options.logger));
  if (options.admission) app.use(options.admission);
  if (options.gateway) app.use("/gateway", gateway(options.gateway));

  // Liveness intentionally does not require a database or Redis connection.
  app.get("/healthz/live", (_req, res) => res.json({ status: "alive" }));
  app.get("/healthz/ready", async (_req, res) => {
    const readiness = await checkReadiness();
    res.status(readiness.status === "ready" ? 200 : 503).json(readiness);
  });

  // Restrict parsing to management paths. Future gateway streams stay untouched.
  if (options.auth) app.use("/api/v1", managementProtection(options.auth.origin));
  app.use("/api/v1", express.json({ limit: "64kb", inflate: false }));
  if (options.auth) {
    const auth = createAuthHttp(options.auth);
    app.use("/api/v1/auth", auth.router);
    // Future resource routers mount below this boundary and must scope DB queries
    // to res.locals.ownerId as well as the requested resource identifier.
    app.use("/api/v1", (req, res, next) => {
      if (req.path === "/status" && options.publicStatus !== false) return next();
      return auth.requireAuth(req, res, next);
    });
  }
  if (options.management) app.use("/api/v1", createManagementHttp(options.management));
  if (options.analytics) app.use("/api/v1", analyticsHttp(options.analytics));
  app.get("/api/v1/status", async (_req, res) => {
    const readiness = await checkReadiness();
    const body: FoundationStatus = {
      data: { name: "GateFlow", stage: "foundation", version: "0.1.0", checkedAt: new Date().toISOString(), readiness },
    };
    res.status(readiness.status === "ready" ? 200 : 503).json(body);
  });
  app.use((_req, _res, next) => next(new AppError(404, "NOT_FOUND", "This endpoint does not exist.")));
  app.use(errorHandler(options.logger));
  return app;
}
