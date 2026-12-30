import { describe, expect, it } from "vitest";
import { dailyLogSchema } from "@/lib/schemas";
import { normalizeEvidenceUrl } from "@/lib/utils";
import {
  calculateProjectProgress,
  canDeleteDeliverable,
  canEditDeliverableDeadline,
  canSubmitDailyLogForDate,
  computeTaskMovePosition,
  DEFAULT_NEW_TASK_STATUS,
  filterAndSortDatabaseRows,
  getMinDueDate,
  getVisibleKanbanColumns,
  hasEvidenceDelivery,
  isItemOverdue,
  isValidISODate,
  KANBAN_CORE_COLUMNS,
  mapTaskStatusToKanbanColumn,
  normalizeOptionalISODate,
  shouldAutoCompleteTaskFromLog,
  TASK_KANBAN_COLUMNS,
  validateScheduleDates,
} from "@/lib/domain";
import type { DatabaseProperty, DatabaseRow } from "@/types/database";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

describe("Reglas de bitácora diaria", () => {
  it("acepta outcome 'cumplido' sin motivo obligatorio", () => {
    const res = dailyLogSchema.safeParse({
      project_id: UUID_1,
      task_id: UUID_2,
      deliverable_id: UUID_3,
      log_date: "2026-12-22",
      outcome: "cumplido",
      reason: "",
    });
    expect(res.success).toBe(true);
  });

  it("rechaza 'no_cumplido' cuando no se explica el por qué", () => {
    const res = dailyLogSchema.safeParse({
      project_id: UUID_1,
      task_id: UUID_2,
      deliverable_id: UUID_3,
      log_date: "2026-12-22",
      outcome: "no_cumplido",
      reason: "  ",
    });
    expect(res.success).toBe(false);
  });

  it("rechaza 'parcial' sin motivo y acepta con motivo", () => {
    const bad = dailyLogSchema.safeParse({
      project_id: UUID_1,
      task_id: UUID_2,
      deliverable_id: UUID_3,
      log_date: "2026-12-22",
      outcome: "parcial",
      reason: "",
    });
    expect(bad.success).toBe(false);

    const ok = dailyLogSchema.safeParse({
      project_id: UUID_1,
      task_id: UUID_2,
      deliverable_id: UUID_3,
      log_date: "2026-12-22",
      outcome: "parcial",
      reason: "Falta confirmación de diseño final.",
    });
    expect(ok.success).toBe(true);
  });

  it("permite reportar directamente sobre una tarea (deliverable_id null)", () => {
    const ok = dailyLogSchema.safeParse({
      project_id: UUID_1,
      task_id: UUID_2,
      deliverable_id: null,
      log_date: "2026-12-22",
      outcome: "cumplido",
      reason: "",
    });
    expect(ok.success).toBe(true);
  });

  it("acepta bitácora extra sin proyecto/tarea y valida título y motivo", () => {
    const ok = dailyLogSchema.safeParse({
      is_extra: true,
      project_id: null,
      task_id: null,
      extra_task_title: "Apoyo en planos eléctricos nivel 2",
      affected_file: "\\\\Servidor\\Proyecto\\Nivel2_v4.dwg",
      log_date: "2026-12-28",
      outcome: "cumplido",
      reason: "",
    });
    expect(ok.success).toBe(true);

    const noTitle = dailyLogSchema.safeParse({
      is_extra: true,
      extra_task_title: " ",
      log_date: "2026-12-28",
      outcome: "cumplido",
    });
    expect(noTitle.success).toBe(false);

    const noReason = dailyLogSchema.safeParse({
      is_extra: true,
      extra_task_title: "Revisión de interferencias",
      log_date: "2026-12-28",
      outcome: "no_cumplido",
      reason: "",
    });
    expect(noReason.success).toBe(false);

    const withReason = dailyLogSchema.safeParse({
      is_extra: true,
      extra_task_title: "Revisión de interferencias",
      log_date: "2026-12-28",
      outcome: "no_cumplido",
      reason: "Archivo bloqueado por otro usuario.",
    });
    expect(withReason.success).toBe(true);

    const withProjectAndLinks = dailyLogSchema.safeParse({
      is_extra: true,
      project_id: UUID_1,
      task_id: null,
      extra_task_title: "Entrega de planos actualizados",
      affected_file: "Nivel2.dwg",
      log_date: "2026-12-29",
      outcome: "cumplido",
      evidence_links: [
        { label: "Drive", url: "https://drive.google.com/file/d/abc123/view" },
      ],
    });
    expect(withProjectAndLinks.success).toBe(true);
  });
});

describe("Normalización de URLs de evidencia", () => {
  it("acepta URLs con http/https y antepone https:// a dominios sin protocolo", () => {
    expect(normalizeEvidenceUrl("https://drive.google.com/file/d/123")).toBe(
      "https://drive.google.com/file/d/123"
    );
    expect(normalizeEvidenceUrl("http://192.168.1.31/docs")).toBe(
      "http://192.168.1.31/docs"
    );
    expect(normalizeEvidenceUrl("www.ejemplo.com/ruta")).toBe(
      "https://www.ejemplo.com/ruta"
    );
    expect(normalizeEvidenceUrl("drive.google.com/file/d/abc")).toBe(
      "https://drive.google.com/file/d/abc"
    );
  });

  it("rechaza URLs vacías, inválidas o con esquemas inseguros", () => {
    expect(normalizeEvidenceUrl("")).toBeNull();
    expect(normalizeEvidenceUrl("   ")).toBeNull();
    expect(normalizeEvidenceUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeEvidenceUrl("solo texto")).toBeNull();
    expect(normalizeEvidenceUrl("ftp://servidor.local/archivo")).toBeNull();
  });
});

describe("Cálculo de progreso de proyectos", () => {
  it("devuelve 0 si no hay tareas ni entregables", () => {
    expect(calculateProjectProgress([], [])).toBe(0);
  });

  it("pondera tareas y entregables correctamente", () => {
    const progress = calculateProjectProgress(
      [{ status: "completada" }, { status: "por_hacer" }],
      [{ status: "cumplido" }, { status: "parcial" }]
    );
    // Tareas = 50%, Entregables = 75% => promedio 63%
    expect(progress).toBe(63);
  });
});

describe("Permisos de fechas límite en entregables", () => {
  it("impide que un miembro reprograme o borre un entregable bloqueado por admin", () => {
    const deliv = { is_deadline_locked: true, created_by: "admin-id" };
    expect(canEditDeliverableDeadline("member", "member-id", deliv)).toBe(false);
    expect(canDeleteDeliverable("member", "member-id", deliv)).toBe(false);
    expect(canEditDeliverableDeadline("admin", "admin-id", deliv)).toBe(true);
  });

  it("permite que un miembro edite su propio entregable no bloqueado", () => {
    const deliv = { is_deadline_locked: false, created_by: "member-id" };
    expect(canEditDeliverableDeadline("member", "member-id", deliv)).toBe(true);
    expect(canDeleteDeliverable("member", "member-id", deliv)).toBe(true);
  });
});

describe("Motor de filtros y ordenamiento de bases de datos", () => {
  const props: DatabaseProperty[] = [
    {
      id: "p_status",
      database_id: "db1",
      name: "Estado",
      type: "select",
      config: { options: [{ id: "done", label: "Listo", color: "emerald" }] },
      position: 1,
      created_at: "",
    },
    {
      id: "p_score",
      database_id: "db1",
      name: "Puntos",
      type: "number",
      config: {},
      position: 2,
      created_at: "",
    },
  ];

  const rows: DatabaseRow[] = [
    { id: "1", database_id: "db1", page_id: "pg1", title: "Beta", values: { p_status: "done", p_score: 5 }, cover_url: null, position: 1, created_by: "u1", created_at: "", updated_at: "" },
    { id: "2", database_id: "db1", page_id: "pg2", title: "Alfa", values: { p_status: "todo", p_score: 20 }, cover_url: null, position: 2, created_by: "u1", created_at: "", updated_at: "" },
    { id: "3", database_id: "db1", page_id: "pg3", title: "Gamma", values: { p_status: "done", p_score: 12 }, cover_url: null, position: 3, created_by: "u1", created_at: "", updated_at: "" },
  ];

  it("filtra por propiedad select y ordena por número descendente", () => {
    const out = filterAndSortDatabaseRows(
      rows,
      props,
      [{ id: "f1", propertyId: "p_status", operator: "equals", value: "done" }],
      [{ propertyId: "p_score", direction: "desc" }]
    );
    expect(out.map((r) => r.title)).toEqual(["Gamma", "Beta"]);
  });

  it("ordena por título ascendente", () => {
    const out = filterAndSortDatabaseRows(
      rows,
      props,
      [],
      [{ propertyId: "_title", direction: "asc" }]
    );
    expect(out.map((r) => r.title)).toEqual(["Alfa", "Beta", "Gamma"]);
  });
});

describe("Reglas de fechas futuras y cálculo de atrasadas en Mi Día", () => {
  const TODAY = "2026-12-28";

  it("permite 'cumplido' en fechas futuras y rechaza 'parcial' o 'no_cumplido'", () => {
    expect(canSubmitDailyLogForDate("2026-12-29", "cumplido", TODAY)).toEqual({ ok: true });
    expect(canSubmitDailyLogForDate("2026-12-29", "parcial", TODAY).ok).toBe(false);
    expect(canSubmitDailyLogForDate("2026-12-29", "no_cumplido", TODAY).ok).toBe(false);
  });

  it("permite cualquier resultado en hoy o fechas pasadas", () => {
    expect(canSubmitDailyLogForDate(TODAY, "cumplido", TODAY)).toEqual({ ok: true });
    expect(canSubmitDailyLogForDate(TODAY, "parcial", TODAY)).toEqual({ ok: true });
    expect(canSubmitDailyLogForDate(TODAY, "no_cumplido", TODAY)).toEqual({ ok: true });
    expect(canSubmitDailyLogForDate("2026-12-20", "no_cumplido", TODAY)).toEqual({ ok: true });
  });

  it("calcula atrasadas respecto a hoy y no respecto a una fecha futura seleccionada", () => {
    // Hoy y mañana NO son atrasadas aunque se consulte una fecha futura
    expect(isItemOverdue(TODAY, TODAY, false, false)).toBe(false);
    expect(isItemOverdue("2026-12-29", TODAY, false, false)).toBe(false);
    // Sin fecha no es atrasada
    expect(isItemOverdue(null, TODAY, false, false)).toBe(false);
    // Fecha pasada sin completar ni reportar SÍ es atrasada
    expect(isItemOverdue("2026-12-27", TODAY, false, false)).toBe(true);
    // Fecha pasada completada o reportada NO es atrasada
    expect(isItemOverdue("2026-12-27", TODAY, true, false)).toBe(false);
    expect(isItemOverdue("2026-12-27", TODAY, false, true)).toBe(false);
  });
});

describe("Validación de rangos de fechas en proyectos, tareas y entregables", () => {
  const TODAY = "2026-12-29";

  it("valida existencia real en calendario gregoriano con isValidISODate", () => {
    expect(isValidISODate("2026-12-29")).toBe(true);
    expect(isValidISODate("2024-02-29")).toBe(true); // año bisiesto
    expect(isValidISODate("2026-02-29")).toBe(false); // no bisiesto
    expect(isValidISODate("2026-02-30")).toBe(false);
    expect(isValidISODate("2026-13-01")).toBe(false);
    expect(isValidISODate("29-12-2026")).toBe(false);
    expect(isValidISODate("")).toBe(false);
  });

  it("normaliza fechas opcionales vacías a null y rechaza formatos inválidos", () => {
    expect(normalizeOptionalISODate(null)).toEqual({ ok: true, value: null });
    expect(normalizeOptionalISODate(undefined)).toEqual({ ok: true, value: null });
    expect(normalizeOptionalISODate("")).toEqual({ ok: true, value: null });
    expect(normalizeOptionalISODate("   ")).toEqual({ ok: true, value: null });
    expect(normalizeOptionalISODate("2026-12-30")).toEqual({
      ok: true,
      value: "2026-12-30",
    });
    expect(normalizeOptionalISODate("2026-02-30").ok).toBe(false);
    expect(normalizeOptionalISODate(12345).ok).toBe(false);
  });

  it("calcula el mínimo efectivo para la fecha de entrega con getMinDueDate", () => {
    expect(getMinDueDate("2027-01-10", "2026-12-29")).toBe("2027-01-10");
    expect(getMinDueDate("2026-12-01", "2026-12-29")).toBe("2026-12-29");
    expect(getMinDueDate("2026-12-01", null)).toBe("2026-12-01");
    expect(getMinDueDate(null, "2026-12-29")).toBe("2026-12-29");
    expect(getMinDueDate(null, null)).toBeUndefined();
    expect(getMinDueDate("", "")).toBeUndefined();
  });

  it("rechaza rangos invertidos y entregas anteriores a hoy cuando forbidPastDue es true", () => {
    // Caso reportado por el usuario: 29 dic 2026 – 30 nov 2026
    const inverted = validateScheduleDates({
      startDate: "2026-12-29",
      dueDate: "2026-11-30",
      todayISO: TODAY,
      forbidPastDue: true,
    });
    expect(inverted.ok).toBe(false);

    // Entrega anterior al día de hoy en proyecto/tarea activa
    const pastActive = validateScheduleDates({
      startDate: null,
      dueDate: "2026-12-01",
      todayISO: TODAY,
      forbidPastDue: true,
    });
    expect(pastActive.ok).toBe(false);

    // Entrega anterior a hoy permitida si está cerrado (forbidPastDue: false)
    expect(
      validateScheduleDates({
        startDate: "2026-11-01",
        dueDate: "2026-11-30",
        todayISO: TODAY,
        forbidPastDue: false,
      })
    ).toEqual({ ok: true });

    // Entrega igual a la fecha de inicio es válida
    expect(
      validateScheduleDates({
        startDate: TODAY,
        dueDate: TODAY,
        todayISO: TODAY,
        forbidPastDue: true,
      })
    ).toEqual({ ok: true });

    // Fechas nulas son válidas
    expect(
      validateScheduleDates({
        startDate: null,
        dueDate: null,
        todayISO: TODAY,
        forbidPastDue: true,
      })
    ).toEqual({ ok: true });
  });
});

describe("Tablero Kanban de proyectos y posicionamiento de tareas", () => {
  it("define 'en_progreso' como estado inicial y las 5 columnas ordenadas", () => {
    expect(DEFAULT_NEW_TASK_STATUS).toBe("en_progreso");
    expect(TASK_KANBAN_COLUMNS).toEqual([
      "por_hacer",
      "en_progreso",
      "en_revision",
      "bloqueada",
      "completada",
    ]);
  });

  it("calcula posiciones correctas al mover tareas en columna vacía, inicio, final e intermedio", () => {
    expect(computeTaskMovePosition([], 0)).toBe(1000);
    expect(computeTaskMovePosition([1000, 2000, 3000], 0)).toBe(0);
    expect(computeTaskMovePosition([500, 1500], 0)).toBe(-500);
    expect(computeTaskMovePosition([1000, 2000, 3000], 3)).toBe(4000);
    expect(computeTaskMovePosition([1000, 2000, 3000], 1)).toBe(1500);
    expect(computeTaskMovePosition([1000, 2000, 3000], 2)).toBe(2500);
  });

  it("muestra 3 columnas base y opcionalmente Bloqueada, mapeando estados de forma segura", () => {
    expect(KANBAN_CORE_COLUMNS).toEqual([
      "por_hacer",
      "en_revision",
      "completada",
    ]);
    expect(getVisibleKanbanColumns(false)).toEqual([
      "por_hacer",
      "en_revision",
      "completada",
    ]);
    expect(getVisibleKanbanColumns(true)).toEqual([
      "por_hacer",
      "en_revision",
      "bloqueada",
      "completada",
    ]);

    expect(mapTaskStatusToKanbanColumn("en_progreso", false)).toBe("por_hacer");
    expect(mapTaskStatusToKanbanColumn("en_progreso", true)).toBe("por_hacer");
    expect(mapTaskStatusToKanbanColumn("bloqueada", false)).toBe("por_hacer");
    expect(mapTaskStatusToKanbanColumn("bloqueada", true)).toBe("bloqueada");
    expect(mapTaskStatusToKanbanColumn("en_revision", false)).toBe("en_revision");
    expect(mapTaskStatusToKanbanColumn("completada", true)).toBe("completada");
  });
});

describe("Auto-completado por entrega de archivo o enlace y vencidas", () => {
  it("detecta evidencia cuando hay archivos o enlaces adjuntos", () => {
    expect(hasEvidenceDelivery([], [])).toBe(false);
    expect(hasEvidenceDelivery(null, undefined)).toBe(false);
    expect(hasEvidenceDelivery([{ name: "plano.pdf" }], [])).toBe(true);
    expect(hasEvidenceDelivery([], [{ label: "Drive", url: "https://example.com" }])).toBe(true);
    expect(hasEvidenceDelivery([{ name: "a.png" }], [{ label: "Link", url: "https://example.com" }])).toBe(true);
  });

  it("auto-completa únicamente tareas no-extra que incluyen archivo o enlace", () => {
    expect(
      shouldAutoCompleteTaskFromLog({
        isExtra: false,
        taskId: UUID_1,
        evidenceFiles: [{ name: "modelo.rvt" }],
        evidenceLinks: [],
      })
    ).toBe(true);

    expect(
      shouldAutoCompleteTaskFromLog({
        isExtra: false,
        taskId: UUID_1,
        evidenceFiles: [],
        evidenceLinks: [{ label: "Carpeta", url: "https://drive.google.com/x" }],
      })
    ).toBe(true);

    expect(
      shouldAutoCompleteTaskFromLog({
        isExtra: false,
        taskId: UUID_1,
        evidenceFiles: [],
        evidenceLinks: [],
      })
    ).toBe(false);

    expect(
      shouldAutoCompleteTaskFromLog({
        isExtra: true,
        taskId: UUID_1,
        evidenceFiles: [{ name: "extra.pdf" }],
        evidenceLinks: [],
      })
    ).toBe(false);

    expect(
      shouldAutoCompleteTaskFromLog({
        isExtra: false,
        taskId: null,
        evidenceFiles: [{ name: "sin-tarea.pdf" }],
        evidenceLinks: [],
      })
    ).toBe(false);
  });

  it("suprime estado vencido si la tarea tiene reporte o está completada", () => {
    expect(isItemOverdue("2026-12-01", "2026-12-30", false, false)).toBe(true);
    expect(isItemOverdue("2026-12-01", "2026-12-30", false, true)).toBe(false);
    expect(isItemOverdue("2026-12-01", "2026-12-30", true, false)).toBe(false);
    expect(isItemOverdue("2026-12-01", "2026-12-30", true, true)).toBe(false);
  });
});
