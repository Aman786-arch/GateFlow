import type { TrustedService } from "@gateflow/contracts";

// Operator-owned configuration. Client requests can select only these IDs.
// The sample's exception is exactly loopback + its configured port, never an
// arbitrary private-network allowance. Gateway connections use this exact target.
export function createTrustedServices(samplePort = 4100) {
  if (!Number.isInteger(samplePort) || samplePort < 1 || samplePort > 65535) throw new Error("Invalid sample service port.");
  return [{
    id: "sample-catalog", name: "Sample catalog", description: "Controlled local sample service; fictional product data.",
    methods: ["GET", "HEAD"], pathHelp: "/products, /health, /status/{200|400|404|429|500|503}, /delay/{0–10000}",
    baseUrl: `http://127.0.0.1:${samplePort}`, allowedAddress: "127.0.0.1",
    allowsPath: (path: string) => path === "/products" || path === "/health" || /^\/status\/(200|400|404|429|500|503)$/.test(path) || (/^\/delay\/(0|[1-9][0-9]{0,4})$/.test(path) && Number(path.split("/")[2]) <= 10000),
  }] as const;
}
export type TrustedCatalog = ReturnType<typeof createTrustedServices>;
export const safeServices = (catalog: TrustedCatalog): TrustedService[] => catalog.map(({ id, name, description, methods, pathHelp }) => ({ id, name, description, methods: [...methods], pathHelp }));
