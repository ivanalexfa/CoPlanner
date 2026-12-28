import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const res = await query("SELECT * FROM public.project_roles ORDER BY name ASC");
  return NextResponse.json({ roles: res.rows });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    description?: string;
    color?: string;
  };
  const name = (body.name || "").trim();
  if (!name) {
    return NextResponse.json({ error: "El nombre es obligatorio." }, { status: 400 });
  }

  try {
    const res = await query(
      `INSERT INTO public.project_roles (name, description, color)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [name, (body.description || "").trim(), body.color || "#0F5C4D"]
    );
    return NextResponse.json({ role: res.rows[0] }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo crear el rol." },
      { status: 400 }
    );
  }
}
