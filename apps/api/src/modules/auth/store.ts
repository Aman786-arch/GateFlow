import type { CurrentUser } from "@gateflow/contracts";
import type { createDatabase } from "../../db/client.js";

export type AuthUser = CurrentUser & { passwordHash: string };
export type AuthSession = { id: string; userId: string; tokenHash: string; expiresAt: Date; revokedAt: Date | null; user: CurrentUser };
export interface AuthStore {
  findUser(email: string): Promise<AuthUser | null>;
  createUser(email: string, passwordHash: string): Promise<CurrentUser>;
  createSession(userId: string, tokenHash: string, expiresAt: Date): Promise<void>;
  findSession(tokenHash: string, now: Date): Promise<AuthSession | null>;
  revokeSession(id: string, userId: string, now: Date): Promise<void>;
}

const safeUser = { id: true, email: true } as const;
export function prismaAuthStore(db: ReturnType<typeof createDatabase>): AuthStore {
  return {
    findUser: (email) => db.user.findUnique({ where: { email }, select: { ...safeUser, passwordHash: true } }),
    createUser: (email, passwordHash) => db.user.create({ data: { email, passwordHash }, select: safeUser }),
    async createSession(userId, tokenHash, expiresAt) {
      await db.session.create({ data: { userId, tokenHash, expiresAt } });
    },
    findSession: (tokenHash, now) => db.session.findFirst({
      where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true, userId: true, tokenHash: true, expiresAt: true, revokedAt: true, user: { select: safeUser } },
    }),
    async revokeSession(id, userId, now) {
      // Both identifiers come from the validated session, never request input.
      await db.session.updateMany({ where: { id, userId, revokedAt: null }, data: { revokedAt: now } });
    },
  };
}
