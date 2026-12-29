import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { attachSessionCookie, createSession } from "@/lib/auth";
import { hashPassword } from "@/lib/password";

const SETUP_ADVISORY_LOCK_KEY = 73910421;

export async function GET() {
  try {
    const res = await query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.profiles"
    );
    const needsSetup = Number(res.rows[0]?.count ?? 0) === 0;
    return NextResponse.json({ needsSetup });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo conectar a PostgreSQL." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      email?: string;
      password?: string;
      full_name?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const fullName = (body.full_name || "").trim();

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Ingresa un correo electrónico válido." },
        { status: 400 }
      );
    }
    if (password.length < 8) {
      return NextResponse.json(
        { error: "La contraseña debe tener al menos 8 caracteres." },
        { status: 400 }
      );
    }
    if (fullName.length < 2) {
      return NextResponse.json(
        { error: "Ingresa el nombre completo del administrador." },
        { status: 400 }
      );
    }

    const passwordHash = hashPassword(password);
    const result = await withTransaction(async (client) => {
      await client.query("SELECT pg_advisory_xact_lock($1)", [
        SETUP_ADVISORY_LOCK_KEY,
      ]);
      const countRes = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM public.profiles"
      );
      if (Number(countRes.rows[0]?.count ?? 0) > 0) {
        return { alreadyConfigured: true as const };
      }

      const inserted = await client.query<{ id: string }>(
        `INSERT INTO public.profiles (email, password_hash, full_name, system_role, is_active)
         VALUES ($1, $2, $3, 'admin', true)
         RETURNING id`,
        [email, passwordHash, fullName]
      );
      return { alreadyConfigured: false as const, userId: inserted.rows[0].id };
    });

    if (result.alreadyConfigured) {
      return NextResponse.json(
        { error: "El workspace ya tiene una cuenta administradora configurada." },
        { status: 409 }
      );
    }

    const userId = result.userId;
    const { token, expiresAt } = await createSession(userId);
    const response = NextResponse.json({ ok: true, userId }, { status: 201 });
    attachSessionCookie(response, token, expiresAt);
    return response;
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo crear el administrador." },
      { status: 500 }
    );
  }
}
