import type { NextConfig } from "next";
import { config } from "dotenv";

if (process.env.NODE_ENV !== "production") config({ path: new URL("../../.env", import.meta.url), quiet: true });
const port = Number(process.env.API_PORT ?? 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid API_PORT.");
const backend = `http://127.0.0.1:${port}`;

const nextConfig: NextConfig = {
  poweredByHeader: false,
  logging: false, // Do not write request paths/query strings into development access logs.
  transpilePackages: ["@gateflow/contracts"],
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Content-Type-Options", value: "nosniff" },
    ] }];
  },
  async rewrites() {
    if (process.env.NODE_ENV === "production") return [];
    return [
      { source: "/api/:path*", destination: `${backend}/api/:path*` },
      { source: "/healthz/:path*", destination: `${backend}/healthz/:path*` },
    ];
  },
};
export default nextConfig;
