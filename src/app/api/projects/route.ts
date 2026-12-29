import { NextResponse } from "next/server";
import { query, withTransaction } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { normalizeOptionalISODate, validateScheduleDates } from "@/lib/domain";
import { notifyProjectAssignment } from "@/lib/notifications";
import { publishEvent } from "@/lib/realtime";
import { getTodayISO } from "@/lib/utils";

export async function GET() {
  const auth = await requireUser();
  if (auth.response) return auth.response;
  const user = auth.user;
  const isAdmin = user.system_role === "admin";

  const [projRes, memRes, rolesRes, taskRes, delivRes] = await Promise.all([
    isAdmin
      ? query("SELECT * FROM public.projects ORDER BY updated_at DESC")
      : query(
          `SELECT p.*
           FROM public.projects p
           JOIN public.project_members pm ON pm.project_id = p.id
           WHERE pm.user_id = $1
           ORDER BY p.updated_at DESC`,
          [user.id]
        ),
    isAdmin
      ? query("SELECT * FROM public.project_members")
      : query(
          `SELECT pm.*
           FROM public.project_members pm
           WHERE pm.project_id IN (
             SELECT project_id FROM public.project_members WHERE user_id = $1
           )`,
          [user.id]
        ),
    query("SELECT * FROM public.project_roles ORDER BY name ASC"),
    isAdmin
      ? query("SELECT id, project_id, status FROM public.tasks")
      : query(
          `SELECT t.id, t.project_id, t.status
           FROM public.tasks t
           WHERE t.reviewer_id = $1
              OR EXISTS (
                SELECT 1 FROM public.task_assignees ta
                WHERE ta.task_id = t.id AND ta.user_id = $1
              )`,
          [user.id]
        ),
    isAdmin
      ? query("SELECT id, project_id, status, target_date FROM public.deliverables")
      : query(
          `SELECT d.id, d.project_id, d.status, d.target_date
           FROM public.deliverables d
           WHERE d.assignee_id = $1
              OR d.created_by = $1
              OR (
                d.assignee_id IS NULL
                AND EXISTS (
                  SELECT 1 FROM public.task_assignees ta
                  WHERE ta.task_id = d.task_id AND ta.user_id = $1
                )
              )`,
          [user.id]
        ),
  ]);

  return NextResponse.json({
    projects: projRes.rows,
    members: memRes.rows,
    roles: rolesRes.rows,
    tasks: taskRes.rows,
    deliverables: delivRes.rows,
  });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    title?: string;
    description?: string;
    client_name?: string;
    phase?: string;
    platform?: string;
    activity?: string;
    status_note?: string;
    status?: string;
    importance?: string;
    start_date?: string | null;
    due_date?: string | null;
    members?: { userId: string; roleId?: string | null }[];
  };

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
  const status = body.status || "planificacion";
  const isClosed = status === "completado" || status === "cancelado";
  const dateCheck = validateScheduleDates({
    startDate: startRes.value,
    dueDate: dueRes.value,
    todayISO: getTodayISO(),
    forbidPastDue: !isClosed,
  });
  if (!dateCheck.ok) {
    return NextResponse.json({ error: dateCheck.error }, { status: 400 });
  }

  const phase = body.phase === "ejecucion" ? "ejecucion" : "diseno";
  const platform =
    body.platform && ["revit", "cad", "revit_cad", "otro"].includes(body.platform)
      ? body.platform
      : "revit";

  try {
    const project = await withTransaction(async (client) => {
      const pageRes = await client.query<{ id: string }>(
        `INSERT INTO public.pages (scope, entity_type, title, icon, blocks, owner_id, updated_by)
         VALUES ('project', 'project', $1, 'folder', '[]'::jsonb, $2, $2)
         RETURNING id`,
        [title, auth.user.id]
      );
      const pageId = pageRes.rows[0].id;

      const projRes = await client.query(
        `INSERT INTO public.projects
           (page_id, title, description, client_name, phase, platform, activity, status_note, status, importance, start_date, due_date, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`,
        [
          pageId,
          title,
          (body.description || "").trim(),
          (body.client_name || "").trim(),
          phase,
          platform,
          (body.activity || "").trim(),
          (body.status_note || "").trim(),
          status,
          body.importance || "media",
          startRes.value,
          dueRes.value,
          auth.user.id,
        ]
      );
      const proj = projRes.rows[0];

      await client.query(
        "UPDATE public.pages SET project_id = $1 WHERE id = $2",
        [proj.id, pageId]
      );

      const memberList = Array.isArray(body.members) ? body.members : [];
      for (const m of memberList) {
        await client.query(
          `INSERT INTO public.project_members (project_id, user_id, role_id, assigned_by)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (project_id, user_id) DO NOTHING`,
          [proj.id, m.userId, m.roleId || null, auth.user.id]
        );
      }

      return proj;
    });

    const memberList = Array.isArray(body.members) ? body.members : [];
    if (memberList.length > 0) {
      const rolesRes = await query<{ id: string; name: string }>(
        "SELECT id, name FROM public.project_roles"
      );
      const roleMap = new Map(rolesRes.rows.map((r) => [r.id, r.name]));
      for (const m of memberList) {
        if (m.userId !== auth.user.id) {
          const roleName = (m.roleId && roleMap.get(m.roleId)) || "Miembro";
          await notifyProjectAssignment(m.userId, project.title, roleName, project.id);
        }
      }
    }

    publishEvent({ channel: "projects", eventType: "INSERT", projectId: project.id });
    return NextResponse.json({ project }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo crear el proyecto." },
      { status: 400 }
    );
  }
}
