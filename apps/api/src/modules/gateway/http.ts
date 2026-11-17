import { request, type ClientRequest, type IncomingMessage } from "node:http";
import { createHash } from "node:crypto";
import { Transform } from "node:stream";
import type { RequestHandler } from "express";
import { z } from "zod";
import { routePathSchema } from "@gateflow/contracts";
import { AppError } from "../../lib/errors.js";
import type { GatewayStore } from "./store.js";
import type { GatewayLimiter } from "./limiter.js";
import type { GatewayEvent, Recorder } from "../analytics/recorder.js";

export type GatewayTarget = { id: string; baseUrl: string; allowedAddress: string; methods: readonly string[]; allowsPath(path: string): boolean };
export type GatewayOptions = { store: GatewayStore; catalog: readonly GatewayTarget[]; limiter: GatewayLimiter; recorder?: Recorder; routeBudget?: (routeId: string) => Promise<number> };
const mediaAllowed = (value: string) => /^(application\/(json|[a-z0-9!#$&^_.+-]+\+json)|text\/plain)(\s*;|$)/i.test(value);
const blockedNames = (value: string | undefined) => new Set((value ?? "").toLowerCase().split(",").map((part) => part.trim()));
function bound(bytes: number, status: number) {
  let count = 0;
  return new Transform({ transform(chunk: Buffer, _encoding, callback) {
    count += chunk.length;
    callback(count > bytes ? new AppError(status, "PAYLOAD_TOO_LARGE", "Payload exceeds the gateway limit.") : null, count > bytes ? undefined : chunk);
  } });
}

export function gateway(options: GatewayOptions): RequestHandler {
  return async (req, res, next) => {
    const started = Date.now();
    const monotonicStart = performance.now();
    let context: { ownerId: string; routeId: string } | undefined;
    let outcome: GatewayEvent["outcome"] = "completed";
    let recorded = false;
    const record = () => {
      if (recorded) return;
      recorded = true;
      if (!context) return;
      const completed = res.writableFinished;
      options.recorder?.record({ id: String(res.locals.requestId), ...context, startedAt: new Date(started), method: ["GET","HEAD","POST","PUT","PATCH","DELETE","OPTIONS"].includes(req.method) ? req.method : "OTHER", httpStatus: res.headersSent ? res.statusCode : null, durationMs: performance.now()-monotonicStart, responseCompleted: completed, outcome: !completed && outcome === "completed" ? "client_aborted" : outcome });
    };
    res.once("finish", record); res.once("close", record);
    let finished = false;
    let outgoing: ClientRequest | undefined;
    let incoming: IncomingMessage | undefined;
    let upload: Transform | undefined;
    let download: Transform | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = () => {
      clearTimeout(timer); req.unpipe(); upload?.unpipe(); incoming?.unpipe(); download?.unpipe();
      outgoing?.destroy(); incoming?.destroy(); upload?.destroy(); download?.destroy();
      req.removeListener("aborted", disconnected); req.removeListener("error", disconnected);
    };
    const fail = (error: AppError) => {
      if (finished) return;
      outcome = error.status === 429 ? "rate_limited" : error.status === 504 ? "timeout" : error.status === 503 ? "dependency_unavailable" : error.code === "PAYLOAD_TOO_LARGE" ? "payload_limit" : error.status >= 500 ? "upstream_error" : "rejected";
      finished = true; cleanup();
      if (res.headersSent) res.destroy();
      else { res.setHeader("Connection", "close"); next(error); }
    };
    const disconnected = () => { if (!finished) { finished = true; cleanup(); res.destroy(); } };
    const timeout = () => fail(new AppError(504, "GATEWAY_TIMEOUT", "The gateway request deadline was exceeded."));
    timer = setTimeout(timeout, 10000);
    req.once("aborted", disconnected); req.once("error", disconnected);
    res.once("close", disconnected);
    res.once("finish", () => { if (!finished) { finished = true; cleanup(); } });
    res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'");
    try {
      const raw = req.originalUrl;
      if (raw.length > 8192 || [...raw].some((character) => character.charCodeAt(0) <= 32) || /[\\#]/.test(raw)) throw new AppError(400, "INVALID_PATH", "Invalid gateway path.");
      const split = raw.indexOf("?");
      const pathname = split < 0 ? raw : raw.slice(0, split);
      const query = split < 0 ? "" : raw.slice(split);
      const match = /^\/gateway\/([a-fA-F0-9-]{36})(\/.*)?$/.exec(pathname);
      if (!match || !z.string().uuid().safeParse(match[1]).success) throw new AppError(400, "INVALID_PATH", "Invalid gateway route identifier.");
      const suffix = match[2] ?? "";
      if (suffix && !routePathSchema.safeParse(suffix).success) throw new AppError(400, "INVALID_PATH", "Invalid gateway path.");
      // Never transport likely credentials through the query string.
      for (const name of new URLSearchParams(query).keys()) if (/^(api[-_]?key|x-api-key|authorization|token|access_token)$/i.test(name)) throw new AppError(400, "CREDENTIAL_QUERY", "Send credentials only in X-API-Key.");
      let route;
      if (options.routeBudget) {
        const retry = await options.routeBudget(match[1]!.toLowerCase());
        if (finished) return;
        if (retry) { res.setHeader("Retry-After", retry); throw new AppError(429, "ROUTE_BUDGET", "Route traffic budget exhausted."); }
      }
      try { route = await options.store.route(match[1]!.toLowerCase()); }
      catch { throw new AppError(503, "ADMISSION_UNAVAILABLE", "Gateway authentication is temporarily unavailable."); }
      if (finished) return;
      if (route) context = { ownerId: route.ownerId, routeId: route.id };
      const credentials = req.headersDistinct["x-api-key"];
      if (credentials?.length !== 1 || !/^gf_live_[a-f0-9]{64}$/.test(credentials[0] ?? "")) throw new AppError(401, "INVALID_API_KEY", "A valid route API key is required.");
      const hash = createHash("sha256").update(credentials[0]!).digest("hex");
      let key;
      try { key = await options.store.key(hash); }
      catch { throw new AppError(503, "ADMISSION_UNAVAILABLE", "Gateway authentication is temporarily unavailable."); }
      if (finished) return;
      if (!route || !route.enabled || route.archivedAt) throw new AppError(404, "ROUTE_UNAVAILABLE", "This gateway route is unavailable.");
      if (!key || key.routeId !== route.id || key.ownerId !== route.ownerId || key.revokedAt || key.expiresAt.getTime() <= Date.now()) throw new AppError(401, "INVALID_API_KEY", "A valid route API key is required.");
      clearTimeout(timer);
      const remaining = Math.min(10000, route.timeoutMs) - (performance.now() - monotonicStart);
      if (remaining <= 0) { timeout(); return; }
      timer = setTimeout(timeout, remaining);
      const target = options.catalog.find((item) => item.id === route.upstreamServiceId);
      const path = suffix ? (route.path === "/" ? suffix : route.path + suffix) : route.path;
      if (!target || !routePathSchema.safeParse(path).success || !target.allowsPath(path)) throw new AppError(400, "DESTINATION_BLOCKED", "The configured destination or path is not permitted.");
      if (!route.methods.includes(req.method) || !target.methods.includes(req.method)) throw new AppError(405, "METHOD_NOT_ALLOWED", "This method is not enabled for the route.");
      // Current catalog contains only the exact local sample exception. Reject
      // every other address/hostname until an external HTTPS policy is implemented.
      const url = new URL(target.baseUrl);
      if (target.id !== "sample-catalog" || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || target.allowedAddress !== "127.0.0.1" || url.username || url.password || url.pathname !== "/" || url.search || url.hash || !url.port) throw new AppError(502, "DESTINATION_BLOCKED", "The configured destination is not permitted.");
      const hasBody = Boolean(req.headers["transfer-encoding"]) || Number(req.headers["content-length"] ?? 0) > 0;
      if (Number(req.headers["content-length"] ?? 0) > 1048576) throw new AppError(413, "PAYLOAD_TOO_LARGE", "Request exceeds 1 MiB.");
      if ((req.headers["content-encoding"] && req.headers["content-encoding"] !== "identity") || (hasBody && !mediaAllowed(req.get("content-type") ?? ""))) throw new AppError(415, "UNSUPPORTED_MEDIA", "Only uncompressed JSON and text requests are permitted.");
      const decision = await options.limiter(route.id, hash, route.rateLimitPerMinute);
      if (finished) return;
      res.setHeader("RateLimit-Limit", decision.limit);
      res.setHeader("RateLimit-Remaining", decision.remaining);
      res.setHeader("RateLimit-Reset", decision.reset);
      if (!decision.allowed) {
        res.setHeader("Retry-After", decision.reset);
        throw new AppError(429, "RATE_LIMITED", "Route API key quota exhausted. Wait until reset.");
      }
      const headers: Record<string, string> = { "accept-encoding": "identity" };
      const excluded = blockedNames(req.get("connection"));
      for (const name of ["accept", "content-type"]) { const value = req.get(name); if (value && !excluded.has(name)) headers[name] = value; }
      outgoing = request({ hostname: "127.0.0.1", port: Number(url.port), path: path + query, method: req.method, headers, agent: false, maxHeaderSize: 16384 });
      outgoing.on("socket", (socket) => socket.once("connect", () => { if (socket.remoteAddress !== target.allowedAddress || socket.remotePort !== Number(url.port)) fail(new AppError(502, "DESTINATION_BLOCKED", "Destination verification failed.")); }));
      outgoing.on("error", () => fail(new AppError(502, "UPSTREAM_FAILURE", "The upstream connection failed.")));
      outgoing.on("upgrade", (_response, socket) => { socket.destroy(); fail(new AppError(502, "UPSTREAM_POLICY", "Upstream protocol upgrades are unsupported.")); });
      outgoing.on("response", (upstream) => {
        incoming = upstream;
        const status = upstream.statusCode ?? 502;
        const excludedResponse = blockedNames(upstream.headers.connection);
        const type = upstream.headers["content-type"] ?? "";
        const bodyless = req.method === "HEAD" || status === 204;
        if ((status >= 300 && status < 400) || status < 200 || (upstream.headers["content-encoding"] && upstream.headers["content-encoding"] !== "identity") || (!bodyless && (!mediaAllowed(type) || excludedResponse.has("content-type")))) { fail(new AppError(502, "UPSTREAM_POLICY", "The upstream response is not permitted.")); return; }
        if (Number(upstream.headers["content-length"] ?? 0) > 2097152) { fail(new AppError(502, "PAYLOAD_TOO_LARGE", "Upstream response exceeds 2 MiB.")); return; }
        res.statusCode = status;
        for (const name of ["content-type", "content-language", "retry-after"]) {
          const value = upstream.headers[name]; if (value && !excludedResponse.has(name)) res.setHeader(name, value);
        }
        download = bound(2097152, 502);
        download.on("error", () => fail(new AppError(502, "PAYLOAD_TOO_LARGE", "Upstream response exceeds 2 MiB.")));
        upstream.on("error", () => fail(new AppError(502, "UPSTREAM_FAILURE", "The upstream response was interrupted.")));
        upstream.pipe(download).pipe(res);
      });
      upload = bound(1048576, 413);
      upload.on("error", () => fail(new AppError(413, "PAYLOAD_TOO_LARGE", "Request exceeds 1 MiB.")));
      req.pipe(upload).pipe(outgoing);
    } catch (error) { fail(error instanceof AppError ? error : new AppError(502, "GATEWAY_FAILURE", "The gateway could not complete this request.")); }
  };
}
