import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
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
    title?: string;
    values?: Record<string, unknown>;
    hostScope?: string;
    hostProjectId?: string | null;
    position?: number;
  };

  const dbRes = await query<{ page_id: string }>(
    "SELECT page_id FROM public.custom_databases WHERE id = $1",
    [databaseId]
  );
  const db = dbRes.rows[0];
  if (!db) {
    return NextResponse.json({ error: "Base de datos no encontrada." }, { status: 404 });
  }

  const row = await withTransaction(async (client) => {
    const title = body.title || "Nuevo registro";
    const pgRes = await client.query<{ id: string }>(
      `INSERT INTO public.pages (parent_page_id, scope, project_id, entity_type, title, icon, blocks, owner_id, updated_by)
       VALUES ($1, $2, $3, 'database_row', $4, 'article', '[]'::jsonb, $5, $5)
       RETURNING id`,
      [
        db.page_id,
        body.hostScope || "private",
        body.hostProjectId || null,
        title,
        auth.user.id,
      ]
    );
    const posRes = await client.query<{ next_pos: number }>(
      "SELECT coalesce(max(position), 0) + 1000 AS next_pos FROM public.database_rows WHERE database_id = $1",
      [databaseId]
    );
    const rowRes = await client.query(
      `INSERT INTO public.database_rows (database_id, page_id, title, values, position, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)
       RETURNING *`,
      [
        databaseId,
        pgRes.rows[0].id,
        title,
        JSON.stringify(body.values || {}),
        body.position ?? posRes.rows[0].next_pos,
        auth.user.id,
      ]
    );
    return rowRes.rows[0];
  });

  publishEvent({ channel: "database", eventType: "INSERT", databaseId });
  return NextResponse.json({ row }, { status: 201 });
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
    title?: string;
    values?: Record<string, unknown>;
    cover_url?: string | null;
  };
  if (!body.id) {
    return NextResponse.json({ error: "Falta id de fila." }, { status: 400 });
  }

  const sets: string[] = [];
  const params: unknown[] = [];
  if (typeof body.title === "string") {
    params.push(body.title);
    sets.push(`title = $${params.length}`);
  }
  if (body.values !== undefined) {
    params.push(JSON.stringify(body.values));
    sets.push(`values = $${params.length}::jsonb`);
  }
  if ("cover_url" in body) {
    params.push(body.cover_url ?? null);
    sets.push(`cover_url = $${params.length}`);
  }
  if (sets.length === 0) {
    return NextResponse.json({ ok: true });
  }

  params.push(body.id, databaseId);
  const res = await query(
    `UPDATE public.database_rows
     SET ${sets.join(", ")}
     WHERE id = $${params.length - 1} AND database_id = $${params.length}
     RETURNING *`,
    params
  );
  const updated = res.rows[0];
  if (updated && typeof body.title === "string") {
    await query("UPDATE public.pages SET title = $1 WHERE id = $2", [
      body.title,
      updated.page_id,
    ]);
  }
  publishEvent({ channel: "database", eventType: "UPDATE", databaseId });
  return NextResponse.json({ row: updated });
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
  const rowId = searchParams.get("id");
  if (!rowId) {
    return NextResponse.json({ error: "Falta id." }, { status: 400 });
  }

  const res = await query<{ page_id: string }>(
    "DELETE FROM public.database_rows WHERE id = $1 AND database_id = $2 RETURNING page_id",
    [rowId, databaseId]
  );
  if (res.rows[0]?.page_id) {
    await query("DELETE FROM public.pages WHERE id = $1", [res.rows[0].page_id]);
  }
  publishEvent({ channel: "database", eventType: "DELETE", databaseId });
  return NextResponse.json({ ok: true });
}
