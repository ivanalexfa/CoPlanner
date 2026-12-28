import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessDatabase, requireUser } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function POST(
  request: Request,
  context: { params: Promise<{ databaseId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { databaseId } = await context.params;
  if (!(await canAccessDatabase(auth.user, databaseId))) {
    return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    type?: string;
    config?: Record<string, unknown>;
    position?: number;
  };
  const res = await query(
    `INSERT INTO public.database_properties (database_id, name, type, config, position)
     VALUES ($1, $2, $3, $4::jsonb, $5)
     RETURNING *`,
    [
      databaseId,
      (body.name || "Columna").trim(),
      body.type || "text",
      JSON.stringify(body.config || {}),
      body.position ?? 1000,
    ]
  );
  publishEvent({ channel: "database", eventType: "INSERT", databaseId });
  return NextResponse.json({ property: res.rows[0] }, { status: 201 });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ databaseId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { databaseId } = await context.params;
  if (!(await canAccessDatabase(auth.user, databaseId))) {
    return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    config?: Record<string, unknown>;
    name?: string;
  };
  if (!body.id) {
    return NextResponse.json({ error: "Falta id de propiedad." }, { status: 400 });
  }

  const res = await query(
    `UPDATE public.database_properties
     SET config = COALESCE($1::jsonb, config),
         name = COALESCE($2, name)
     WHERE id = $3 AND database_id = $4
     RETURNING *`,
    [
      body.config ? JSON.stringify(body.config) : null,
      body.name ?? null,
      body.id,
      databaseId,
    ]
  );
  publishEvent({ channel: "database", eventType: "UPDATE", databaseId });
  return NextResponse.json({ property: res.rows[0] });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ databaseId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { databaseId } = await context.params;
  if (!(await canAccessDatabase(auth.user, databaseId))) {
    return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const propId = searchParams.get("id");
  if (!propId) {
    return NextResponse.json({ error: "Falta id." }, { status: 400 });
  }

  await query(
    "DELETE FROM public.database_properties WHERE id = $1 AND database_id = $2",
    [propId, databaseId]
  );
  publishEvent({ channel: "database", eventType: "DELETE", databaseId });
  return NextResponse.json({ ok: true });
}
