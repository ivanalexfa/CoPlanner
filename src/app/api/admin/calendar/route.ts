import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const [
    projectsRes,
    projectMembersRes,
    tasksRes,
    assigneesRes,
    deliverablesRes,
    eventsRes,
    dailyLogsRes,
    dailyLogCommentsRes,
  ] = await Promise.all([
    query(
      `SELECT id, title, description, client_name, phase, platform, activity, status_note,
              status, importance, start_date, due_date
       FROM public.projects
       WHERE due_date IS NOT NULL OR start_date IS NOT NULL
       ORDER BY COALESCE(due_date, start_date) ASC`
    ),
    query("SELECT project_id, user_id FROM public.project_members"),
    query(
      `SELECT t.id, t.project_id, t.title, t.description, t.status, t.importance,
              t.start_date, t.due_date, t.reviewer_id, t.observations,
              p.title AS project_title, p.client_name AS project_client
       FROM public.tasks t
       JOIN public.projects p ON p.id = t.project_id
       WHERE t.due_date IS NOT NULL OR t.start_date IS NOT NULL
       ORDER BY COALESCE(t.due_date, t.start_date) ASC`
    ),
    query("SELECT task_id, user_id FROM public.task_assignees"),
    query(
      `SELECT id, task_id, project_id, title, target_date, importance, assignee_id, status
       FROM public.deliverables
       ORDER BY target_date ASC`
    ),
    query(
      `SELECT * FROM public.calendar_events
       ORDER BY start_date ASC, event_time ASC, created_at ASC`
    ),
    query(
      `SELECT l.*,
              p.title AS project_title,
              p.client_name AS project_client,
              t.title AS task_title,
              d.title AS deliverable_title
       FROM public.daily_logs l
       LEFT JOIN public.projects p ON p.id = l.project_id
       LEFT JOIN public.tasks t ON t.id = l.task_id
       LEFT JOIN public.deliverables d ON d.id = l.deliverable_id
       ORDER BY l.log_date DESC, l.updated_at DESC`
    ),
    query(
      `SELECT * FROM public.daily_log_comments
       ORDER BY created_at ASC`
    ),
  ]);

  return NextResponse.json({
    projects: projectsRes.rows,
    projectMembers: projectMembersRes.rows,
    tasks: tasksRes.rows,
    taskAssignees: assigneesRes.rows,
    deliverables: deliverablesRes.rows,
    events: eventsRes.rows,
    dailyLogs: dailyLogsRes.rows,
    dailyLogComments: dailyLogCommentsRes.rows,
  });
}
