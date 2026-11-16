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
