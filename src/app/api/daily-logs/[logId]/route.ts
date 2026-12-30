import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { isProjectMember, requireUser } from "@/lib/auth";
import { shouldAutoCompleteTaskFromLog } from "@/lib/domain";
import { evidenceLinkSchema } from "@/lib/schemas";
import { publishEvent } from "@/lib/realtime";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    project_id?: string | null;
    outcome?: string;
    reason?: string;
    blocker_category?: string;
    notes?: string;
    evidence_links?: unknown[];
    evidence_files?: unknown[];
    extra_task_title?: string;
    affected_file?: string;
  };

  let shouldUpdateProject = false;
  let nextProjectId: string | null = null;
  let nextExtraTitle: string | null = null;
  let nextAffectedFile: string | null = null;

  if (existing.is_extra) {
    if ("project_id" in body) {
      const rawProjectId =
        typeof body.project_id === "string" ? body.project_id.trim() : "";
      if (!rawProjectId) {
        shouldUpdateProject = true;
        nextProjectId = null;
      } else {
        if (!UUID_RE.test(rawProjectId)) {
          return NextResponse.json(
            { error: "Identificador de proyecto inválido." },
            { status: 400 }
          );
        }
        const projectRes = await query<{ id: string }>(
          "SELECT id FROM public.projects WHERE id = $1 LIMIT 1",
          [rawProjectId]
        );
        if (!projectRes.rows[0]) {
          return NextResponse.json(
            { error: "El proyecto seleccionado no existe." },
            { status: 404 }
          );
        }
        if (!(await isProjectMember(auth.user, rawProjectId))) {
          return NextResponse.json(
            { error: "Sin acceso a este proyecto." },
            { status: 403 }
          );
        }
        shouldUpdateProject = true;
        nextProjectId = rawProjectId;
      }
    }

    if (typeof body.extra_task_title === "string") {
      const trimmed = body.extra_task_title.trim();
      if (trimmed.length < 2) {
        return NextResponse.json(
          { error: "Describe la tarea o actividad realizada." },
          { status: 400 }
        );
      }
      nextExtraTitle = trimmed;
    }
    if (typeof body.affected_file === "string") {
      nextAffectedFile = body.affected_file.trim();
    }
  }

  let validatedLinks: unknown[] | null = null;
  if (Array.isArray(body.evidence_links)) {
    const parsedLinks = evidenceLinkSchema.array().safeParse(body.evidence_links);
    if (!parsedLinks.success) {
      return NextResponse.json(
        { error: parsedLinks.error.issues[0]?.message || "Enlace de evidencia inválido." },
        { status: 400 }
      );
    }
    validatedLinks = parsedLinks.data;
  }

  try {
    const res = await query(
      `UPDATE public.daily_logs
       SET outcome = COALESCE($1, outcome),
           reason = COALESCE($2, reason),
           blocker_category = COALESCE($3, blocker_category),
           notes = COALESCE($4, notes),
           evidence_links = COALESCE($5::jsonb, evidence_links),
           evidence_files = COALESCE($6::jsonb, evidence_files),
           extra_task_title = COALESCE($7, extra_task_title),
           affected_file = COALESCE($8, affected_file),
           project_id = CASE WHEN $9::boolean THEN $10::uuid ELSE project_id END
       WHERE id = $11
       RETURNING *`,
      [
        body.outcome ?? null,
        body.reason ?? null,
        body.blocker_category ?? null,
        body.notes ?? null,
        validatedLinks ? JSON.stringify(validatedLinks) : null,
        body.evidence_files ? JSON.stringify(body.evidence_files) : null,
        nextExtraTitle,
        nextAffectedFile,
        shouldUpdateProject,
        nextProjectId,
        logId,
      ]
    );

    const updated = res.rows[0];
    const taskAutoCompleted = Boolean(
      updated &&
        shouldAutoCompleteTaskFromLog({
          isExtra: updated.is_extra,
          taskId: updated.task_id,
          evidenceFiles: updated.evidence_files,
          evidenceLinks: updated.evidence_links,
        })
    );

    if (taskAutoCompleted) {
      if (updated.deliverable_id) {
        await query(
          `UPDATE public.deliverables
           SET status = 'cumplido', updated_at = now()
           WHERE id = $1 AND status <> 'cumplido'`,
          [updated.deliverable_id]
        );
      }
      await query(
        `UPDATE public.tasks
         SET status = 'completada', updated_at = now()
         WHERE id = $1 AND status <> 'completada'`,
        [updated.task_id]
      );
    }

    publishEvent({
      channel: "project",
      eventType: "UPDATE",
      projectId: existing.project_id ?? undefined,
    });
    if (
      updated?.project_id &&
      updated.project_id !== existing.project_id
    ) {
      publishEvent({
        channel: "project",
        eventType: "UPDATE",
        projectId: updated.project_id,
      });
    }
    return NextResponse.json({ log: updated, taskAutoCompleted });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo actualizar la bitácora." },
      { status: 400 }
    );
  }
}
