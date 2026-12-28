import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessPage, isProjectMember, requireUser } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function GET(
  _request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { pageId } = await context.params;
  if (!(await canAccessPage(auth.user, pageId))) {
    return NextResponse.json(
      { error: "Página no encontrada o sin permiso de acceso." },
      { status: 404 }
    );
  }

  const res = await query("SELECT * FROM public.pages WHERE id = $1", [pageId]);
  if (!res.rows[0]) {
    return NextResponse.json({ error: "Página no encontrada." }, { status: 404 });
  }
  return NextResponse.json({ page: res.rows[0] });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { pageId } = await context.params;
  if (!(await canAccessPage(auth.user, pageId))) {
    return NextResponse.json({ error: "Sin acceso a esta página." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const sets: string[] = [];
  const params: unknown[] = [];

  const scalarKeys = ["title", "icon", "cover_url", "is_archived", "position", "parent_page_id"];
  for (const key of scalarKeys) {
    if (key in body) {
      params.push(body[key]);
      sets.push(`${key} = $${params.length}`);
    }
  }

  const onlyBlocks = sets.length === 0 && "blocks" in body;
  if ("blocks" in body) {
    params.push(JSON.stringify(body.blocks));
    sets.push(`blocks = $${params.length}::jsonb`);
  }

  params.push(auth.user.id);
  sets.push(`updated_by = $${params.length}`);

  params.push(pageId);
  const res = await query(
    `UPDATE public.pages SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
    params
  );
  const updated = res.rows[0];
  if (!updated) {
    return NextResponse.json({ error: "Página no encontrada." }, { status: 404 });
  }

  if (onlyBlocks) {
    publishEvent({
      channel: "pages",
      eventType: "UPDATE",
      pageId,
      actorId: auth.user.id,
      payload: { id: pageId, blocksOnly: true, blocks: updated.blocks },
    });
  } else {
    publishEvent({
      channel: "pages",
      eventType: "UPDATE",
      pageId,
      projectId: updated.project_id,
      actorId: auth.user.id,
      payload: {
        id: updated.id,
        title: updated.title,
        icon: updated.icon,
        parent_page_id: updated.parent_page_id,
        scope: updated.scope,
        project_id: updated.project_id,
        position: updated.position,
        is_archived: updated.is_archived,
        blocks: "blocks" in body ? updated.blocks : undefined,
      },
    });
  }

  return NextResponse.json({ page: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ pageId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { pageId } = await context.params;
  const pgRes = await query<{
    scope: string;
    owner_id: string;
    project_id: string | null;
    entity_type: string;
  }>(
    "SELECT scope, owner_id, project_id, entity_type FROM public.pages WHERE id = $1",
    [pageId]
  );
  const page = pgRes.rows[0];
  if (!page) {
    return NextResponse.json({ error: "Página no encontrada." }, { status: 404 });
  }

  const isAdmin = auth.user.system_role === "admin";
  const canDelete =
    isAdmin ||
    ((page.scope === "private" || page.scope === "workspace") &&
      page.owner_id === auth.user.id) ||
    (page.scope === "project" &&
      page.entity_type === "document" &&
      page.project_id !== null &&
      page.owner_id === auth.user.id &&
      (await isProjectMember(auth.user, page.project_id)));

  if (!canDelete) {
    return NextResponse.json(
      { error: "No tienes permiso para eliminar esta página." },
      { status: 403 }
    );
  }

  await query("DELETE FROM public.pages WHERE id = $1", [pageId]);
  publishEvent({
    channel: "pages",
    eventType: "DELETE",
    pageId,
    projectId: page.project_id,
    actorId: auth.user.id,
  });
  return NextResponse.json({ ok: true });
}
