import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessTask, requireAdmin, requireUser } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function GET(
  _request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { taskId } = await context.params;
  const tRes = await query("SELECT * FROM public.tasks WHERE id = $1", [taskId]);
  const task = tRes.rows[0];
  if (!task) {
    return NextResponse.json({ error: "Tarea no encontrada." }, { status: 404 });
  }
  if (!(await canAccessTask(auth.user, taskId))) {
    return NextResponse.json({ error: "Sin acceso a esta tarea." }, { status: 403 });
  }

  const isAdmin = auth.user.system_role === "admin";
  const [pRes, pgRes, aRes, dRes] = await Promise.all([
    query("SELECT * FROM public.projects WHERE id = $1", [task.project_id]),
    query("SELECT * FROM public.pages WHERE id = $1", [task.page_id]),
    query<{ user_id: string }>(
      "SELECT user_id FROM public.task_assignees WHERE task_id = $1",
      [taskId]
    ),
    isAdmin
      ? query(
          "SELECT * FROM public.deliverables WHERE task_id = $1 ORDER BY target_date ASC",
          [taskId]
        )
      : query(
          `SELECT * FROM public.deliverables
           WHERE task_id = $1
             AND (assignee_id = $2 OR created_by = $2 OR assignee_id IS NULL)
           ORDER BY target_date ASC`,
          [taskId, auth.user.id]
        ),
  ]);

  return NextResponse.json({
    project: pRes.rows[0] ?? null,
    task,
    page: pgRes.rows[0] ?? null,
    assignees: aRes.rows.map((r) => r.user_id),
    deliverables: dRes.rows,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { taskId } = await context.params;
  const existingRes = await query("SELECT * FROM public.tasks WHERE id = $1", [taskId]);
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json({ error: "Tarea no encontrada." }, { status: 404 });
  }
  if (!(await canAccessTask(auth.user, taskId))) {
    return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const isAdmin = auth.user.system_role === "admin";

  if (("due_date" in body || "start_date" in body || "reviewer_id" in body) && !isAdmin) {
    return NextResponse.json(
      { error: "Solo los administradores pueden modificar fechas o el revisor de una tarea." },
      { status: 403 }
    );
  }

  const nullableFields = new Set(["start_date", "due_date", "reviewer_id"]);
  const textFields = new Set(["title", "description", "observations"]);
  const allowed = [
    "title",
    "description",
    "status",
    "importance",
    "start_date",
    "due_date",
    "reviewer_id",
    "observations",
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
    return NextResponse.json({ task: existing });
  }

  params.push(taskId);
  const res = await query(
    `UPDATE public.tasks SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
    params
  );
  const updated = res.rows[0];

  if (typeof body.title === "string") {
    await query("UPDATE public.pages SET title = $1 WHERE id = $2", [
      body.title.trim(),
      updated.page_id,
    ]);
  }

  publishEvent({
    channel: "project",
    eventType: "UPDATE",
    projectId: updated.project_id,
  });
  return NextResponse.json({ task: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { taskId } = await context.params;
  const res = await query<{ project_id: string; page_id: string }>(
    "DELETE FROM public.tasks WHERE id = $1 RETURNING project_id, page_id",
    [taskId]
  );
  const deleted = res.rows[0];
  if (deleted?.page_id) {
    await query("DELETE FROM public.pages WHERE id = $1", [deleted.page_id]);
  }
  if (deleted?.project_id) {
    publishEvent({
      channel: "project",
      eventType: "DELETE",
      projectId: deleted.project_id,
    });
  }
  return NextResponse.json({ ok: true });
}
