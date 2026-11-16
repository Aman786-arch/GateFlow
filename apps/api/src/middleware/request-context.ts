import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { RequestHandler } from "express";
import type { Logger } from "pino";

const knownPaths = new Set(["/healthz/live", "/healthz/ready", "/api/v1/status"]);
const knownMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

export function requestContext(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const requestId = randomUUID();
    const started = performance.now();
    res.locals.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    let recorded = false;
    const record = () => {
      if (recorded) return;
      recorded = true;
      logger.info({
        event: "http_request",
        requestId,
        method: knownMethods.has(req.method) ? req.method : "OTHER",
        endpoint: knownPaths.has(req.path) ? req.path : "unmatched",
        status: res.headersSent ? res.statusCode : null,
        completed: res.writableFinished,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
      });
    };
    res.once("finish", record);
    res.once("close", record);
    next();
  };
}
