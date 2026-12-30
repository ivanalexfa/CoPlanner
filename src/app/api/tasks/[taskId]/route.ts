import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessTask, requireAdmin, requireUser } from "@/lib/auth";
import {
  normalizeOptionalISODate,
  TASK_KANBAN_COLUMNS,
  validateScheduleDates,
} from "@/lib/domain";
import { publishEvent } from "@/lib/realtime";
import { getTodayISO } from "@/lib/utils";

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
  const canViewAllLogs = isAdmin || task.reviewer_id === auth.user.id;
  const [pRes, pgRes, aRes, dRes, logRes, commRes, hasLogRes] = await Promise.all([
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
    canViewAllLogs
      ? query(
          `SELECT * FROM public.daily_logs
           WHERE task_id = $1 AND is_extra = false
           ORDER BY log_date DESC, updated_at DESC`,
          [taskId]
        )
      : query(
          `SELECT * FROM public.daily_logs
           WHERE task_id = $1 AND is_extra = false AND user_id = $2
           ORDER BY log_date DESC, updated_at DESC`,
          [taskId, auth.user.id]
        ),
    canViewAllLogs
      ? query(
          `SELECT c.*
           FROM public.daily_log_comments c
           JOIN public.daily_logs l ON l.id = c.daily_log_id
           WHERE l.task_id = $1 AND l.is_extra = false
           ORDER BY c.created_at ASC`,
          [taskId]
        )
      : query(
          `SELECT c.*
           FROM public.daily_log_comments c
           JOIN public.daily_logs l ON l.id = c.daily_log_id
           WHERE l.task_id = $1 AND l.is_extra = false AND l.user_id = $2
           ORDER BY c.created_at ASC`,
          [taskId, auth.user.id]
        ),
    query<{ has_log: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM public.daily_logs
         WHERE task_id = $1 AND is_extra = false
       ) AS has_log`,
      [taskId]
    ),
  ]);

  return NextResponse.json({
    project: pRes.rows[0] ?? null,
    task,
    page: pgRes.rows[0] ?? null,
    assignees: aRes.rows.map((r) => r.user_id),
    deliverables: dRes.rows,
    logs: logRes.rows,
    comments: commRes.rows,
    hasAnyLog: Boolean(hasLogRes.rows[0]?.has_log),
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

  const normalizedPatch: Record<string, unknown> = { ...body };
  if ("start_date" in body || "due_date" in body) {
    let nextStart: string | null = existing.start_date ?? null;
    let nextDue: string | null = existing.due_date ?? null;

    if ("start_date" in body) {
      const startRes = normalizeOptionalISODate(body.start_date);
      if (!startRes.ok) {
        return NextResponse.json({ error: startRes.error }, { status: 400 });
      }
      nextStart = startRes.value;
      normalizedPatch.start_date = startRes.value;
    }

    if ("due_date" in body) {
      const dueRes = normalizeOptionalISODate(body.due_date);
      if (!dueRes.ok) {
        return NextResponse.json({ error: dueRes.error }, { status: 400 });
      }
      nextDue = dueRes.value;
      normalizedPatch.due_date = dueRes.value;
    }

    const nextStatus =
      typeof body.status === "string" ? body.status : existing.status;

    const dateCheck = validateScheduleDates({
      startDate: nextStart,
      dueDate: nextDue,
      todayISO: getTodayISO(),
      forbidPastDue:
        nextStatus !== "completada" &&
        "due_date" in body &&
        Boolean(nextDue && nextDue !== existing.due_date),
    });
    if (!dateCheck.ok) {
      return NextResponse.json({ error: dateCheck.error }, { status: 400 });
    }
  }

  if (
    "status" in body &&
    (typeof body.status !== "string" ||
      !(TASK_KANBAN_COLUMNS as string[]).includes(body.status))
  ) {
    return NextResponse.json({ error: "Estado de tarea inválido." }, { status: 400 });
  }

  if (
    "position" in body &&
    (typeof body.position !== "number" || !Number.isFinite(body.position))
  ) {
    return NextResponse.json({ error: "Posición de tarea inválida." }, { status: 400 });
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
    "position",
  ];
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const key of allowed) {
    if (key in normalizedPatch) {
      let val = normalizedPatch[key];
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
