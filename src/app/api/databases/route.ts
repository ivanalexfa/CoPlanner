import { NextResponse } from "next/server";
import { withTransaction } from "@/lib/db";
import { canAccessPage, requireUser } from "@/lib/auth";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    page_id?: string;
    title?: string;
  };
  if (!body.page_id || !(await canAccessPage(auth.user, body.page_id))) {
    return NextResponse.json({ error: "Sin acceso a esta página." }, { status: 403 });
  }

  const dbId = await withTransaction(async (client) => {
    const dbRes = await client.query<{ id: string }>(
      `INSERT INTO public.custom_databases (page_id, title, created_by)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [body.page_id, body.title || "Base de datos sin título", auth.user.id]
    );
    const id = dbRes.rows[0].id;

    const statusOpts = [
      { id: "por_hacer", label: "Por hacer", color: "neutral" },
      { id: "en_curso", label: "En curso", color: "slate" },
      { id: "listo", label: "Listo", color: "forest" },
    ];

    const propStatus = await client.query<{ id: string }>(
      `INSERT INTO public.database_properties (database_id, name, type, config, position)
       VALUES ($1, 'Estado', 'select', $2::jsonb, 1000) RETURNING id`,
      [id, JSON.stringify({ options: statusOpts })]
    );
    const propDate = await client.query<{ id: string }>(
      `INSERT INTO public.database_properties (database_id, name, type, config, position)
       VALUES ($1, 'Fecha', 'date', '{}'::jsonb, 2000) RETURNING id`,
      [id]
    );
    await client.query(
      `INSERT INTO public.database_properties (database_id, name, type, config, position)
       VALUES
         ($1, 'Responsable', 'person', '{}'::jsonb, 3000),
         ($1, 'Notas', 'text', '{}'::jsonb, 4000)`,
      [id]
    );

    const statusPropId = propStatus.rows[0].id;
    const datePropId = propDate.rows[0].id;

    await client.query(
      `INSERT INTO public.database_views (database_id, name, type, config, position)
       VALUES
         ($1, 'Tabla', 'table', '{}'::jsonb, 1000),
         ($1, 'Kanban', 'kanban', $2::jsonb, 2000),
         ($1, 'Lista', 'list', '{}'::jsonb, 3000),
         ($1, 'Calendario', 'calendar', $3::jsonb, 4000),
         ($1, 'Galería', 'gallery', '{}'::jsonb, 5000)`,
      [
        id,
        JSON.stringify({ groupByPropertyId: statusPropId }),
        JSON.stringify({ datePropertyId: datePropId }),
      ]
    );

    return id;
  });

  return NextResponse.json({ id: dbId }, { status: 201 });
}
