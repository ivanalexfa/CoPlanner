import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessDatabase, requireUser } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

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
  };
  if (!body.id) {
    return NextResponse.json({ error: "Falta id de vista." }, { status: 400 });
  }

  const res = await query(
    `UPDATE public.database_views
     SET config = $1::jsonb
     WHERE id = $2 AND database_id = $3
     RETURNING *`,
    [JSON.stringify(body.config || {}), body.id, databaseId]
  );
  publishEvent({ channel: "database", eventType: "UPDATE", databaseId });
  return NextResponse.json({ view: res.rows[0] });
}
