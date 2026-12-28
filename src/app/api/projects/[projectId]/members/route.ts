import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { notifyProjectAssignment } from "@/lib/notifications";
import { publishEvent } from "@/lib/realtime";

export async function POST(
  request: Request,
  context: { params: Promise<{ projectId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { projectId } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    user_id?: string;
    role_id?: string | null;
    custom_role_label?: string;
  };

  if (!body.user_id) {
    return NextResponse.json({ error: "Selecciona un usuario." }, { status: 400 });
  }

  const res = await query(
    `INSERT INTO public.project_members (project_id, user_id, role_id, custom_role_label, assigned_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (project_id, user_id)
     DO UPDATE SET role_id = EXCLUDED.role_id, custom_role_label = EXCLUDED.custom_role_label, assigned_by = EXCLUDED.assigned_by
     RETURNING *`,
    [
      projectId,
      body.user_id,
      body.role_id || null,
      (body.custom_role_label || "").trim(),
      auth.user.id,
    ]
  );

  const projRes = await query<{ title: string }>(
    "SELECT title FROM public.projects WHERE id = $1",
    [projectId]
  );
  const roleRes = body.role_id
    ? await query<{ name: string }>("SELECT name FROM public.project_roles WHERE id = $1", [
        body.role_id,
      ])
    : { rows: [] as { name: string }[] };

  if (body.user_id !== auth.user.id && projRes.rows[0]) {
    const label =
      (body.custom_role_label || "").trim() || roleRes.rows[0]?.name || "Miembro";
    await notifyProjectAssignment(body.user_id, projRes.rows[0].title, label, projectId);
  }

  publishEvent({ channel: "projects", eventType: "UPDATE", projectId });
  publishEvent({ channel: "project", eventType: "UPDATE", projectId });
  return NextResponse.json({ member: res.rows[0] }, { status: 201 });
}
