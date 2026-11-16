import type { createDatabase } from "../../db/client.js";
export type GatewayRoute = { id: string; ownerId: string; path: string; upstreamServiceId: string; methods: string[]; timeoutMs: number; rateLimitPerMinute: number; enabled: boolean; archivedAt: Date | null };
export type GatewayKey = { routeId: string; ownerId: string; expiresAt: Date; revokedAt: Date | null };
export interface GatewayStore {
  route(id: string): Promise<GatewayRoute | null>;
  key(hash: string): Promise<GatewayKey | null>;
}
export function prismaGatewayStore(db: ReturnType<typeof createDatabase>): GatewayStore {
  return {
    route: (id) => db.apiRoute.findUnique({ where: { id }, select: { id: true, ownerId: true, path: true, upstreamServiceId: true, methods: true, timeoutMs: true, rateLimitPerMinute: true, enabled: true, archivedAt: true } }),
    key: (keyHash) => db.apiKey.findUnique({ where: { keyHash }, select: { routeId: true, ownerId: true, expiresAt: true, revokedAt: true } }),
  };
}
