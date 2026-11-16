import type { ApiKey, ApiRoute, RouteInput } from "@gateflow/contracts";
import type { createDatabase } from "../../db/client.js";

export type KeyInsert = { name: string; keyHash: string; displayPrefix: string; createdAt: Date; expiresAt: Date };
export interface ManagementStore {
  listRoutes(ownerId: string, after?: string): Promise<ApiRoute[]>;
  findRoute(ownerId: string, id: string): Promise<ApiRoute | null>;
  createRoute(ownerId: string, input: RouteInput): Promise<ApiRoute>;
  updateRoute(ownerId: string, id: string, input: RouteInput): Promise<ApiRoute | null>;
  archiveRoute(ownerId: string, id: string, now: Date): Promise<boolean>;
  listKeys(ownerId: string, after?: string, routeId?: string): Promise<ApiKey[]>;
  createKey(ownerId: string, routeId: string, input: KeyInsert): Promise<ApiKey | null>;
  revokeKey(ownerId: string, id: string, now: Date): Promise<ApiKey | null>;
}

const routeSelect = { id: true, name: true, path: true, upstreamServiceId: true, methods: true, rateLimitPerMinute: true, timeoutMs: true, enabled: true, createdAt: true, updatedAt: true } as const;
const keySelect = { id: true, routeId: true, name: true, displayPrefix: true, createdAt: true, expiresAt: true, revokedAt: true, route: { select: { name: true, archivedAt: true } } } as const;
type RouteRow = Omit<ApiRoute, "createdAt" | "updatedAt" | "methods"> & { methods: string[]; createdAt: Date; updatedAt: Date };
// Runtime projection validation also guards stored method values without an assertion.
import { routeSchema } from "@gateflow/contracts";
const routeDto = (row: RouteRow): ApiRoute => routeSchema.parse({ ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
type KeyRow = Omit<ApiKey, "createdAt" | "expiresAt" | "revokedAt" | "routeName" | "routeArchived"> & { createdAt: Date; expiresAt: Date; revokedAt: Date | null; route: { name: string; archivedAt: Date | null } };
const keyDto = (row: KeyRow): ApiKey => ({ id: row.id, routeId: row.routeId, name: row.name, displayPrefix: row.displayPrefix, createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString(), revokedAt: row.revokedAt?.toISOString() ?? null, routeName: row.route.name, routeArchived: row.route.archivedAt !== null });

export function prismaManagementStore(db: ReturnType<typeof createDatabase>): ManagementStore {
  return {
    async listRoutes(ownerId, after) {
      return (await db.apiRoute.findMany({ where: { ownerId, archivedAt: null, ...(after ? { id: { gt: after } } : {}) }, select: routeSelect, orderBy: { id: "asc" }, take: 51 })).map(routeDto);
    },
    async findRoute(ownerId, id) {
      const row = await db.apiRoute.findFirst({ where: { id, ownerId, archivedAt: null }, select: routeSelect });
      return row ? routeDto(row) : null;
    },
    async createRoute(ownerId, input) { return routeDto(await db.apiRoute.create({ data: { ...input, ownerId }, select: routeSelect })); },
    async updateRoute(ownerId, id, input) {
      try { return routeDto(await db.apiRoute.update({ where: { id, ownerId, archivedAt: null }, data: input, select: routeSelect })); }
      catch (error) { if (isPrismaCode(error, "P2025")) return null; throw error; }
    },
    archiveRoute(ownerId, id, now) {
      return db.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM api_routes WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid AND archived_at IS NULL FOR UPDATE`;
        if (!rows.length) return false;
        await tx.apiRoute.updateMany({ where: { id, ownerId, archivedAt: null }, data: { archivedAt: now, enabled: false } });
        await tx.apiKey.updateMany({ where: { routeId: id, ownerId, revokedAt: null }, data: { revokedAt: now } });
        return true;
      }, { maxWait: 2000, timeout: 4000 });
    },
    async listKeys(ownerId, after, routeId) {
      return (await db.apiKey.findMany({ where: { ownerId, ...(routeId ? { routeId } : {}), ...(after ? { id: { gt: after } } : {}) }, select: keySelect, orderBy: { id: "asc" }, take: 51 })).map(keyDto);
    },
    createKey(ownerId, routeId, input) {
      return db.$transaction(async (tx) => {
        // Serialize issuance with archive, so an archived route cannot gain a live key.
        const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM api_routes WHERE id = ${routeId}::uuid AND owner_id = ${ownerId}::uuid AND archived_at IS NULL FOR UPDATE`;
        if (!rows.length) return null;
        return keyDto(await tx.apiKey.create({ data: { ...input, ownerId, routeId }, select: keySelect }));
      }, { maxWait: 2000, timeout: 4000 });
    },
    revokeKey(ownerId, id, now) {
      return db.$transaction(async (tx) => {
        const row = await tx.apiKey.findFirst({ where: { id, ownerId }, select: keySelect });
        if (!row) return null;
        await tx.apiKey.updateMany({ where: { id, ownerId, revokedAt: null }, data: { revokedAt: now } });
        const updated = await tx.apiKey.findFirst({ where: { id, ownerId }, select: keySelect });
        return updated ? keyDto(updated) : null;
      }, { maxWait: 2000, timeout: 4000 });
    },
  };
}

export function isPrismaCode(error: unknown, code: string) {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}
