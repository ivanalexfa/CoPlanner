import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { isProjectMember, requireUser } from "@/lib/auth";
import { notifyDeliverableAssignment } from "@/lib/notifications";
import { publishEvent } from "@/lib/realtime";

export async function POST(
  request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { taskId } = await context.params;
  const tRes = await query<{ id: string; project_id: string }>(
    "SELECT id, project_id FROM public.tasks WHERE id = $1",
    [taskId]
  );
  const task = tRes.rows[0];
  if (!task) {
    return NextResponse.json({ error: "Tarea no encontrada." }, { status: 404 });
  }
  if (!(await isProjectMember(auth.user, task.project_id))) {
    return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  }

  const isAdmin = auth.user.system_role === "admin";
  if (!isAdmin) {
    const assigned = await query(
      "SELECT 1 FROM public.task_assignees WHERE task_id = $1 AND user_id = $2 LIMIT 1",
      [taskId, auth.user.id]
    );
    if ((assigned.rowCount ?? 0) === 0) {
      return NextResponse.json(
        { error: "Solo puedes desglosar entregables en tareas asignadas a ti." },
        { status: 403 }
      );
    }
  }

  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    description?: string;
    target_date?: string;
    importance?: string;
    assignee_id?: string | null;
  };

  const title = (body.title || "").trim();
  if (!title || !body.target_date) {
    return NextResponse.json(
      { error: "Título y fecha objetivo son obligatorios." },
      { status: 400 }
    );
  }

  const assigneeId = isAdmin ? body.assignee_id || auth.user.id : auth.user.id;
  const res = await query(
    `INSERT INTO public.deliverables
       (task_id, project_id, title, description, target_date, importance, assignee_id, is_deadline_locked, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [
      taskId,
      task.project_id,
      title,
      (body.description || "").trim(),
      body.target_date,
      body.importance || "media",
      assigneeId,
      isAdmin,
      auth.user.id,
    ]
  );

  const created = res.rows[0];
  if (assigneeId && assigneeId !== auth.user.id) {
    await notifyDeliverableAssignment(assigneeId, created.title, created.target_date);
  }

  publishEvent({
    channel: "project",
    eventType: "INSERT",
    projectId: task.project_id,
  });
  return NextResponse.json({ deliverable: created }, { status: 201 });
}
