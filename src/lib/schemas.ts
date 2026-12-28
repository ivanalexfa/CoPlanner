import { z } from "zod";

export const importanceSchema = z.enum(["baja", "media", "alta", "critica"]);
export const projectStatusSchema = z.enum([
  "planificacion",
  "en_progreso",
  "en_pausa",
  "completado",
  "cancelado",
]);
export const taskStatusSchema = z.enum([
  "por_hacer",
  "en_progreso",
  "en_revision",
  "bloqueada",
  "completada",
]);
export const dailyLogOutcomeSchema = z.enum([
  "cumplido",
  "parcial",
  "no_cumplido",
]);
export const blockerCategorySchema = z.enum([
  "ninguno",
  "dependencia_externa",
  "falta_informacion",
  "problema_tecnico",
  "sobrecarga",
  "cambio_alcance",
  "otro",
]);

export const evidenceLinkSchema = z.object({
  label: z.string().trim().min(1, "Agrega una etiqueta").max(120),
  url: z.string().trim().url("URL inválida (debe iniciar con https:// o http://)"),
});

export const dailyLogSchema = z
  .object({
    is_extra: z.boolean().optional().default(false),
    project_id: z.string().uuid().nullable().optional().default(null),
    task_id: z.string().uuid().nullable().optional().default(null),
    deliverable_id: z.string().uuid().nullable().optional().default(null),
    extra_task_title: z.string().trim().max(240).optional().default(""),
    affected_file: z.string().trim().max(500).optional().default(""),
    log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
    outcome: dailyLogOutcomeSchema,
    reason: z.string().trim().max(2000).default(""),
    blocker_category: blockerCategorySchema.default("ninguno"),
    notes: z.string().trim().max(4000).default(""),
    evidence_links: z.array(evidenceLinkSchema).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.is_extra) {
      if (data.extra_task_title.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["extra_task_title"],
          message: "Describe la tarea o actividad realizada.",
        });
      }
    } else {
      if (!data.project_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["project_id"],
          message: "Falta el proyecto.",
        });
      }
      if (!data.task_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["task_id"],
          message: "Falta la tarea.",
        });
      }
    }

    if (
      (data.outcome === "parcial" || data.outcome === "no_cumplido") &&
      data.reason.trim().length < 3
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Debes explicar por qué no se cumplió o qué quedó pendiente.",
      });
    }
  });

export const createProjectSchema = z.object({
  title: z.string().trim().min(2, "El título es obligatorio").max(160),
  description: z.string().trim().max(2000).default(""),
  status: projectStatusSchema.default("planificacion"),
  importance: importanceSchema.default("media"),
  start_date: z.string().optional().nullable(),
  due_date: z.string().optional().nullable(),
});

export const createTaskSchema = z.object({
  title: z.string().trim().min(2, "El título es obligatorio").max(180),
  description: z.string().trim().max(2000).default(""),
  status: taskStatusSchema.default("por_hacer"),
  importance: importanceSchema.default("media"),
  due_date: z.string().optional().nullable(),
});

export const createDeliverableSchema = z.object({
  title: z.string().trim().min(2, "El título es obligatorio").max(180),
  description: z.string().trim().max(1500).default(""),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Selecciona una fecha objetivo"),
  importance: importanceSchema.default("media"),
  assignee_id: z.string().uuid().optional().nullable(),
});

export const createUserSchema = z.object({
  email: z.string().trim().email("Correo inválido"),
  full_name: z.string().trim().min(2, "Nombre muy corto").max(120),
  password: z.string().min(8, "Mínimo 8 caracteres"),
  system_role: z.enum(["admin", "member"]).default("member"),
});
