import { Router, type CookieOptions, type RequestHandler, type Response } from "express";
import { credentialsSchema } from "@gateflow/contracts";
import { AppError } from "../../lib/errors.js";
import type { AbuseGuard } from "./guard.js";
import { createAuthService } from "./service.js";
import type { AuthSession, AuthStore } from "./store.js";

export type AuthOptions = { store: AuthStore; guard: AbuseGuard; origin: string; production: boolean; registrationEnabled: boolean };
export const sessionCookieName = (production: boolean) => production ? "__Host-gateflow-session" : "gateflow-dev-session";

function readCookie(header: string | undefined, name: string) {
  const values = (header ?? "").split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`));
  // Reject duplicate/ambiguous credentials rather than choosing one.
  return values.length === 1 ? values[0]?.slice(name.length + 1) : undefined;
}

export function managementProtection(origin: string): RequestHandler {
  return (req, _res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (req.get("Origin") !== origin || req.get("X-GateFlow-Request") !== "1") {
        throw new AppError(403, "FORBIDDEN_ORIGIN", "This request must come from the GateFlow application.");
      }
      if (!req.is("application/json")) throw new AppError(415, "JSON_REQUIRED", "Send an application/json request.");
    }
    next();
  };
}

export function createAuthHttp(options: AuthOptions) {
  const service = createAuthService(options.store);
  const router = Router();
  const sessions = new WeakMap<Response, AuthSession>();
  const cookieName = sessionCookieName(options.production);
  const cookie: CookieOptions = { httpOnly: true, secure: options.production, sameSite: "lax", path: "/" };
  const limit = async (res: Parameters<RequestHandler>[1], scope: string, identifier: string, count: number, windowMs: number) => {
    const retry = await options.guard(scope, identifier, count, windowMs);
    if (retry) {
      res.setHeader("Retry-After", String(retry));
      throw new AppError(429, "RATE_LIMITED", "Too many attempts. Please wait before trying again.");
    }
  };
  // No forwarded header is trusted. Direct socket IP only until ingress is configured.
  const requireAuth: RequestHandler = async (req, res, next) => {
    try {
      await limit(res, "management", req.ip ?? "unknown", 300, 60000);
      const authenticated = await service.authenticate(readCookie(req.get("Cookie"), cookieName));
      sessions.set(res, authenticated);
      res.locals.ownerId = authenticated.userId;
      next();
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.");
    }
  };
  const session = (res: Response): AuthSession => {
    const authenticated = sessions.get(res);
    if (!authenticated) throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
    return authenticated;
  };

  router.post(["/register", "/login"], async (req, res) => {
    await limit(res, "credentials-ip", req.ip ?? "unknown", 20, 15 * 60000);
    const input = credentialsSchema.parse(req.body);
    await limit(res, "credentials-account", input.email, 10, 15 * 60000);
    try {
      // Express accepts case variants and a trailing slash by default.
      if (req.path.toLowerCase().replace(/\/+$/, "") === "/register") {
        if (!options.registrationEnabled) throw new AppError(403, "REGISTRATION_DISABLED", "Registration is disabled on this instance.");
        const user = await service.register(input.email, input.password);
        res.status(201).json({ data: { user } });
      } else {
        const result = await service.login(input.email, input.password);
        // Replace an existing browser session on successful login.
        const oldToken = readCookie(req.get("Cookie"), cookieName);
        if (oldToken) {
          try {
            const old = await service.authenticate(oldToken);
            await service.logout(old.id, old.userId);
          } catch (error) {
            if (!(error instanceof AppError && error.status === 401)) throw error;
          }
        }
        res.cookie(cookieName, result.token, { ...cookie, expires: result.expiresAt });
        res.json({ data: { user: result.user } });
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable.");
    }
  });
  router.get("/me", requireAuth, (_req, res) => res.json({ data: { user: session(res).user } }));
  router.post("/logout", requireAuth, async (_req, res) => {
    try { await service.logout(session(res).id, session(res).userId); }
    catch { throw new AppError(503, "AUTH_UNAVAILABLE", "Could not sign out. Please try again."); }
    res.clearCookie(cookieName, cookie);
    res.status(204).end();
  });
  return { router, requireAuth };
}
