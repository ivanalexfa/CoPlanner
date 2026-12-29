import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { notifyLogComment } from "@/lib/notifications";
import { publishEvent } from "@/lib/realtime";

export async function POST(
  request: Request,
  context: { params: Promise<{ logId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { logId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    body?: string;
    itemTitle?: string;
  };
  const text = (body.body || "").trim();
  if (!text) {
    return NextResponse.json({ error: "Escribe un comentario." }, { status: 400 });
  }

  const logRes = await query<{
    id: string;
    project_id: string | null;
    user_id: string;
    is_extra: boolean;
    extra_task_title: string;
    log_date: string;
  }>(
    `SELECT id, project_id, user_id, is_extra, extra_task_title,
            TO_CHAR(log_date, 'YYYY-MM-DD') AS log_date
     FROM public.daily_logs
     WHERE id = $1`,
    [logId]
  );
  const log = logRes.rows[0];
  if (!log) {
    return NextResponse.json({ error: "Bitácora no encontrada." }, { status: 404 });
  }

  const res = await query(
    `INSERT INTO public.daily_log_comments (daily_log_id, author_id, body)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [logId, auth.user.id, text]
  );

  if (log.user_id !== auth.user.id) {
    await notifyLogComment(
      log.user_id,
      body.itemTitle || (log.is_extra ? log.extra_task_title : "tarea/entregable"),
      auth.user.full_name || "Administrador",
      log.project_id,
      log.log_date
    );
  }

  publishEvent({
    channel: "project",
    eventType: "INSERT",
    projectId: log.project_id ?? undefined,
  });
  return NextResponse.json({ comment: res.rows[0] }, { status: 201 });
}
