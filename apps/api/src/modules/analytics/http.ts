import { Router } from "express";
import { z } from "zod";
import { analyticsRangeSchema, analyticsResponseSchema, type AnalyticsRange } from "@gateflow/contracts";
import { AppError } from "../../lib/errors.js";
import type { Recorder } from "./recorder.js";
import type { AnalyticsStore, Snapshot } from "./store.js";
export const windows: Record<AnalyticsRange, { hours: number; bucketSeconds: number }> = { "1h": { hours: 1, bucketSeconds: 60 }, "24h": { hours: 24, bucketSeconds: 900 }, "7d": { hours: 168, bucketSeconds: 3600 } };
export function trafficBuckets(snapshot: Snapshot, from: Date, to: Date, bucketSeconds: number) {
  const counts = new Map(snapshot.buckets.map((row) => [row.bucket, row.requests]));
  return Array.from({ length: Math.ceil((to.getTime()-from.getTime())/(bucketSeconds*1000)) }, (_, index) => ({ startedAt: new Date(from.getTime()+index*bucketSeconds*1000).toISOString(), requests: counts.get(index) ?? 0 }));
}
export type AnalyticsOptions = { store: AnalyticsStore; recorder: Recorder };
export function analyticsHttp(options: AnalyticsOptions) {
  const router = Router();
  router.get("/analytics", async (req, res) => {
    const query = z.object({ range: analyticsRangeSchema.default("24h"), routeId: z.string().uuid().optional() }).strict().parse(req.query);
    const ownerId = z.string().uuid().parse(res.locals.ownerId);
    try {
      if (query.routeId && !await options.store.ownsRoute(ownerId, query.routeId)) throw new AppError(404, "NOT_FOUND", "This resource does not exist.");
      const policy = windows[query.range]; const to = new Date(); const from = new Date(to.getTime()-policy.hours*3600000);
      const snapshot = await options.store.snapshot(ownerId, from, to, policy.bucketSeconds, query.routeId);
      res.json(analyticsResponseSchema.parse({ data: { range: query.range, from: from.toISOString(), to: to.toISOString(), refreshedAt: new Date().toISOString(), metrics: snapshot.metrics, routes: snapshot.routes, distribution: snapshot.distribution, recent: snapshot.recent, traffic: trafficBuckets(snapshot, from, to, policy.bucketSeconds), recording: options.recorder.health(ownerId) } }));
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(503, "ANALYTICS_UNAVAILABLE", "Recorded traffic could not be loaded. Check database connectivity and migrations.");
    }
  });
  return router;
}
