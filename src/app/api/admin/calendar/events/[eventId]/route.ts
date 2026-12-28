import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { publishEvent } from "@/lib/realtime";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ eventId: string }> }
) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const { eventId } = await context.params;
  const res = await query(
    "DELETE FROM public.calendar_events WHERE id = $1 RETURNING id",
    [eventId]
  );

  if (!res.rows[0]) {
    return NextResponse.json({ error: "Evento no encontrado." }, { status: 404 });
  }

  publishEvent({ channel: "projects", eventType: "DELETE" });
  return NextResponse.json({ ok: true });
}
