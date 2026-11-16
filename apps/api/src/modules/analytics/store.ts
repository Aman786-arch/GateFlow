import { Prisma } from "../../generated/prisma/client.js";
import { recentEventSchema, type AnalyticsMetrics } from "@gateflow/contracts";
import type { createDatabase } from "../../db/client.js";
import type { GatewayEvent } from "./recorder.js";
export type Snapshot = { metrics: AnalyticsMetrics; routes: (AnalyticsMetrics & { routeId: string; routeName: string })[]; distribution: { category: string; requests: number }[]; buckets: { bucket: number; requests: number }[]; recent: ReturnType<typeof recentEventSchema.parse>[] };
export interface AnalyticsStore {
  insert(event: GatewayEvent): Promise<unknown>;
  ownsRoute(ownerId: string, routeId: string): Promise<boolean>;
  snapshot(ownerId: string, from: Date, to: Date, bucketSeconds: number, routeId?: string): Promise<Snapshot>;
}
const metrics = Prisma.sql`count(*)::int AS total,
 count(*) FILTER (WHERE e.response_completed)::int AS completed,
 100.0 * count(*) FILTER (WHERE e.response_completed AND e.http_status BETWEEN 200 AND 299) / NULLIF(count(*) FILTER (WHERE e.response_completed),0)::float8 AS "successRate",
 avg(e.duration_ms) FILTER (WHERE e.response_completed) AS "averageLatencyMs",
 count(*) FILTER (WHERE e.response_completed AND e.http_status BETWEEN 400 AND 499)::int AS "errors4xx",
 count(*) FILTER (WHERE e.response_completed AND e.http_status BETWEEN 500 AND 599)::int AS "errors5xx",
 count(*) FILTER (WHERE e.response_completed AND e.http_status = 429)::int AS "rateLimited",
 count(*) FILTER (WHERE NOT e.response_completed)::int AS interrupted`;
export function prismaAnalyticsStore(db: ReturnType<typeof createDatabase>): AnalyticsStore {
  return {
    insert: (event) => db.requestEvent.create({ data: event, select: { id: true } }),
    async ownsRoute(ownerId, routeId) { return Boolean(await db.apiRoute.findFirst({ where: { id: routeId, ownerId }, select: { id: true } })); },
    snapshot(ownerId, from, to, bucketSeconds, routeId) {
      const where = Prisma.sql`e.owner_id = ${ownerId}::uuid AND e.started_at >= ${from} AND e.started_at < ${to} ${routeId ? Prisma.sql`AND e.route_id = ${routeId}::uuid` : Prisma.empty}`;
      return db.$transaction(async (tx) => {
        const summary = await tx.$queryRaw<AnalyticsMetrics[]>(Prisma.sql`SELECT ${metrics} FROM request_events e WHERE ${where}`);
        const routes = await tx.$queryRaw<Snapshot["routes"]>(Prisma.sql`SELECT e.route_id AS "routeId", r.name AS "routeName", ${metrics} FROM request_events e JOIN api_routes r ON r.id=e.route_id AND r.owner_id=e.owner_id WHERE ${where} GROUP BY e.route_id,r.name ORDER BY count(*) DESC,e.route_id LIMIT 100`);
        const distribution = await tx.$queryRaw<Snapshot["distribution"]>(Prisma.sql`SELECT CASE WHEN NOT e.response_completed THEN 'Interrupted' ELSE (e.http_status/100)::text || 'xx' END AS category, count(*)::int AS requests FROM request_events e WHERE ${where} GROUP BY 1 ORDER BY 1`);
        const buckets = await tx.$queryRaw<Snapshot["buckets"]>(Prisma.sql`SELECT floor(extract(epoch FROM (e.started_at - ${from}::timestamptz)) / ${bucketSeconds})::int AS bucket, count(*)::int AS requests FROM request_events e WHERE ${where} GROUP BY 1 ORDER BY 1`);
        const rows = await tx.requestEvent.findMany({ where: { ownerId, startedAt: { gte: from, lt: to }, ...(routeId ? { routeId } : {}) }, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take: 20,
          select: { id: true, routeId: true, startedAt: true, method: true, httpStatus: true, durationMs: true, responseCompleted: true, outcome: true, route: { select: { name: true } } } });
        return { metrics: summary[0]!, routes, distribution, buckets, recent: rows.map((row) => recentEventSchema.parse({ id: row.id, routeId: row.routeId, routeName: row.route.name, startedAt: row.startedAt.toISOString(), method: row.method, httpStatus: row.httpStatus, durationMs: row.durationMs, responseCompleted: row.responseCompleted, outcome: row.outcome })) };
      }, { isolationLevel: "RepeatableRead", maxWait: 2000, timeout: 8000 });
    },
  };
}
