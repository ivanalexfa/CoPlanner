import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { isProjectMember, requireAdmin, requireUser } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function GET(
  _request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { projectId } = await context.params;
  if (!(await isProjectMember(auth.user, projectId))) {
    return NextResponse.json({ error: "Sin acceso a este proyecto." }, { status: 403 });
  }

  const pRes = await query("SELECT * FROM public.projects WHERE id = $1", [projectId]);
  const project = pRes.rows[0];
  if (!project) {
    return NextResponse.json({ error: "Proyecto no encontrado." }, { status: 404 });
  }

  const isAdmin = auth.user.system_role === "admin";
  const userId = auth.user.id;

  const [pgRes, memRes, roleRes, taskRes, taRes, delivRes, logRes, commRes] =
    await Promise.all([
      query("SELECT * FROM public.pages WHERE id = $1", [project.page_id]),
      query("SELECT * FROM public.project_members WHERE project_id = $1", [projectId]),
      query("SELECT * FROM public.project_roles ORDER BY name ASC"),
      isAdmin
        ? query("SELECT * FROM public.tasks WHERE project_id = $1 ORDER BY position ASC", [projectId])
        : query(
            `SELECT t.*
             FROM public.tasks t
             WHERE t.project_id = $1
               AND (
                 t.reviewer_id = $2
                 OR EXISTS (
                   SELECT 1 FROM public.task_assignees ta
                   WHERE ta.task_id = t.id AND ta.user_id = $2
                 )
               )
             ORDER BY t.position ASC`,
            [projectId, userId]
          ),
      isAdmin
        ? query(
            `SELECT ta.*
             FROM public.task_assignees ta
             JOIN public.tasks t ON t.id = ta.task_id
             WHERE t.project_id = $1`,
            [projectId]
          )
        : query(
            `SELECT ta.*
             FROM public.task_assignees ta
             JOIN public.tasks t ON t.id = ta.task_id
             WHERE t.project_id = $1
               AND (
                 t.reviewer_id = $2
                 OR EXISTS (
                   SELECT 1 FROM public.task_assignees ta2
                   WHERE ta2.task_id = t.id AND ta2.user_id = $2
                 )
               )`,
            [projectId, userId]
          ),
      isAdmin
        ? query(
            "SELECT * FROM public.deliverables WHERE project_id = $1 ORDER BY target_date ASC",
            [projectId]
          )
        : query(
            `SELECT d.*
             FROM public.deliverables d
             WHERE d.project_id = $1
               AND (
                 d.assignee_id = $2
                 OR d.created_by = $2
                 OR (
                   d.assignee_id IS NULL
                   AND EXISTS (
                     SELECT 1 FROM public.task_assignees ta
                     WHERE ta.task_id = d.task_id AND ta.user_id = $2
                   )
                 )
               )
             ORDER BY d.target_date ASC`,
            [projectId, userId]
          ),
      isAdmin
        ? query(
            `SELECT * FROM public.daily_logs
             WHERE project_id = $1
             ORDER BY log_date DESC, updated_at DESC`,
            [projectId]
          )
        : query(
            `SELECT * FROM public.daily_logs
             WHERE project_id = $1 AND user_id = $2
             ORDER BY log_date DESC, updated_at DESC`,
            [projectId, userId]
          ),
      isAdmin
        ? query(
            `SELECT c.*
             FROM public.daily_log_comments c
             JOIN public.daily_logs l ON l.id = c.daily_log_id
             WHERE l.project_id = $1
             ORDER BY c.created_at ASC`,
            [projectId]
          )
        : query(
            `SELECT c.*
             FROM public.daily_log_comments c
             JOIN public.daily_logs l ON l.id = c.daily_log_id
             WHERE l.project_id = $1 AND l.user_id = $2
             ORDER BY c.created_at ASC`,
            [projectId, userId]
          ),
    ]);

  return NextResponse.json({
    project,
    page: pgRes.rows[0] ?? null,
    members: memRes.rows,
    roles: roleRes.rows,
    tasks: taskRes.rows,
    taskAssignees: taRes.rows,
    deliverables: delivRes.rows,
    logs: logRes.rows,
    comments: commRes.rows,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { projectId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const nullableFields = new Set(["start_date", "due_date"]);
  const textFields = new Set([
    "title",
    "description",
    "client_name",
    "activity",
    "status_note",
  ]);
  const allowed = [
    "title",
    "description",
    "client_name",
    "phase",
    "platform",
    "activity",
    "status_note",
    "status",
    "importance",
    "start_date",
    "due_date",
  ];
  const sets: string[] = [];
  const params: unknown[] = [];

  for (const key of allowed) {
    if (key in body) {
      let val = body[key];
      if (nullableFields.has(key) && val === "") {
        val = null;
      } else if (textFields.has(key)) {
        val = typeof val === "string" ? val.trim() : "";
      }
      params.push(val);
      sets.push(`${key} = $${params.length}`);
    }
  }

  if (sets.length === 0) {
    return NextResponse.json({ error: "Sin cambios." }, { status: 400 });
  }

  params.push(projectId);
  const res = await query(
    `UPDATE public.projects SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
    params
  );
  const updated = res.rows[0];
  if (!updated) {
    return NextResponse.json({ error: "Proyecto no encontrado." }, { status: 404 });
  }

  if (typeof body.title === "string") {
    await query("UPDATE public.pages SET title = $1 WHERE id = $2", [
      body.title.trim(),
      updated.page_id,
    ]);
    publishEvent({
      channel: "pages",
      eventType: "UPDATE",
      pageId: updated.page_id,
      payload: { id: updated.page_id, title: body.title.trim() },
    });
  }

  publishEvent({ channel: "projects", eventType: "UPDATE", projectId });
  return NextResponse.json({ project: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { projectId } = await context.params;
  const res = await query<{ page_id: string }>(
    "DELETE FROM public.projects WHERE id = $1 RETURNING page_id",
    [projectId]
  );
  if (res.rows[0]?.page_id) {
    await query("DELETE FROM public.pages WHERE id = $1", [res.rows[0].page_id]);
  }
  publishEvent({ channel: "projects", eventType: "DELETE", projectId });
  return NextResponse.json({ ok: true });
}
