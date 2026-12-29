import type {
  BlockerCategory,
  CalendarEventType,
  DailyLogOutcome,
  DatabaseFilterRule,
  DatabaseProperty,
  DatabaseRow,
  DatabaseSortRule,
  Deliverable,
  DeliverableStatus,
  ImportanceLevel,
  ProjectPhase,
  ProjectPlatform,
  ProjectStatus,
  SystemRole,
  Task,
  TaskStatus,
} from "@/types/database";

export const DEPARTMENT_PRESETS = [
  "Diseño",
  "Modelado",
  "Dibujo",
  "Ingeniería",
  "Administración",
] as const;

export const PROJECT_PHASE_META: Record<
  ProjectPhase,
  { label: string; badgeClass: string }
> = {
  diseno: {
    label: "Diseño",
    badgeClass:
      "bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-[#1C2E29] dark:text-neutral-200 dark:border-[#263D37]",
  },
  ejecucion: {
    label: "Ejecución",
    badgeClass:
      "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-600",
  },
};

export const PROJECT_PLATFORM_META: Record<
  ProjectPlatform,
  { label: string; badgeClass: string }
> = {
  revit: {
    label: "REVIT",
    badgeClass:
      "bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-[#1C2E29] dark:text-neutral-200 dark:border-[#263D37]",
  },
  cad: {
    label: "CAD",
    badgeClass:
      "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-600",
  },
  revit_cad: {
    label: "REVIT + CAD",
    badgeClass:
      "bg-neutral-100 text-neutral-800 border-neutral-300 dark:bg-[#1C2E29] dark:text-neutral-100 dark:border-[#263D37]",
  },
  otro: {
    label: "Otro",
    badgeClass:
      "bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  },
};

export const CALENDAR_EVENT_META: Record<
  CalendarEventType,
  { label: string; icon: string; badgeClass: string; cellClass: string; isAbsence: boolean }
> = {
  reunion: {
    label: "Reunión",
    icon: "groups",
    badgeClass:
      "bg-violet-50 text-violet-800 border-violet-300 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-700",
    cellClass:
      "bg-violet-50/90 text-violet-900 border-violet-300 dark:bg-violet-950/50 dark:text-violet-200 dark:border-violet-700",
    isAbsence: false,
  },
  visita: {
    label: "Visita técnica",
    icon: "location_on",
    badgeClass:
      "bg-sky-50 text-sky-800 border-sky-300 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-700",
    cellClass:
      "bg-sky-50/90 text-sky-900 border-sky-300 dark:bg-sky-950/50 dark:text-sky-200 dark:border-sky-700",
    isAbsence: false,
  },
  hito: {
    label: "Hito / Entrega",
    icon: "flag",
    badgeClass:
      "bg-[#0F5C4D] text-white border-[#0F5C4D] dark:bg-emerald-700 dark:text-white dark:border-emerald-700",
    cellClass:
      "bg-[#0F5C4D] text-white border-[#0F5C4D] dark:bg-emerald-700 dark:text-white dark:border-emerald-700",
    isAbsence: false,
  },
  vacaciones: {
    label: "Vacaciones",
    icon: "beach_access",
    badgeClass:
      "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700",
    cellClass:
      "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700",
    isAbsence: true,
  },
  permiso: {
    label: "Permiso",
    icon: "event_busy",
    badgeClass:
      "bg-orange-50 text-orange-900 border-orange-300 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-700",
    cellClass:
      "bg-orange-50 text-orange-900 border-orange-300 dark:bg-orange-950/50 dark:text-orange-200 dark:border-orange-700",
    isAbsence: true,
  },
  asueto: {
    label: "Asueto",
    icon: "celebration",
    badgeClass:
      "bg-emerald-50 text-[#0F5C4D] border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700",
    cellClass:
      "bg-emerald-50 text-[#0F5C4D] border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-700",
    isAbsence: true,
  },
  isss: {
    label: "ISSS / Incapacidad",
    icon: "medical_services",
    badgeClass:
      "bg-red-50 text-[#B91C1C] border-red-300 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800",
    cellClass:
      "bg-red-50 text-[#B91C1C] border-red-300 dark:bg-red-950/50 dark:text-red-200 dark:border-red-800",
    isAbsence: true,
  },
  libre: {
    label: "Día libre",
    icon: "weekend",
    badgeClass:
      "bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
    cellClass:
      "bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
    isAbsence: true,
  },
};

export const PROJECT_STATUS_META: Record<
  ProjectStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  planificacion: {
    label: "Planificación",
    badgeClass: "bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
    dotClass: "bg-neutral-500",
  },
  en_progreso: {
    label: "En progreso",
    badgeClass: "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-600",
    dotClass: "bg-[#334155]",
  },
  en_pausa: {
    label: "En pausa",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700",
    dotClass: "bg-amber-600",
  },
  completado: {
    label: "Completado",
    badgeClass: "bg-emerald-50 text-[#0F5C4D] border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700",
    dotClass: "bg-[#10B981]",
  },
  cancelado: {
    label: "Cancelado",
    badgeClass: "bg-red-50 text-[#B91C1C] border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800",
    dotClass: "bg-[#B91C1C]",
  },
};

export const DEFAULT_NEW_TASK_STATUS: TaskStatus = "en_progreso";

export const TASK_KANBAN_COLUMNS: TaskStatus[] = [
  "por_hacer",
  "en_progreso",
  "en_revision",
  "bloqueada",
  "completada",
];

export function computeTaskMovePosition(
  orderedPositions: number[],
  targetIndex: number
): number {
  if (orderedPositions.length === 0) return 1000;
  if (targetIndex <= 0) return orderedPositions[0] - 1000;
  if (targetIndex >= orderedPositions.length) {
    return orderedPositions[orderedPositions.length - 1] + 1000;
  }
  return (orderedPositions[targetIndex - 1] + orderedPositions[targetIndex]) / 2;
}

export const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; badgeClass: string }
> = {
  por_hacer: {
    label: "Por hacer",
    badgeClass: "bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700",
  },
  en_progreso: {
    label: "En progreso",
    badgeClass: "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800/80 dark:text-slate-200 dark:border-slate-600",
  },
  en_revision: {
    label: "En revisión",
    badgeClass: "bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-700",
  },
  bloqueada: {
    label: "Bloqueada",
    badgeClass: "bg-red-50 text-[#B91C1C] border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800",
  },
  completada: {
    label: "Completada",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700",
  },
};

export const IMPORTANCE_META: Record<
  ImportanceLevel,
  { label: string; badgeClass: string; icon: string }
> = {
  baja: {
    label: "Baja",
    badgeClass: "bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    icon: "south",
  },
  media: {
    label: "Media",
    badgeClass: "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600",
    icon: "remove",
  },
  alta: {
    label: "Alta",
    badgeClass: "bg-amber-50/75 text-amber-800 border-amber-300/70 dark:bg-amber-950/35 dark:text-amber-300 dark:border-amber-700/60",
    icon: "north",
  },
  critica: {
    label: "Crítica",
    badgeClass: "bg-[#B91C1C] text-white border-[#B91C1C] dark:bg-red-700 dark:text-white dark:border-red-700",
    icon: "priority_high",
  },
};

export const OUTCOME_META: Record<
  DailyLogOutcome | DeliverableStatus,
  { label: string; badgeClass: string; icon: string }
> = {
  pendiente: {
    label: "Pendiente",
    badgeClass: "bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    icon: "schedule",
  },
  cumplido: {
    label: "Cumplido",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700",
    icon: "check_circle",
  },
  parcial: {
    label: "Parcial",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700",
    icon: "timelapse",
  },
  no_cumplido: {
    label: "No cumplido",
    badgeClass: "bg-red-50 text-[#B91C1C] border-red-300 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800",
    icon: "cancel",
  },
};

export const BLOCKER_CATEGORY_LABEL: Record<BlockerCategory, string> = {
  ninguno: "Sin bloqueo",
  dependencia_externa: "Dependencia externa",
  falta_informacion: "Falta de información",
  problema_tecnico: "Problema técnico",
  sobrecarga: "Sobrecarga de trabajo",
  cambio_alcance: "Cambio de alcance",
  otro: "Otro motivo",
};

/**
 * Calcula el progreso (%) de un proyecto usando tareas y entregables.
 * Si hay entregables, pondera 50% por entregable cumplido (25% si parcial) y 50% por tareas completadas.
 */
export function calculateProjectProgress(
  tasks: Pick<Task, "status">[],
  deliverables: Pick<Deliverable, "status">[]
): number {
  if (tasks.length === 0 && deliverables.length === 0) return 0;

  const taskScore =
    tasks.length > 0
      ? tasks.reduce((acc, t) => acc + (t.status === "completada" ? 1 : t.status === "en_revision" ? 0.75 : t.status === "en_progreso" ? 0.35 : 0), 0) /
        tasks.length
      : null;

  const delivScore =
    deliverables.length > 0
      ? deliverables.reduce((acc, d) => acc + (d.status === "cumplido" ? 1 : d.status === "parcial" ? 0.5 : 0), 0) /
        deliverables.length
      : null;

  if (taskScore !== null && delivScore !== null) {
    return Math.round(((taskScore * 0.5) + (delivScore * 0.5)) * 100);
  }
  return Math.round(((taskScore ?? delivScore ?? 0) * 100));
}

/**
 * Determina si un usuario puede modificar la fecha objetivo o eliminar un entregable.
 * Espejo en cliente de la regla reforzada por el trigger `guard_deliverable_deadline` en PostgreSQL.
 */
export function canEditDeliverableDeadline(
  userRole: SystemRole,
  userId: string,
  deliverable: Pick<Deliverable, "is_deadline_locked" | "created_by">
): boolean {
  if (userRole === "admin") return true;
  if (deliverable.is_deadline_locked) return false;
  return deliverable.created_by === userId;
}

export function canDeleteDeliverable(
  userRole: SystemRole,
  userId: string,
  deliverable: Pick<Deliverable, "is_deadline_locked" | "created_by">
): boolean {
  return canEditDeliverableDeadline(userRole, userId, deliverable);
}

/**
 * Motor de filtrado y ordenamiento para las 5 vistas de Bases de Datos Personalizables.
 */
export function getRowValue(
  row: DatabaseRow,
  propertyId: string
): unknown {
  if (propertyId === "_title") return row.title;
  return row.values?.[propertyId];
}

function normalizeComparable(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (Array.isArray(val)) return val.join(", ").toLowerCase();
  return String(val).trim().toLowerCase();
}

export function filterAndSortDatabaseRows(
  rows: DatabaseRow[],
  properties: DatabaseProperty[],
  filters: DatabaseFilterRule[] = [],
  sorts: DatabaseSortRule[] = []
): DatabaseRow[] {
  const propMap = new Map(properties.map((p) => [p.id, p]));

  const filtered = rows.filter((row) => {
    return filters.every((rule) => {
      if (!rule.propertyId) return true;
      const raw = getRowValue(row, rule.propertyId);
      const prop = propMap.get(rule.propertyId);
      const strVal = normalizeComparable(raw);
      const target = rule.value.trim().toLowerCase();

      switch (rule.operator) {
        case "is_empty":
          return raw === null || raw === undefined || strVal === "" || (Array.isArray(raw) && raw.length === 0);
        case "is_not_empty":
          return !(raw === null || raw === undefined || strVal === "" || (Array.isArray(raw) && raw.length === 0));
        case "equals":
          if (prop?.type === "checkbox") return Boolean(raw) === (target === "true");
          if (Array.isArray(raw)) return raw.map((v) => String(v).toLowerCase()).includes(target);
          return strVal === target;
        case "not_equals":
          if (prop?.type === "checkbox") return Boolean(raw) !== (target === "true");
          if (Array.isArray(raw)) return !raw.map((v) => String(v).toLowerCase()).includes(target);
          return strVal !== target;
        case "contains":
          return strVal.includes(target);
        case "gt": {
          if (prop?.type === "date") return String(raw ?? "") > rule.value;
          return Number(raw) > Number(rule.value);
        }
        case "lt": {
          if (prop?.type === "date") return String(raw ?? "") < rule.value;
          return Number(raw) < Number(rule.value);
        }
        default:
          return true;
      }
    });
  });

  if (!sorts.length) {
    return [...filtered].sort((a, b) => a.position - b.position);
  }

  return [...filtered].sort((a, b) => {
    for (const sort of sorts) {
      const prop = propMap.get(sort.propertyId);
      const va = getRowValue(a, sort.propertyId);
      const vb = getRowValue(b, sort.propertyId);
      let cmp = 0;

      if (prop?.type === "number") {
        cmp = (Number(va) || 0) - (Number(vb) || 0);
      } else if (prop?.type === "checkbox") {
        cmp = Number(Boolean(va)) - Number(Boolean(vb));
      } else {
        cmp = normalizeComparable(va).localeCompare(normalizeComparable(vb), "es");
      }

      if (cmp !== 0) {
        return sort.direction === "asc" ? cmp : -cmp;
      }
    }
    return a.position - b.position;
  });
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function normalizeOptionalISODate(
  value: unknown
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false, error: "Formato de fecha inválido (usa YYYY-MM-DD)." };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (!isValidISODate(trimmed)) {
    return { ok: false, error: "La fecha ingresada no es válida." };
  }
  return { ok: true, value: trimmed };
}

export function getMinDueDate(
  startDate?: string | null,
  minFloor?: string | null
): string | undefined {
  const s = startDate && isValidISODate(startDate) ? startDate : null;
  const f = minFloor && isValidISODate(minFloor) ? minFloor : null;
  if (s && f) return s >= f ? s : f;
  return s ?? f ?? undefined;
}

export function validateScheduleDates(params: {
  startDate?: string | null;
  dueDate?: string | null;
  todayISO?: string;
  forbidPastDue?: boolean;
  startLabel?: string;
  dueLabel?: string;
}): { ok: true } | { ok: false; error: string } {
  const startLabel = params.startLabel ?? "la fecha de inicio";
  const dueLabel = params.dueLabel ?? "La fecha de entrega";
  const start = params.startDate ? params.startDate.trim() : null;
  const due = params.dueDate ? params.dueDate.trim() : null;

  if (start && !isValidISODate(start)) {
    return { ok: false, error: `La fecha de inicio no es válida.` };
  }
  if (due && !isValidISODate(due)) {
    return { ok: false, error: `${dueLabel} no es válida.` };
  }
  if (start && due && due < start) {
    return {
      ok: false,
      error: `${dueLabel} no puede ser anterior a ${startLabel.toLowerCase()}.`,
    };
  }
  if (params.forbidPastDue && params.todayISO && due && due < params.todayISO) {
    return {
      ok: false,
      error: `${dueLabel} no puede ser anterior al día de hoy.`,
    };
  }
  return { ok: true };
}

export function canSubmitDailyLogForDate(
  logDate: string,
  outcome: DailyLogOutcome,
  todayISO: string
): { ok: boolean; error?: string } {
  if (logDate > todayISO && outcome !== "cumplido") {
    return {
      ok: false,
      error: "En fechas futuras solo puedes registrar entregas ya completadas (Cumplido).",
    };
  }
  return { ok: true };
}

export function isItemOverdue(
  itemDate: string | null | undefined,
  todayISO: string,
  isCompleted: boolean,
  hasLog: boolean
): boolean {
  return Boolean(itemDate && itemDate < todayISO && !isCompleted && !hasLog);
}

export const SELECT_COLOR_OPTIONS = [
  { key: "forest", label: "Verde bosque", bg: "bg-[#0F5C4D]/15 text-[#0F5C4D] border-[#0F5C4D]/30 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700" },
  { key: "slate", label: "Pizarra", bg: "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600" },
  { key: "emerald", label: "Menta", bg: "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700" },
  { key: "amber", label: "Ámbar", bg: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-700" },
  { key: "red", label: "Rojo", bg: "bg-red-100 text-[#B91C1C] border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800" },
  { key: "violet", label: "Violeta", bg: "bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-700" },
  { key: "neutral", label: "Gris", bg: "bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700" },
];

export function getSelectOptionClass(colorKey?: string): string {
  if (colorKey === "navy") return SELECT_COLOR_OPTIONS[0].bg;
  if (colorKey === "sky") return SELECT_COLOR_OPTIONS[1].bg;
  return (
    SELECT_COLOR_OPTIONS.find((c) => c.key === colorKey)?.bg ||
    SELECT_COLOR_OPTIONS[6].bg
  );
}
