import type { RequestHandler } from "express";
import type { AbuseGuard } from "../modules/auth/guard.js";
import { AppError } from "../lib/errors.js";

export function deploymentLimits(guard: AbuseGuard): RequestHandler {
  let active = 0;
  return async (req, res, next) => {
    if (active >= 8) throw new AppError(503, "BUSY", "The service is busy. Try again shortly.");
    active++;
    let released = false;
    const release = () => { if (!released) { released = true; active--; } };
    res.once("finish", release); res.once("close", release);
    if (/^\/gateway(?:[/?]|$)/i.test(req.originalUrl)) {
      // Fixed identifiers bound Redis key cardinality, even for random routes.
      for (const [scope, count, window] of [["gateway-minute", 120, 60000], ["gateway-day", 2000, 86400000]] as const) {
        const retry = await guard(scope, "all", count, window);
        if (res.destroyed) return;
        if (retry) { res.setHeader("Retry-After", retry); throw new AppError(429, "INGRESS_LIMIT", "Gateway traffic budget exhausted."); }
      }
    }
    if (!res.destroyed) next();
  };
}
