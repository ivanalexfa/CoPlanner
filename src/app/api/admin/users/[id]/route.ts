import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import {
  PUBLIC_PROFILE_COLUMNS,
  requireAdmin,
  revokeUserSessions,
} from "@/lib/auth";
import { hashPassword } from "@/lib/password";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    full_name?: string;
    system_role?: string;
    department?: string;
    is_active?: boolean;
    new_password?: string;
  };

  if (id === auth.user.id && body.is_active === false) {
    return NextResponse.json(
      { error: "No puedes desactivar tu propia cuenta administradora." },
      { status: 400 }
    );
  }
  if (id === auth.user.id && body.system_role === "member") {
    return NextResponse.json(
      { error: "No puedes quitarte el rol de administrador a ti mismo." },
      { status: 400 }
    );
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  let revoke = false;

  if (typeof body.full_name === "string") {
    params.push(body.full_name.trim());
    sets.push(`full_name = $${params.length}`);
  }
  if (body.system_role === "admin" || body.system_role === "member") {
    params.push(body.system_role);
    sets.push(`system_role = $${params.length}`);
  }
  if (typeof body.department === "string") {
    params.push(body.department.trim());
    sets.push(`department = $${params.length}`);
  }
  if (typeof body.is_active === "boolean") {
    params.push(body.is_active);
    sets.push(`is_active = $${params.length}`);
    if (body.is_active === false) revoke = true;
  }
  if (typeof body.new_password === "string" && body.new_password.length > 0) {
    if (body.new_password.length < 8) {
      return NextResponse.json(
        { error: "La nueva contraseña debe tener al menos 8 caracteres." },
        { status: 400 }
      );
    }
    params.push(hashPassword(body.new_password));
    sets.push(`password_hash = $${params.length}`);
    revoke = true;
  }

  if (sets.length === 0) {
    const existing = await query(
      `SELECT ${PUBLIC_PROFILE_COLUMNS} FROM public.profiles WHERE id = $1`,
      [id]
    );
    return NextResponse.json({ user: existing.rows[0] ?? null });
  }

  params.push(id);
  const res = await query(
    `UPDATE public.profiles SET ${sets.join(", ")} WHERE id = $${params.length}
     RETURNING ${PUBLIC_PROFILE_COLUMNS}`,
    params
  );

  if (!res.rows[0]) {
    return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });
  }

  if (revoke) {
    await revokeUserSessions(id);
  }

  return NextResponse.json({ user: res.rows[0] });
}
