import { z } from "zod";

export const readinessSchema = z.object({
  status: z.enum(["ready", "not_ready"]),
  dependencies: z.object({
    postgres: z.enum(["up", "down"]),
    redis: z.enum(["up", "down"]),
  }),
});
export type Readiness = z.infer<typeof readinessSchema>;

export const foundationStatusSchema = z.object({
  data: z.object({
    name: z.literal("GateFlow"),
    stage: z.literal("foundation"),
    version: z.string(),
    checkedAt: z.string().datetime(),
    readiness: readinessSchema,
  }),
});
export type FoundationStatus = z.infer<typeof foundationStatusSchema>;

export type ApiErrorBody = {
  error: { code: string; message: string; requestId: string };
};

export const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(12).max(128),
}).strict();
export const currentUserSchema = z.object({ data: z.object({ user: z.object({ id: z.string().uuid(), email: z.string().email() }) }) });
export type CurrentUser = z.infer<typeof currentUserSchema>["data"]["user"];

export const httpMethodSchema = z.enum(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]);
export const routePathSchema = z.string().min(1).max(200)
  .regex(/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*)?$/, "Use a path starting with / and plain path segments, without a query or trailing slash.");
export const routeInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  path: routePathSchema,
  upstreamServiceId: z.string().min(1).max(64),
  methods: z.array(httpMethodSchema).min(1).max(6).refine((items) => new Set(items).size === items.length, "Methods must be unique."),
  rateLimitPerMinute: z.number().int().min(1).max(120),
  timeoutMs: z.number().int().min(1000).max(10000),
  enabled: z.boolean(),
}).strict();
export type RouteInput = z.infer<typeof routeInputSchema>;
export const routeSchema = routeInputSchema.extend({
  id: z.string().uuid(), createdAt: z.string().datetime(), updatedAt: z.string().datetime(),
});
export type ApiRoute = z.infer<typeof routeSchema>;
export const keyInputSchema = z.object({ name: z.string().trim().min(1).max(80), expiresInDays: z.number().int().min(1).max(90).default(30) }).strict();
export type KeyInput = z.infer<typeof keyInputSchema>;
export const apiKeySchema = z.object({
  id: z.string().uuid(), routeId: z.string().uuid(), routeName: z.string(), name: z.string(), displayPrefix: z.string(),
  createdAt: z.string().datetime(), expiresAt: z.string().datetime(), revokedAt: z.string().datetime().nullable(),
  routeArchived: z.boolean(),
});
export type ApiKey = z.infer<typeof apiKeySchema>;
export const trustedServiceSchema = z.object({
  id: z.string(), name: z.string(), description: z.string(), methods: z.array(httpMethodSchema), pathHelp: z.string(),
});
export type TrustedService = z.infer<typeof trustedServiceSchema>;
export const servicesResponseSchema = z.object({ data: z.array(trustedServiceSchema) });
export const routeResponseSchema = z.object({ data: routeSchema });
export const routesResponseSchema = z.object({ data: z.array(routeSchema), meta: z.object({ nextCursor: z.string().uuid().nullable() }) });
export const keysResponseSchema = z.object({ data: z.array(apiKeySchema), meta: z.object({ nextCursor: z.string().uuid().nullable() }) });
export const createdKeyResponseSchema = z.object({ data: z.object({ key: apiKeySchema, plaintext: z.string() }) });
export const keyResponseSchema = z.object({ data: apiKeySchema });

export const analyticsRangeSchema = z.enum(["1h", "24h", "7d"]);
export type AnalyticsRange = z.infer<typeof analyticsRangeSchema>;
export const eventOutcomeSchema = z.enum(["completed", "rejected", "rate_limited", "timeout", "upstream_error", "client_aborted", "payload_limit", "dependency_unavailable"]);
const metricsSchema = z.object({ total: z.number().int().nonnegative(), completed: z.number().int().nonnegative(), successRate: z.number().nullable(), averageLatencyMs: z.number().nullable(), errors4xx: z.number().int(), errors5xx: z.number().int(), rateLimited: z.number().int(), interrupted: z.number().int() });
export const recentEventSchema = z.object({ id: z.string().uuid(), routeId: z.string().uuid(), routeName: z.string(), startedAt: z.string().datetime(), method: z.string(), httpStatus: z.number().nullable(), durationMs: z.number(), responseCompleted: z.boolean(), outcome: eventOutcomeSchema });
export const analyticsResponseSchema = z.object({ data: z.object({
  range: analyticsRangeSchema, from: z.string().datetime(), to: z.string().datetime(), refreshedAt: z.string().datetime(),
  metrics: metricsSchema,
  traffic: z.array(z.object({ startedAt: z.string().datetime(), requests: z.number().int() })),
  distribution: z.array(z.object({ category: z.string(), requests: z.number().int() })),
  routes: z.array(metricsSchema.extend({ routeId: z.string().uuid(), routeName: z.string() })),
  recent: z.array(recentEventSchema),
  recording: z.object({ since: z.string().datetime(), pending: z.number().int(), unconfirmed: z.number().int(), lastFailureAt: z.string().datetime().nullable() }),
}) });
export type AnalyticsData = z.infer<typeof analyticsResponseSchema>["data"];
export type AnalyticsMetrics = z.infer<typeof metricsSchema>;
