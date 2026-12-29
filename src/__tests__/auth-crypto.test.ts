import { afterEach, describe, expect, it } from "vitest";
import {
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  verifyPassword,
} from "@/lib/password";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
  resetLoginRateLimiter,
} from "@/lib/rate-limit";

afterEach(() => {
  resetLoginRateLimiter();
});

describe("Seguridad de contraseñas y sesiones locales", () => {
  it("genera hash scrypt verificable y rechaza contraseñas incorrectas", () => {
    const hash = hashPassword("MiClaveSegura123!");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("MiClaveSegura123!", hash)).toBe(true);
    expect(verifyPassword("OtraClaveIncorrecta", hash)).toBe(false);
  });

  it("genera tokens de sesión únicos con hash determinista sin secreto estático", () => {
    const prev = process.env.SESSION_SECRET;
    delete process.env.SESSION_SECRET;
    try {
      const t1 = generateSessionToken();
      const t2 = generateSessionToken();
      expect(t1).not.toBe(t2);
      expect(hashSessionToken(t1)).toBe(hashSessionToken(t1));
      expect(hashSessionToken(t1)).not.toBe(hashSessionToken(t2));
    } finally {
      if (prev !== undefined) process.env.SESSION_SECRET = prev;
    }
  });
});

describe("Rate limiter de inicio de sesión", () => {
  it("bloquea tras 10 intentos fallidos y se libera al vencer la ventana", () => {
    const base = 1_000_000;
    for (let i = 0; i < 10; i++) {
      expect(checkLoginRateLimit("10.0.0.1", "user@test.local", base + i * 1000).allowed).toBe(true);
      recordLoginFailure("10.0.0.1", "user@test.local", base + i * 1000);
    }

    const blocked = checkLoginRateLimit("10.0.0.1", "user@test.local", base + 10_000);
    expect(blocked.allowed).toBe(false);
    if (!blocked.allowed) {
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    }

    // Otro par IP/correo sigue permitido
    expect(checkLoginRateLimit("10.0.0.2", "other@test.local", base + 10_000).allowed).toBe(true);

    // Al pasar 15 minutos se libera
    expect(checkLoginRateLimit("10.0.0.1", "user@test.local", base + 15 * 60 * 1000 + 1).allowed).toBe(true);
  });

  it("reinicia contadores al iniciar sesión correctamente", () => {
    for (let i = 0; i < 10; i++) {
      recordLoginFailure("10.0.0.5", "admin@test.local", 5000 + i);
    }
    expect(checkLoginRateLimit("10.0.0.5", "admin@test.local", 6000).allowed).toBe(false);

    clearLoginFailures("10.0.0.5", "admin@test.local");
    expect(checkLoginRateLimit("10.0.0.5", "admin@test.local", 6000).allowed).toBe(true);
  });
});
