import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { keyInputSchema, routeInputSchema } from "@gateflow/contracts";
import { AppError } from "../../lib/errors.js";
import type { TrustedCatalog } from "../../config/trusted-services.js";
import { createManagementService } from "./service.js";
import { isPrismaCode, type ManagementStore } from "./store.js";

export type ManagementOptions = { store: ManagementStore; catalog: TrustedCatalog };
const idSchema = z.string().uuid();
const listSchema = z.object({ after: idSchema.optional(), routeId: idSchema.optional() }).strict();
const patchSchema = routeInputSchema.partial().refine((input) => Object.keys(input).length > 0, "Supply a change.");
const page = <T extends { id: string }>(rows: T[]) => ({ data: rows.slice(0, 50), meta: { nextCursor: rows.length > 50 ? rows[49]?.id ?? null : null } });

export function createManagementHttp(options: ManagementOptions) {
  const service = createManagementService(options.store, options.catalog);
  const router = Router();
  // Authentication has already populated this local; never accept owner from input.
  const owner = (value: unknown) => idSchema.parse(value);
  const endpoint = (handler: RequestHandler): RequestHandler => async (req, res, next) => {
    try { await handler(req, res, next); }
    catch (error) {
      if (error instanceof AppError || error instanceof z.ZodError) throw error;
      if (isPrismaCode(error, "P2002")) throw new AppError(409, "ROUTE_CONFLICT", "An active route already uses this path. Edit or archive it first.");
      throw new AppError(503, "MANAGEMENT_UNAVAILABLE", "Configuration could not be saved or loaded. Check the database and migrations, then refresh before retrying.");
    }
  };
  router.get("/upstreams", endpoint((_req, res) => { res.json({ data: service.services() }); }));
  router.get("/routes", endpoint(async (req, res) => {
    const query = listSchema.omit({ routeId: true }).parse(req.query);
    res.json(page(await service.listRoutes(owner(res.locals.ownerId), query.after)));
  }));
  router.post("/routes", endpoint(async (req, res) => { res.status(201).json({ data: await service.createRoute(owner(res.locals.ownerId), routeInputSchema.parse(req.body)) }); }));
  router.get("/routes/:id", endpoint(async (req, res) => { res.json({ data: await service.getRoute(owner(res.locals.ownerId), idSchema.parse(req.params.id)) }); }));
  router.patch("/routes/:id", endpoint(async (req, res) => { res.json({ data: await service.updateRoute(owner(res.locals.ownerId), idSchema.parse(req.params.id), patchSchema.parse(req.body)) }); }));
  router.delete("/routes/:id", endpoint(async (req, res) => {
    z.object({}).strict().parse(req.body);
    await service.archiveRoute(owner(res.locals.ownerId), idSchema.parse(req.params.id)); res.status(204).end();
  }));
  router.get("/api-keys", endpoint(async (req, res) => {
    const query = listSchema.parse(req.query);
    res.json(page(await service.listKeys(owner(res.locals.ownerId), query.after, query.routeId)));
  }));
  router.post("/routes/:id/api-keys", endpoint(async (req, res) => {
    res.status(201).json({ data: await service.createKey(owner(res.locals.ownerId), idSchema.parse(req.params.id), keyInputSchema.parse(req.body)) });
  }));
  router.post("/api-keys/:id/revoke", endpoint(async (req, res) => {
    z.object({}).strict().parse(req.body);
    res.json({ data: await service.revokeKey(owner(res.locals.ownerId), idSchema.parse(req.params.id)) });
  }));
  return router;
}
