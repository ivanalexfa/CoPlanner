import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ logId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { logId } = await context.params;
  const existingRes = await query("SELECT * FROM public.daily_logs WHERE id = $1", [
    logId,
  ]);
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json({ error: "Entrada no encontrada." }, { status: 404 });
  }

  if (existing.user_id !== auth.user.id && auth.user.system_role !== "admin") {
    return NextResponse.json({ error: "Sin permiso para editar." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    outcome?: string;
    reason?: string;
    blocker_category?: string;
    notes?: string;
    evidence_links?: unknown[];
    evidence_files?: unknown[];
  };

  try {
    const res = await query(
      `UPDATE public.daily_logs
       SET outcome = COALESCE($1, outcome),
           reason = COALESCE($2, reason),
           blocker_category = COALESCE($3, blocker_category),
           notes = COALESCE($4, notes),
           evidence_links = COALESCE($5::jsonb, evidence_links),
           evidence_files = COALESCE($6::jsonb, evidence_files)
       WHERE id = $7
       RETURNING *`,
      [
        body.outcome ?? null,
        body.reason ?? null,
        body.blocker_category ?? null,
        body.notes ?? null,
        body.evidence_links ? JSON.stringify(body.evidence_links) : null,
        body.evidence_files ? JSON.stringify(body.evidence_files) : null,
        logId,
      ]
    );

    publishEvent({
      channel: "project",
      eventType: "UPDATE",
      projectId: existing.project_id,
    });
    return NextResponse.json({ log: res.rows[0] });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo actualizar la bitácora." },
      { status: 400 }
    );
  }
}
