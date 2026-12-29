import { query } from "@/lib/db";
import { publishEvent } from "@/lib/realtime";

export async function createServerNotification(input: {
  userId: string;
  type: string;
  title: string;
  body: string;
  linkUrl?: string | null;
}) {
  try {
    await query(
      `INSERT INTO public.notifications (user_id, type, title, body, link_url)
       VALUES ($1, $2, $3, $4, $5)`,
      [input.userId, input.type, input.title, input.body, input.linkUrl ?? null]
    );
    publishEvent({
      channel: "notifications",
      eventType: "INSERT",
      userId: input.userId,
    });
  } catch {
    // No interrumpir flujo principal si falla una notificación secundaria
  }
}

export async function notifyProjectAssignment(
  userId: string,
  projectTitle: string,
  roleLabel: string,
  projectId: string
) {
  await createServerNotification({
    userId,
    type: "assignment",
    title: "Nuevo proyecto asignado",
    body: `Fuiste asignado a "${projectTitle}" con el rol: ${roleLabel || "Miembro"}.`,
    linkUrl: `/proyectos/${projectId}`,
  });
}

export async function notifyTaskAssignment(
  userId: string,
  taskTitle: string,
  projectTitle: string,
  projectId: string,
  taskId: string
) {
  await createServerNotification({
    userId,
    type: "task",
    title: "Nueva tarea asignada",
    body: `Se te asignó "${taskTitle}" en el proyecto ${projectTitle}.`,
    linkUrl: `/proyectos/${projectId}/tareas/${taskId}`,
  });
}

export async function notifyDeliverableAssignment(
  userId: string,
  deliverableTitle: string,
  targetDate: string
) {
  const dateIso = String(targetDate || "").slice(0, 10);
  const linkUrl = dateIso ? `/mi-dia?date=${encodeURIComponent(dateIso)}` : "/mi-dia";
  await createServerNotification({
    userId,
    type: "deliverable",
    title: "Entregable diario asignado",
    body: `"${deliverableTitle}" programado para el ${dateIso || targetDate}.`,
    linkUrl,
  });
}

export async function notifyLogComment(
  userId: string,
  itemTitle: string,
  authorName: string,
  projectId: string | null,
  logDate?: string | null
) {
  const dateIso = logDate ? String(logDate).slice(0, 10) : "";
  const linkUrl = projectId
    ? `/proyectos/${projectId}?tab=bitacoras`
    : dateIso
      ? `/mi-dia?tab=bitacoras&date=${encodeURIComponent(dateIso)}`
      : "/mi-dia?tab=bitacoras";

  await createServerNotification({
    userId,
    type: "comment",
    title: "Nuevo comentario en tu bitácora",
    body: `${authorName} comentó tu reporte sobre "${itemTitle}".`,
    linkUrl,
  });
}
