import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { canAccessDeliverable, requireUser } from "@/lib/auth";
import { canDeleteDeliverable, canEditDeliverableDeadline, isValidISODate } from "@/lib/domain";
import { publishEvent } from "@/lib/realtime";
import { getTodayISO } from "@/lib/utils";
import type { Deliverable } from "@/types/database";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ deliverableId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { deliverableId } = await context.params;
  const existingRes = await query<Deliverable>(
    "SELECT * FROM public.deliverables WHERE id = $1",
    [deliverableId]
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json({ error: "Entregable no encontrado." }, { status: 404 });
  }
  if (!(await canAccessDeliverable(auth.user, existing))) {
    return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if ("target_date" in body) {
    const allowed = canEditDeliverableDeadline(
      auth.user.system_role,
      auth.user.id,
      existing
    );
    if (!allowed) {
      return NextResponse.json(
        {
          error:
            "No puedes reprogramar la fecha objetivo de un entregable asignado por administración.",
        },
        { status: 403 }
      );
    }

    const nextDate = typeof body.target_date === "string" ? body.target_date.trim() : "";
    if (!isValidISODate(nextDate)) {
      return NextResponse.json(
        { error: "La fecha objetivo no es válida (usa YYYY-MM-DD)." },
        { status: 400 }
      );
    }
    if (
      nextDate !== existing.target_date &&
      existing.status !== "cumplido" &&
      nextDate < getTodayISO()
    ) {
      return NextResponse.json(
        { error: "La fecha objetivo del entregable no puede ser anterior al día de hoy." },
        { status: 400 }
      );
    }
    body.target_date = nextDate;
  }

  const allowedKeys = ["title", "description", "target_date", "importance", "status"];
  const sets: string[] = [];
  const params: unknown[] = [];
  for (const key of allowedKeys) {
    if (key in body) {
      params.push(body[key]);
      sets.push(`${key} = $${params.length}`);
    }
  }
  if (sets.length === 0) {
    return NextResponse.json({ deliverable: existing });
  }

  params.push(deliverableId);
  const res = await query(
    `UPDATE public.deliverables SET ${sets.join(", ")} WHERE id = $${params.length} RETURNING *`,
    params
  );

  if ("status" in body) {
    const countsRes = await query<{ total: string; done: string }>(
      `SELECT
         count(*)::text AS total,
         count(*) FILTER (WHERE status = 'cumplido')::text AS done
       FROM public.deliverables
       WHERE task_id = $1`,
      [existing.task_id]
    );
    const total = Number(countsRes.rows[0]?.total ?? 0);
    const done = Number(countsRes.rows[0]?.done ?? 0);
    if (total > 0 && done === total) {
      await query(
        "UPDATE public.tasks SET status = 'completada' WHERE id = $1",
        [existing.task_id]
      );
    }
  }

  publishEvent({
    channel: "project",
    eventType: "UPDATE",
    projectId: existing.project_id,
  });
  return NextResponse.json({ deliverable: res.rows[0] });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ deliverableId: string }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { deliverableId } = await context.params;
  const existingRes = await query<Deliverable>(
    "SELECT * FROM public.deliverables WHERE id = $1",
    [deliverableId]
  );
  const existing = existingRes.rows[0];
  if (!existing) {
    return NextResponse.json({ error: "Entregable no encontrado." }, { status: 404 });
  }
  if (!(await canAccessDeliverable(auth.user, existing))) {
    return NextResponse.json({ error: "Sin acceso." }, { status: 403 });
  }

  if (!canDeleteDeliverable(auth.user.system_role, auth.user.id, existing)) {
    return NextResponse.json(
      {
        error:
          "No puedes eliminar un entregable asignado o bloqueado por administración.",
      },
      { status: 403 }
    );
  }

  await query("DELETE FROM public.deliverables WHERE id = $1", [deliverableId]);
  publishEvent({
    channel: "project",
    eventType: "DELETE",
    projectId: existing.project_id,
  });
  return NextResponse.json({ ok: true });
}
