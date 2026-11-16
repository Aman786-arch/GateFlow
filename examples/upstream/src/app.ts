import express, { type ErrorRequestHandler } from "express";
import { z } from "zod";

// Controlled fixture only. No arbitrary destination URLs, header/body echo, or credentials.
export function createSampleApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    next();
  });
  app.get("/health", (_req, res) => res.json({ status: "healthy", service: "gateflow-sample" }));
  app.get("/products", (_req, res) => res.json({
    sample: true,
    data: [
      { id: "demo-1", name: "Mechanical keyboard", price: 89 },
      { id: "demo-2", name: "USB-C hub", price: 39 },
    ],
  }));
  app.get("/status/:code", (req, res) => {
    const result = z.enum(["200", "400", "404", "429", "500", "503"]).safeParse(req.params.code);
    if (!result.success) { res.status(400).json({ error: "Unsupported sample status." }); return; }
    res.status(Number(result.data)).json({ sample: true, status: Number(result.data) });
  });
  app.get("/delay/:ms", (req, res) => {
    const delay = z.coerce.number().int().min(0).max(10000).safeParse(req.params.ms);
    if (!delay.success) { res.status(400).json({ error: "Delay must be 0–10000 ms." }); return; }
    const timer = setTimeout(() => res.json({ sample: true, delayedMs: delay.data }), delay.data);
    res.once("close", () => clearTimeout(timer));
  });
  app.use((_req, res) => res.status(404).json({ error: "Sample endpoint not found." }));
  const handleError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (res.headersSent) { res.destroy(); return; }
    res.status(error instanceof URIError ? 400 : 500).json({ error: "The sample request could not be processed." });
  };
  app.use(handleError);
  return app;
}
