import { config } from "dotenv";
import { z } from "zod";

const serviceUrl = (protocols: string[]) => z.string().url().refine((value) => {
  return protocols.includes(new URL(value).protocol);
});

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_HOST: z.literal("127.0.0.1").default("127.0.0.1"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  SAMPLE_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  APP_ORIGIN: serviceUrl(["http:", "https:"]).refine((value) => {
    const url = new URL(value);
    return url.origin === value && !url.username && !url.password;
  }).default("http://localhost:3000"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "silent"]).default("info"),
  DATABASE_URL: serviceUrl(["postgresql:", "postgres:"]),
  REDIS_URL: serviceUrl(["redis:", "rediss:"]),
  REGISTRATION_ENABLED: z.enum(["true", "false"]).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(10000),
}).superRefine((env, context) => {
  if (env.NODE_ENV === "production" && !env.APP_ORIGIN.startsWith("https://")) {
    context.addIssue({ code: "custom", path: ["APP_ORIGIN"], message: "Production requires HTTPS." });
  }
  if (env.NODE_ENV === "production" && new Set([env.PORT, env.API_PORT, env.SAMPLE_PORT, 3000]).size !== 4) {
    context.addIssue({ code: "custom", path: ["PORT"], message: "Listener ports must differ." });
  }
});

export type Env = z.infer<typeof envSchema>;

export function isRegistrationEnabled(env: Pick<Env, "NODE_ENV" | "REGISTRATION_ENABLED">): boolean {
  return env.REGISTRATION_ENABLED === "true" || (env.REGISTRATION_ENABLED === undefined && env.NODE_ENV === "development");
}

export function parseEnv(input: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path[0]))];
    // Never include the original Zod error/input: connection URLs contain secrets.
    throw new Error(`Invalid environment variables: ${names.join(", ")}. See .env.example.`);
  }
  return result.data;
}

export function loadEnv(): Env {
  if (process.env.NODE_ENV !== "production") config({ path: new URL("../../../../.env", import.meta.url), quiet: true });
  return parseEnv(process.env);
}
