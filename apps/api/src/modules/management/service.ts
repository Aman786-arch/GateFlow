import { createHash, randomBytes } from "node:crypto";
import { routeInputSchema, type KeyInput, type RouteInput } from "@gateflow/contracts";
import { AppError } from "../../lib/errors.js";
import { safeServices, type TrustedCatalog } from "../../config/trusted-services.js";
import type { ManagementStore } from "./store.js";

const missing = () => new AppError(404, "NOT_FOUND", "This resource does not exist.");
export function createManagementService(store: ManagementStore, catalog: TrustedCatalog) {
  function validate(input: RouteInput) {
    const service = catalog.find((entry) => entry.id === input.upstreamServiceId);
    if (!service || !service.allowsPath(input.path) || input.methods.some((method) => !service.methods.some((allowed) => allowed === method))) {
      throw new AppError(400, "UNTRUSTED_ROUTE", "Select a configured service, one of its approved paths, and supported methods.");
    }
  }
  async function owned(ownerId: string, id: string) {
    const route = await store.findRoute(ownerId, id);
    if (!route) throw missing();
    return route;
  }
  return {
    services: () => safeServices(catalog),
    listRoutes: (ownerId: string, after?: string) => store.listRoutes(ownerId, after),
    getRoute: owned,
    async createRoute(ownerId: string, input: RouteInput) { validate(input); return store.createRoute(ownerId, input); },
    async updateRoute(ownerId: string, id: string, patch: Partial<RouteInput>) {
      const current = await owned(ownerId, id);
      const { id: _id, createdAt: _created, updatedAt: _updated, ...fields } = current;
      const input = routeInputSchema.parse({ ...fields, ...patch });
      validate(input);
      const route = await store.updateRoute(ownerId, id, input);
      if (!route) throw missing();
      return route;
    },
    async archiveRoute(ownerId: string, id: string) { if (!await store.archiveRoute(ownerId, id, new Date())) throw missing(); },
    async listKeys(ownerId: string, after?: string, routeId?: string) {
      if (routeId) await owned(ownerId, routeId);
      return store.listKeys(ownerId, after, routeId);
    },
    async createKey(ownerId: string, routeId: string, input: KeyInput) {
      const route = await owned(ownerId, routeId);
      validate(route); // Removed/unapproved catalog entries cannot gain new keys.
      const plaintext = `gf_live_${randomBytes(32).toString("hex")}`;
      const createdAt = new Date();
      const key = await store.createKey(ownerId, routeId, {
        name: input.name, keyHash: createHash("sha256").update(plaintext).digest("hex"), displayPrefix: plaintext.slice(0, 16), createdAt,
        expiresAt: new Date(createdAt.getTime() + input.expiresInDays * 86400000),
      });
      if (!key) throw missing();
      return { key, plaintext };
    },
    async revokeKey(ownerId: string, id: string) {
      const key = await store.revokeKey(ownerId, id, new Date());
      if (!key) throw missing();
      return key;
    },
  };
}
