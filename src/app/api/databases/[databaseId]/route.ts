import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessDatabase, requireUser } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function GET(
  _request: Request,
  context: { params: Promise<{ databaseId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { databaseId } = await context.params;
  if (!(await canAccessDatabase(auth.user, databaseId))) {
    return NextResponse.json({ error: "Sin acceso a esta base de datos." }, { status: 403 });
  }

  const [dbRes, propRes, viewRes, rowRes] = await Promise.all([
    query("SELECT * FROM public.custom_databases WHERE id = $1", [databaseId]),
    query("SELECT * FROM public.database_properties WHERE database_id = $1 ORDER BY position ASC", [databaseId]),
    query("SELECT * FROM public.database_views WHERE database_id = $1 ORDER BY position ASC", [databaseId]),
    query("SELECT * FROM public.database_rows WHERE database_id = $1 ORDER BY position ASC", [databaseId]),
  ]);

  if (!dbRes.rows[0]) {
    return NextResponse.json({ error: "Base de datos no encontrada." }, { status: 404 });
  }

  return NextResponse.json({
    database: dbRes.rows[0],
    properties: propRes.rows,
    views: viewRes.rows,
    rows: rowRes.rows,
  });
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

  const body = (await request.json().catch(() => ({}))) as { title?: string };
  if (typeof body.title === "string") {
    await query("UPDATE public.custom_databases SET title = $1 WHERE id = $2", [
      body.title,
      databaseId,
    ]);
    publishEvent({ channel: "database", eventType: "UPDATE", databaseId });
  }
  return NextResponse.json({ ok: true });
}
