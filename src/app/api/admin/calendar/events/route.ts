import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { isValidISODate } from "@/lib/domain";
import { publishEvent } from "@/lib/realtime";

const VALID_TYPES = new Set([
  "reunion",
  "visita",
  "hito",
  "vacaciones",
  "permiso",
  "asueto",
  "isss",
  "libre",
]);

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    user_id?: string | null;
    project_id?: string | null;
    event_type?: string;
    title?: string;
    start_date?: string;
    end_date?: string;
    event_time?: string;
    notes?: string;
  };

  const eventType = (body.event_type || "").trim();
  const title = (body.title || "").trim();
  const startDate = (body.start_date || "").trim();
  const endDate = (body.end_date || startDate).trim();

  if (!VALID_TYPES.has(eventType)) {
    return NextResponse.json({ error: "Tipo de evento inválido." }, { status: 400 });
  }
  if (!title) {
    return NextResponse.json({ error: "El título es obligatorio." }, { status: 400 });
  }
  if (!isValidISODate(startDate) || !isValidISODate(endDate)) {
    return NextResponse.json({ error: "Fechas inválidas (usa YYYY-MM-DD)." }, { status: 400 });
  }
  if (endDate < startDate) {
    return NextResponse.json(
      { error: "La fecha de fin no puede ser anterior a la de inicio." },
      { status: 400 }
    );
  }

  try {
    const res = await query(
      `INSERT INTO public.calendar_events
         (user_id, project_id, event_type, title, start_date, end_date, event_time, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        body.user_id || null,
        body.project_id || null,
        eventType,
        title,
        startDate,
        endDate,
        (body.event_time || "").trim(),
        (body.notes || "").trim(),
        auth.user.id,
      ]
    );

    publishEvent({ channel: "projects", eventType: "INSERT" });
    return NextResponse.json({ event: res.rows[0] }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "No se pudo crear el evento." },
      { status: 400 }
    );
  }
}
