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
