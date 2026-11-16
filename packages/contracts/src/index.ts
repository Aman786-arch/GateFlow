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
