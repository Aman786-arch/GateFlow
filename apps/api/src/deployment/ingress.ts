import { createServer, request, type IncomingHttpHeaders } from "node:http";

const hop = new Set(["connection", "keep-alive", "proxy-authenticate", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade", "expect"]);
export function ingressHeaders(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  const excluded = new Set([...hop, ...(headers.connection ?? "").toLowerCase().split(",").map((part) => part.trim())]);
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !excluded.has(name) && name !== "forwarded" && name !== "x-real-ip" && !name.startsWith("x-forwarded-") && !name.startsWith("x-gateflow-internal-")));
}

// Provider headers are deliberately not used as identity. Every visitor shares
// the API's conservative socket-IP allowance; public headers cannot reset it.
export function createIngress(options: { origin: string; apiPort: number; webPort: number; maxActive?: number; ready?: () => boolean }) {
  let active = 0;
  let gateways = 0;
  const server = createServer({ maxHeaderSize: 16384 }, (req, res) => {
    const reject = (status: number) => { res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", Connection: "close" }); res.end(JSON.stringify({ error: { code: status === 503 ? "UNAVAILABLE" : "INVALID_REQUEST" } })); };
    const raw = req.url ?? "";
    // Do not normalize URLs: Express must see original encoded paths and query.
    if (!raw.startsWith("/") || raw.startsWith("//") || raw.length > 8192 || /[\\#]/.test(raw) || [...raw].some((character) => character.charCodeAt(0) <= 32) || /%(?:2f|5c|2e|00)/i.test(raw.split("?")[0] ?? "") || /(?:^|\/)\.{1,2}(?:\/|\?|$)/.test(raw) || ["CONNECT", "TRACE"].includes(req.method ?? "") || req.headers.upgrade) { reject(400); return; }
    if (options.ready && !options.ready()) { reject(503); return; }
    if (raw === "/healthz/live" && ["GET", "HEAD"].includes(req.method ?? "")) { res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end('{"status":"alive"}'); return; }
    if (/^\/healthz(?:[/?]|$)/i.test(raw)) { reject(404); return; }
    if (/^\/register\/?(?:\?|$)/i.test(raw)) { reject(403); return; }
    const isGateway = /^\/gateway(?:[/?]|$)/i.test(raw);
    const isApi = /^\/api(?:[/?]|$)/i.test(raw);
    if (active >= (options.maxActive ?? 16) || (isGateway && gateways >= 4)) { reject(503); return; }
    active++; if (isGateway) gateways++;
    let released = false;
    const release = () => { if (released) return; released = true; active--; if (isGateway) gateways--; };
    const headers = ingressHeaders(req.headers);
    // Host is operator controlled; Origin, auth, custom request headers and raw
    // stream survive unchanged. Neither cookies nor Set-Cookie are logged.
    headers.host = new URL(options.origin).host;
    const outgoing = request({ hostname: "127.0.0.1", port: isGateway || isApi ? options.apiPort : options.webPort, method: req.method, path: raw, headers, agent: false, maxHeaderSize: 16384 });
    const deadline = setTimeout(() => { outgoing.destroy(); if (res.headersSent) res.destroy(); else reject(504); }, 15000);
    const cancel = () => { clearTimeout(deadline); release(); outgoing.destroy(); };
    req.on("error", cancel); req.on("aborted", cancel);
    res.once("close", cancel); res.once("finish", cancel);
    outgoing.on("error", () => { if (res.destroyed || res.writableEnded) return; if (res.headersSent) res.destroy(); else reject(502); });
    outgoing.on("response", (upstream) => {
      res.writeHead(upstream.statusCode ?? 502, { ...ingressHeaders(upstream.headers), "cache-control": "no-store" });
      upstream.on("error", () => res.destroy());
      res.once("close", () => upstream.destroy());
      upstream.pipe(res);
    });
    req.pipe(outgoing);
  });
  server.maxConnections = 64;
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.timeout = 15000;
  server.keepAliveTimeout = 2000;
  server.on("upgrade", (_req, socket) => socket.destroy());
  server.on("connect", (_req, socket) => socket.destroy());
  server.on("checkContinue", (_req, res) => { res.writeHead(417, { Connection: "close" }); res.end(); });
  server.on("clientError", (_error, socket) => { socket.destroy(); });
  return server;
}
