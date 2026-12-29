import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";

function todayLocalISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function GET(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const user = auth.user;
  const { searchParams } = new URL(request.url);
  const today = searchParams.get("today") || todayLocalISO();

  const [notifRes, delivRes, taskRes, logRes] = await Promise.all([
    query(
      `SELECT * FROM public.notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [user.id]
    ),
    query<{ id: string }>(
      `SELECT id FROM public.deliverables
       WHERE assignee_id = $1 AND target_date = $2 AND status <> 'cumplido'`,
      [user.id, today]
    ),
    query<{ id: string }>(
      `SELECT t.id
       FROM public.tasks t
       JOIN public.task_assignees ta ON ta.task_id = t.id
       WHERE ta.user_id = $1 AND t.due_date = $2 AND t.status <> 'completada'`,
      [user.id, today]
    ),
    query<{ deliverable_id: string | null; task_id: string }>(
      `SELECT deliverable_id, task_id FROM public.daily_logs
       WHERE user_id = $1 AND log_date = $2`,
      [user.id, today]
    ),
  ]);

  const loggedDelivSet = new Set(
    logRes.rows.filter((l) => l.deliverable_id !== null).map((l) => l.deliverable_id)
  );
  const loggedTaskSet = new Set(
    logRes.rows.filter((l) => l.deliverable_id === null).map((l) => l.task_id)
  );
  const pendingToday =
    delivRes.rows.filter((d) => !loggedDelivSet.has(d.id)).length +
    taskRes.rows.filter((t) => !loggedTaskSet.has(t.id)).length;

  return NextResponse.json({
    notifications: notifRes.rows,
    pendingToday,
  });
}

export async function PATCH(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { id?: string };
  const notifId = typeof body?.id === "string" ? body.id.trim() : "";

  if (notifId) {
    await query(
      `UPDATE public.notifications SET is_read = true
       WHERE id = $1 AND user_id = $2`,
      [notifId, auth.user.id]
    );
  } else {
    await query(
      `UPDATE public.notifications SET is_read = true
       WHERE user_id = $1 AND is_read = false`,
      [auth.user.id]
    );
  }
  return NextResponse.json({ ok: true });
}
