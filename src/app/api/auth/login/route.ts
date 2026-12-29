import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { attachSessionCookie, createSession } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import {
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
} from "@/lib/rate-limit";

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";

    if (!email || !password) {
      return NextResponse.json(
        { error: "Ingresa tu correo y contraseña." },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(request);
    const limit = checkLoginRateLimit(clientIp, email);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error:
            "Demasiados intentos fallidos. Espera unos minutos antes de volver a intentarlo.",
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSeconds) },
        }
      );
    }

    const res = await query<{
      id: string;
      email: string;
      password_hash: string;
      full_name: string;
      system_role: string;
      is_active: boolean;
    }>(
      `SELECT id, email, password_hash, full_name, system_role, is_active
       FROM public.profiles
       WHERE email = $1
       LIMIT 1`,
      [email]
    );

    const user = res.rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      recordLoginFailure(clientIp, email);
      return NextResponse.json(
        { error: "Correo o contraseña incorrectos." },
        { status: 401 }
      );
    }

    if (!user.is_active) {
      recordLoginFailure(clientIp, email);
      return NextResponse.json(
        { error: "Esta cuenta está desactivada. Contacta al administrador." },
        { status: 403 }
      );
    }

    clearLoginFailures(clientIp, email);
    const { token, expiresAt } = await createSession(user.id);
    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        full_name: user.full_name,
        system_role: user.system_role,
      },
    });
    attachSessionCookie(response, token, expiresAt);
    return response;
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo iniciar sesión." },
      { status: 500 }
    );
  }
}
