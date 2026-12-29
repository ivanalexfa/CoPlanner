import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import {
  DEFAULT_NEW_TASK_STATUS,
  normalizeOptionalISODate,
  TASK_KANBAN_COLUMNS,
  validateScheduleDates,
} from "@/lib/domain";
import { notifyTaskAssignment } from "@/lib/notifications";
import { publishEvent } from "@/lib/realtime";
import { getTodayISO } from "@/lib/utils";

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { projectId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    description?: string;
    status?: string;
    importance?: string;
    start_date?: string | null;
    due_date?: string | null;
    reviewer_id?: string | null;
    observations?: string;
    assignee_ids?: string[];
  };

  const status =
    typeof body.status === "string" &&
    (TASK_KANBAN_COLUMNS as string[]).includes(body.status)
      ? body.status
      : DEFAULT_NEW_TASK_STATUS;

  const title = (body.title || "").trim();
  if (!title) {
    return NextResponse.json({ error: "El título es obligatorio." }, { status: 400 });
  }

  const startRes = normalizeOptionalISODate(body.start_date);
  if (!startRes.ok) {
    return NextResponse.json({ error: startRes.error }, { status: 400 });
  }
  const dueRes = normalizeOptionalISODate(body.due_date);
  if (!dueRes.ok) {
    return NextResponse.json({ error: dueRes.error }, { status: 400 });
  }
  const dateCheck = validateScheduleDates({
    startDate: startRes.value,
    dueDate: dueRes.value,
    todayISO: getTodayISO(),
    forbidPastDue: true,
  });
  if (!dateCheck.ok) {
    return NextResponse.json({ error: dateCheck.error }, { status: 400 });
  }

  const projRes = await query<{ id: string; page_id: string; title: string }>(
    "SELECT id, page_id, title FROM public.projects WHERE id = $1",
    [projectId]
  );
  const project = projRes.rows[0];
  if (!project) {
    return NextResponse.json({ error: "Proyecto no encontrado." }, { status: 404 });
  }

  const task = await withTransaction(async (client) => {
    const pgRes = await client.query<{ id: string }>(
      `INSERT INTO public.pages (parent_page_id, scope, project_id, entity_type, title, icon, blocks, owner_id, updated_by)
       VALUES ($1, 'project', $2, 'task', $3, 'task_alt', '[]'::jsonb, $4, $4)
       RETURNING id`,
      [project.page_id, projectId, title, auth.user.id]
    );

    const posRes = await client.query<{ next_pos: number }>(
      "SELECT coalesce(max(position), 0) + 1000 AS next_pos FROM public.tasks WHERE project_id = $1",
      [projectId]
    );

    const taskRes = await client.query(
      `INSERT INTO public.tasks (project_id, page_id, title, description, status, importance, start_date, due_date, reviewer_id, observations, created_by, position)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        projectId,
        pgRes.rows[0].id,
        title,
        (body.description || "").trim(),
        status,
        body.importance || "media",
        startRes.value,
        dueRes.value,
        body.reviewer_id || null,
        (body.observations || "").trim(),
        auth.user.id,
        posRes.rows[0].next_pos,
      ]
    );
    const created = taskRes.rows[0];

    const assignees = Array.isArray(body.assignee_ids) ? body.assignee_ids : [];
    for (const uid of assignees) {
      await client.query(
        `INSERT INTO public.project_members (project_id, user_id, assigned_by)
         VALUES ($1, $2, $3)
         ON CONFLICT (project_id, user_id) DO NOTHING`,
        [projectId, uid, auth.user.id]
      );
      await client.query(
        `INSERT INTO public.task_assignees (task_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (task_id, user_id) DO NOTHING`,
        [created.id, uid]
      );
    }

    return created;
  });

  const assignees = Array.isArray(body.assignee_ids) ? body.assignee_ids : [];
  for (const uid of assignees) {
    if (uid !== auth.user.id) {
      await notifyTaskAssignment(uid, task.title, project.title, projectId, task.id);
    }
  }

  publishEvent({ channel: "project", eventType: "INSERT", projectId });
  return NextResponse.json({ task }, { status: 201 });
}
