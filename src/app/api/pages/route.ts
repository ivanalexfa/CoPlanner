import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessPage, isProjectMember, requireUser } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    parent_page_id?: string | null;
    scope?: "private" | "workspace" | "project";
    project_id?: string | null;
    entity_type?: "document" | "project" | "task" | "database_row";
    title?: string;
    icon?: string;
  };

  const scope = body.scope || "private";
  if (scope === "project") {
    if (!body.project_id || !(await isProjectMember(auth.user, body.project_id))) {
      return NextResponse.json({ error: "Sin acceso a este proyecto." }, { status: 403 });
    }
  }
  if (body.parent_page_id && !(await canAccessPage(auth.user, body.parent_page_id))) {
    return NextResponse.json({ error: "Sin acceso a la página padre." }, { status: 403 });
  }

  const res = await query(
    `INSERT INTO public.pages (parent_page_id, scope, project_id, entity_type, title, icon, blocks, owner_id, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, '[]'::jsonb, $7, $7)
     RETURNING *`,
    [
      body.parent_page_id || null,
      scope,
      body.project_id || null,
      body.entity_type || "document",
      (body.title || "Nueva página").trim(),
      body.icon || "description",
      auth.user.id,
    ]
  );

  const page = res.rows[0];
  publishEvent({
    channel: "pages",
    eventType: "INSERT",
    pageId: page.id,
    projectId: page.project_id,
    actorId: auth.user.id,
    payload: {
      id: page.id,
      parent_page_id: page.parent_page_id,
      scope: page.scope,
      project_id: page.project_id,
      entity_type: page.entity_type,
      title: page.title,
      icon: page.icon,
      position: page.position,
      is_archived: page.is_archived,
      owner_id: page.owner_id,
    },
  });
  return NextResponse.json({ page }, { status: 201 });
}
