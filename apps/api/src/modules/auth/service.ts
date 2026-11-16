import { randomBytes } from "node:crypto";
import { AppError } from "../../lib/errors.js";
import { digest } from "./guard.js";
import { hashPassword, verifyPassword } from "./password.js";
import type { AuthStore } from "./store.js";

export function createAuthService(store: AuthStore) {
  return {
    async register(email: string, password: string) {
      const passwordHash = await hashPassword(password);
      try { return await store.createUser(email, passwordHash); }
      catch (error: unknown) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
          throw new AppError(409, "ACCOUNT_EXISTS", "An account with this email already exists. Sign in instead.");
        }
        throw error;
      }
    },
    async login(email: string, password: string) {
      const user = await store.findUser(email);
      if (!(await verifyPassword(password, user?.passwordHash)) || !user) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
      }
      const token = randomBytes(32).toString("hex");
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
      await store.createSession(user.id, digest(token), expiresAt);
      return { user: { id: user.id, email: user.email }, token, expiresAt };
    },
    async authenticate(token: string | undefined) {
      if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
      const now = new Date();
      const session = await store.findSession(digest(token), now);
      if (!session || session.userId !== session.user.id || session.revokedAt || session.expiresAt <= now) throw new AppError(401, "UNAUTHENTICATED", "Your session has expired. Sign in again.");
      return session;
    },
    logout: (id: string, userId: string) => store.revokeSession(id, userId, new Date()),
  };
}
