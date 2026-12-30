import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessDeliverable, canAccessTask, isProjectMember, requireUser } from "@/lib/auth";
import { canSubmitDailyLogForDate, shouldAutoCompleteTaskFromLog } from "@/lib/domain";
import { dailyLogSchema } from "@/lib/schemas";
import { publishEvent } from "@/lib/realtime";
import { getTodayISO } from "@/lib/utils";

export async function GET(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const user = auth.user;

  const { searchParams } = new URL(request.url);
  const date = searchParams.get("date");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "Fecha inválida." }, { status: 400 });
  }

  const [delivRes, assignedTasksRes, allTasksRes, logRes, commRes] =
    await Promise.all([
      query(
        `SELECT * FROM public.deliverables
         WHERE assignee_id = $1 OR (assignee_id IS NULL AND created_by = $1)
         ORDER BY target_date ASC`,
        [user.id]
      ),
      query(
        `SELECT t.*
         FROM public.tasks t
         JOIN public.task_assignees ta ON ta.task_id = t.id
         WHERE ta.user_id = $1
         ORDER BY t.due_date ASC NULLS LAST`,
        [user.id]
      ),
      user.system_role === "admin"
        ? query("SELECT id, project_id, title FROM public.tasks")
        : query(
            `SELECT t.id, t.project_id, t.title
             FROM public.tasks t
             WHERE t.reviewer_id = $1
                OR EXISTS (
                  SELECT 1 FROM public.task_assignees ta
                  WHERE ta.task_id = t.id AND ta.user_id = $1
                )
                OR EXISTS (
                  SELECT 1 FROM public.daily_logs l
                  WHERE l.task_id = t.id AND l.user_id = $1
                )`,
            [user.id]
          ),
      query(
        `SELECT * FROM public.daily_logs
         WHERE user_id = $1
         ORDER BY log_date DESC`,
        [user.id]
      ),
      query(
        `SELECT c.*
         FROM public.daily_log_comments c
         JOIN public.daily_logs l ON l.id = c.daily_log_id
         WHERE l.user_id = $1
         ORDER BY c.created_at ASC`,
        [user.id]
      ),
    ]);

  return NextResponse.json({
    deliverables: delivRes.rows,
    assignedTasks: assignedTasksRes.rows,
    allTasks: allTasksRes.rows,
    logs: logRes.rows,
    comments: commRes.rows,
  });
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const body = await request.json().catch(() => ({}));
  const parsed = dailyLogSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Datos inválidos." },
      { status: 400 }
    );
  }

  const dateCheck = canSubmitDailyLogForDate(
    parsed.data.log_date,
    parsed.data.outcome,
    getTodayISO()
  );
  if (!dateCheck.ok) {
    return NextResponse.json({ error: dateCheck.error }, { status: 400 });
  }

  const evidenceFiles = Array.isArray(body?.evidence_files)
    ? body.evidence_files
    : [];

  if (parsed.data.is_extra) {
    if (
      parsed.data.project_id &&
      !(await isProjectMember(auth.user, parsed.data.project_id))
    ) {
      return NextResponse.json(
        { error: "Sin acceso a este proyecto." },
        { status: 403 }
      );
    }

    try {
      const res = await query(
        `INSERT INTO public.daily_logs
           (project_id, task_id, deliverable_id, user_id, log_date, outcome, reason, blocker_category, notes, evidence_links, evidence_files, is_extra, extra_task_title, affected_file)
         VALUES ($1, NULL, NULL, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, true, $10, $11)
         RETURNING *`,
        [
          parsed.data.project_id ?? null,
          auth.user.id,
          parsed.data.log_date,
          parsed.data.outcome,
          parsed.data.reason,
          parsed.data.blocker_category,
          parsed.data.notes,
          JSON.stringify(parsed.data.evidence_links),
          JSON.stringify(evidenceFiles),
          parsed.data.extra_task_title.trim(),
          parsed.data.affected_file.trim(),
        ]
      );

      publishEvent({
        channel: "project",
        eventType: "INSERT",
        projectId: parsed.data.project_id ?? undefined,
      });
      return NextResponse.json({ log: res.rows[0] }, { status: 201 });
    } catch (err) {
      return NextResponse.json(
        { error: (err as Error).message || "No se pudo guardar la bitácora extra." },
        { status: 400 }
      );
    }
  }

  const projectId = parsed.data.project_id as string;
  const taskId = parsed.data.task_id as string;

  if (!(await isProjectMember(auth.user, projectId))) {
    return NextResponse.json({ error: "Sin acceso a este proyecto." }, { status: 403 });
  }

  if (auth.user.system_role !== "admin") {
    const taskRes = await query<{ id: string; project_id: string }>(
      "SELECT id, project_id FROM public.tasks WHERE id = $1 LIMIT 1",
      [taskId]
    );
    const task = taskRes.rows[0];
    if (!task || task.project_id !== projectId) {
      return NextResponse.json({ error: "Tarea no válida." }, { status: 400 });
    }
    if (!(await canAccessTask(auth.user, taskId))) {
      return NextResponse.json(
        { error: "Solo puedes reportar en tareas asignadas a ti." },
        { status: 403 }
      );
    }
    if (parsed.data.deliverable_id) {
      const delivRes = await query<{
        task_id: string;
        project_id: string;
        assignee_id: string | null;
        created_by: string;
      }>(
        "SELECT task_id, project_id, assignee_id, created_by FROM public.deliverables WHERE id = $1 LIMIT 1",
        [parsed.data.deliverable_id]
      );
      const deliv = delivRes.rows[0];
      if (
        !deliv ||
        deliv.task_id !== taskId ||
        deliv.project_id !== projectId
      ) {
        return NextResponse.json({ error: "Entregable no válido." }, { status: 400 });
      }
      if (!(await canAccessDeliverable(auth.user, deliv))) {
        return NextResponse.json(
          { error: "Solo puedes reportar en entregables asignados a ti." },
          { status: 403 }
        );
      }
    }
  }

  try {
    const res = await query(
      `INSERT INTO public.daily_logs
         (project_id, task_id, deliverable_id, user_id, log_date, outcome, reason, blocker_category, notes, evidence_links, evidence_files, is_extra, extra_task_title, affected_file)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, false, '', '')
       RETURNING *`,
      [
        projectId,
        taskId,
        parsed.data.deliverable_id,
        auth.user.id,
        parsed.data.log_date,
        parsed.data.outcome,
        parsed.data.reason,
        parsed.data.blocker_category,
        parsed.data.notes,
        JSON.stringify(parsed.data.evidence_links),
        JSON.stringify(evidenceFiles),
      ]
    );

    const createdLog = res.rows[0];
    const taskAutoCompleted = shouldAutoCompleteTaskFromLog({
      isExtra: false,
      taskId,
      evidenceFiles: createdLog.evidence_files,
      evidenceLinks: createdLog.evidence_links,
    });

    if (taskAutoCompleted) {
      if (createdLog.deliverable_id) {
        await query(
          `UPDATE public.deliverables
           SET status = 'cumplido', updated_at = now()
           WHERE id = $1 AND status <> 'cumplido'`,
          [createdLog.deliverable_id]
        );
      }
      await query(
        `UPDATE public.tasks
         SET status = 'completada', updated_at = now()
         WHERE id = $1 AND status <> 'completada'`,
        [taskId]
      );
    }

    publishEvent({
      channel: "project",
      eventType: "INSERT",
      projectId,
    });
    return NextResponse.json({ log: createdLog, taskAutoCompleted }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo guardar la bitácora." },
      { status: 400 }
    );
  }
}
