import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { attachSessionCookie, createSession } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";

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
      return NextResponse.json(
        { error: "Correo o contraseña incorrectos." },
        { status: 401 }
      );
    }

    if (!user.is_active) {
      return NextResponse.json(
        { error: "Esta cuenta está desactivada. Contacta al administrador." },
        { status: 403 }
      );
    }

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
