import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    description?: string;
    color?: string;
  };

  const name = (body.name || "").trim();
  if (!name) {
    return NextResponse.json({ error: "El nombre es obligatorio." }, { status: 400 });
  }
  const description = typeof body.description === "string" ? body.description.trim() : "";
  const color =
    typeof body.color === "string" && HEX_COLOR_RE.test(body.color.trim())
      ? body.color.trim()
      : "#0F5C4D";

  try {
    const res = await query(
      `UPDATE public.project_roles
       SET name = $1, description = $2, color = $3
       WHERE id = $4
       RETURNING *`,
      [name, description, color, id]
    );
    const role = res.rows[0];
    if (!role) {
      return NextResponse.json({ error: "Rol no encontrado." }, { status: 404 });
    }
    return NextResponse.json({ role });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "23505") {
      return NextResponse.json(
        { error: "Ya existe otro rol con ese nombre." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo actualizar el rol." },
      { status: 400 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { id } = await context.params;
  await query("DELETE FROM public.project_roles WHERE id = $1", [id]);
  return NextResponse.json({ ok: true });
}
