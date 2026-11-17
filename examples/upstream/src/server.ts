import { config } from "dotenv";
import { z } from "zod";
import { createSampleApp } from "./app.js";

if (process.env.NODE_ENV !== "production") config({ path: new URL("../../../.env", import.meta.url), quiet: true });
const result = z.coerce.number().int().min(1).max(65535).safeParse(process.env.SAMPLE_PORT ?? 4100);
if (!result.success) throw new Error("Invalid SAMPLE_PORT.");
const server = createSampleApp().listen(result.data, "127.0.0.1", () => {
  console.info(`Controlled sample upstream: http://127.0.0.1:${result.data}`);
});
server.requestTimeout = 15000;
server.headersTimeout = 10000;
server.on("error", () => { console.error("Sample upstream failed to listen; check SAMPLE_PORT."); process.exitCode = 1; });
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => { server.close(); server.closeAllConnections(); });
}
