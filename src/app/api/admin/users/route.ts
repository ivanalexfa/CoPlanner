import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { PUBLIC_PROFILE_COLUMNS, requireAdmin } from "@/lib/auth";
import { hashPassword } from "@/lib/password";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const res = await query(
    `SELECT ${PUBLIC_PROFILE_COLUMNS} FROM public.profiles ORDER BY created_at ASC`
  );
  return NextResponse.json({ users: res.rows });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    email?: string;
    password?: string;
    full_name?: string;
    system_role?: string;
    department?: string;
  };

  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  const fullName = (body.full_name || "").trim() || email.split("@")[0];
  const systemRole = body.system_role === "admin" ? "admin" : "member";
  const department = (body.department || "").trim();

  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "Correo electrónico inválido." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json(
      { error: "La contraseña temporal debe tener al menos 8 caracteres." },
      { status: 400 }
    );
  }

  try {
    const passwordHash = hashPassword(password);
    const res = await query(
      `INSERT INTO public.profiles (email, password_hash, full_name, system_role, department, is_active)
       VALUES ($1, $2, $3, $4, $5, true)
       RETURNING ${PUBLIC_PROFILE_COLUMNS}`,
      [email, passwordHash, fullName, systemRole, department]
    );
    return NextResponse.json({ user: res.rows[0] }, { status: 201 });
  } catch (err) {
    const pgErr = err as { code?: string; message?: string };
    if (pgErr.code === "23505") {
      return NextResponse.json(
        { error: "Ya existe un usuario con ese correo." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: pgErr.message || "No se pudo crear el usuario." },
      { status: 400 }
    );
  }
}
