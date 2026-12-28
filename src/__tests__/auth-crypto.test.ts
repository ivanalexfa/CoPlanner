import { describe, expect, it } from "vitest";
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "@/lib/password";

describe("Seguridad de contraseñas y sesiones locales", () => {
  it("genera hash scrypt verificable y rechaza contraseñas incorrectas", () => {
    const hash = hashPassword("MiClaveSegura123!");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("MiClaveSegura123!", hash)).toBe(true);
    expect(verifyPassword("OtraClaveIncorrecta", hash)).toBe(false);
  });

  it("genera tokens de sesión únicos con hash determinista", () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1).not.toBe(t2);
    expect(hashSessionToken(t1)).toBe(hashSessionToken(t1));
    expect(hashSessionToken(t1)).not.toBe(hashSessionToken(t2));
  });
});
