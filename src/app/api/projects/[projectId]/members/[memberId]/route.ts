import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ projectId: string; memberId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { projectId, memberId } = await context.params;
  await query(
    "DELETE FROM public.project_members WHERE id = $1 AND project_id = $2",
    [memberId, projectId]
  );
  publishEvent({ channel: "projects", eventType: "UPDATE", projectId });
  publishEvent({ channel: "project", eventType: "UPDATE", projectId });
  return NextResponse.json({ ok: true });
}
