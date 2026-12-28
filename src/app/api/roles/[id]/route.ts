import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { id } = await context.params;
  await query("DELETE FROM public.project_roles WHERE id = $1", [id]);
  return NextResponse.json({ ok: true });
}
