import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LEN = 64;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, KEY_LEN).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith("scrypt:")) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = scryptSync(password, salt, KEY_LEN);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

let ephemeralSecret: string | null = null;
let warnedMissingSecret = false;

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) return configured;

  if (!ephemeralSecret) {
    ephemeralSecret = randomBytes(32).toString("hex");
    if (!warnedMissingSecret && process.env.NODE_ENV !== "test") {
      warnedMissingSecret = true;
      console.warn(
        "[auth] SESSION_SECRET no está configurado; usando un secreto efímero en memoria (las sesiones se invalidarán al reiniciar)."
      );
    }
  }
  return ephemeralSecret;
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(`${getSessionSecret()}:${token}`).digest("hex");
}
