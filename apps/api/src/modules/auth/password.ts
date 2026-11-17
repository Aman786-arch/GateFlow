import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { AppError } from "../../lib/errors.js";

const prefix = "scrypt$v1$131072$8$1";
// Unknown accounts still perform the same expensive derivation.
const dummy = `${prefix}$${"00".repeat(16)}$${"00".repeat(64)}`;
let active = 0;

async function derive(password: string, salt: string): Promise<Buffer> {
  if (active >= (process.env.NODE_ENV === "production" ? 1 : 2)) throw new AppError(503, "AUTH_BUSY", "Authentication is busy. Please try again shortly.");
  active++;
  try {
    return await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, Buffer.from(salt, "hex"), 64, { N: 131072, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }, (error, key) => {
        if (error) reject(error); else resolve(key);
      });
    });
  } finally { active--; }
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${prefix}$${salt}$${(await derive(password, salt)).toString("hex")}`;
}

export async function verifyPassword(password: string, encoded?: string) {
  const valid = encoded !== undefined && /^scrypt\$v1\$131072\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(encoded);
  const parts = (valid ? encoded : dummy).split("$");
  const actual = await derive(password, parts[5]!);
  return timingSafeEqual(actual, Buffer.from(parts[6]!, "hex")) && valid;
}
