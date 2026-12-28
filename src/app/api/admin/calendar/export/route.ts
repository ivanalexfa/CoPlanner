import { NextResponse } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { PUBLIC_PROFILE_COLUMNS, requireAdmin } from "@/lib/auth";
import {
  buildCalendarExcelBuffer,
  getInclusiveDayCount,
  type ExportDailyLogRecord,
  type ExportDeliverableRecord,
  type ExportProjectMemberRecord,
  type ExportProjectRecord,
  type ExportTaskRecord,
} from "@/lib/excel-calendar-export";
import type { CalendarEvent, DailyLogComment, Profile } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

const exportQuerySchema = z.object({
  startDate: z.string().regex(isoDateRegex, "Fecha de inicio inválida (YYYY-MM-DD)."),
  endDate: z.string().regex(isoDateRegex, "Fecha de fin inválida (YYYY-MM-DD)."),
  scope: z.enum(["full", "schedule", "performance"]).default("full"),
  department: z.string().trim().max(120).optional(),
  projectId: z.string().uuid("Proyecto inválido.").optional(),
  includeCompleted: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v !== "false"),
});

function defaultMonthBounds(): { startDate: string; endDate: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const start = new Date(y, m, 1);
  const end = new Date(y, m + 1, 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { startDate: fmt(start), endDate: fmt(end) };
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { searchParams } = new URL(request.url);
  const defaults = defaultMonthBounds();

  const parsed = exportQuerySchema.safeParse({
    startDate: searchParams.get("startDate") || defaults.startDate,
    endDate: searchParams.get("endDate") || defaults.endDate,
    scope: searchParams.get("scope") || "full",
    department: searchParams.get("department") || undefined,
    projectId: searchParams.get("projectId") || undefined,
    includeCompleted: searchParams.get("includeCompleted") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Parámetros de exportación inválidos." },
      { status: 400 }
    );
  }

  const { startDate, endDate, scope, department, projectId, includeCompleted } = parsed.data;
  if (endDate < startDate) {
    return NextResponse.json(
      { error: "La fecha final no puede ser anterior a la fecha inicial." },
      { status: 400 }
    );
  }

  const dayCount = getInclusiveDayCount(startDate, endDate);
  if (dayCount <= 0 || dayCount > 366) {
    return NextResponse.json(
      { error: "El rango máximo permitido para exportar es de 366 días." },
      { status: 400 }
    );
  }

  try {
    const [
      profilesRes,
      projectsRes,
      projectMembersRes,
      tasksRes,
      assigneesRes,
      deliverablesRes,
      eventsRes,
      dailyLogsRes,
      dailyLogCommentsRes,
    ] = await Promise.all([
      query<Profile>(
        `SELECT ${PUBLIC_PROFILE_COLUMNS} FROM public.profiles ORDER BY full_name ASC`
      ),
      query<ExportProjectRecord>(
        `SELECT id, title, description, client_name, phase, platform, activity, status_note,
                status, importance, start_date, due_date
         FROM public.projects
         WHERE due_date IS NOT NULL OR start_date IS NOT NULL
         ORDER BY COALESCE(due_date, start_date) ASC`
      ),
      query<ExportProjectMemberRecord>(
        `SELECT pm.project_id,
                pm.user_id,
                COALESCE(NULLIF(pm.custom_role_label, ''), pr.name, '') AS role_name
         FROM public.project_members pm
         LEFT JOIN public.project_roles pr ON pr.id = pm.role_id`
      ),
      query<ExportTaskRecord>(
        `SELECT t.id, t.project_id, t.title, t.description, t.status, t.importance,
                t.start_date, t.due_date, t.reviewer_id, t.observations,
                p.title AS project_title,
                p.client_name AS project_client,
                p.phase AS project_phase,
                p.platform AS project_platform
         FROM public.tasks t
         JOIN public.projects p ON p.id = t.project_id
         WHERE t.due_date IS NOT NULL OR t.start_date IS NOT NULL
         ORDER BY COALESCE(t.due_date, t.start_date) ASC`
      ),
      query<{ task_id: string; user_id: string }>(
        "SELECT task_id, user_id FROM public.task_assignees"
      ),
      query<ExportDeliverableRecord>(
        `SELECT id, task_id, project_id, title, target_date, importance, assignee_id, status
         FROM public.deliverables
         ORDER BY target_date ASC`
      ),
      query<CalendarEvent>(
        `SELECT * FROM public.calendar_events
         ORDER BY start_date ASC, event_time ASC, created_at ASC`
      ),
      query<ExportDailyLogRecord>(
        `SELECT l.id, l.project_id, l.task_id, l.deliverable_id, l.user_id, l.log_date,
                l.outcome, l.reason, l.blocker_category, l.notes,
                l.is_extra, l.extra_task_title, l.affected_file,
                p.title AS project_title,
                p.client_name AS project_client,
                t.title AS task_title,
                d.title AS deliverable_title
         FROM public.daily_logs l
         LEFT JOIN public.projects p ON p.id = l.project_id
         LEFT JOIN public.tasks t ON t.id = l.task_id
         LEFT JOIN public.deliverables d ON d.id = l.deliverable_id
         WHERE l.log_date >= $1 AND l.log_date <= $2
         ORDER BY l.log_date DESC, l.updated_at DESC`,
        [startDate, endDate]
      ),
      query<DailyLogComment>(
        `SELECT c.*
         FROM public.daily_log_comments c
         JOIN public.daily_logs l ON l.id = c.daily_log_id
         WHERE l.log_date >= $1 AND l.log_date <= $2
         ORDER BY c.created_at ASC`,
        [startDate, endDate]
      ),
    ]);

    const projectTitle = projectId
      ? projectsRes.rows.find((p) => p.id === projectId)?.title
      : undefined;

    const buffer = await buildCalendarExcelBuffer({
      startDate,
      endDate,
      scope,
      generatedBy: auth.user.full_name || auth.user.email,
      filters: {
        department: department || undefined,
        projectId: projectId || undefined,
        projectTitle,
        includeCompleted,
      },
      profiles: profilesRes.rows,
      projects: projectsRes.rows,
      projectMembers: projectMembersRes.rows,
      tasks: tasksRes.rows,
      taskAssignees: assigneesRes.rows,
      deliverables: deliverablesRes.rows,
      events: eventsRes.rows,
      dailyLogs: dailyLogsRes.rows,
      dailyLogComments: dailyLogCommentsRes.rows,
    });

    const filename = `CoPlanner_Calendario_${startDate}_a_${endDate}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[calendar-export] Error generando Excel:", err);
    return NextResponse.json(
      { error: "No se pudo generar el archivo de Excel." },
      { status: 500 }
    );
  }
}
