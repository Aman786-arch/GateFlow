import { config } from "dotenv";
import { defineConfig } from "prisma/config";

config({ path: new URL("../../.env", import.meta.url), quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Code generation/validation work without a local DB; migrations still need the real URL.
    url: process.env.DATABASE_URL ?? "postgresql://gateflow:unused@127.0.0.1:5432/gateflow",
  },
});
