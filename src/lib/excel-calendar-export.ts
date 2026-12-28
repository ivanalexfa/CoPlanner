import ExcelJS from "exceljs";
import {
  BLOCKER_CATEGORY_LABEL,
  CALENDAR_EVENT_META,
  DEPARTMENT_PRESETS,
  IMPORTANCE_META,
  OUTCOME_META,
  PROJECT_PHASE_META,
  PROJECT_PLATFORM_META,
  PROJECT_STATUS_META,
  TASK_STATUS_META,
  calculateProjectProgress,
} from "@/lib/domain";
import type {
  BlockerCategory,
  CalendarEvent,
  DailyLogComment,
  DailyLogOutcome,
  DeliverableStatus,
  ImportanceLevel,
  Profile,
  ProjectPhase,
  ProjectPlatform,
  ProjectStatus,
  TaskStatus,
} from "@/types/database";

export type CalendarExportScope = "full" | "schedule" | "performance";

export interface ExportProjectRecord {
  id: string;
  title: string;
  description: string;
  client_name: string;
  phase: ProjectPhase;
  platform: ProjectPlatform;
  activity: string;
  status_note: string;
  status: ProjectStatus;
  importance: ImportanceLevel;
  start_date: string | null;
  due_date: string | null;
}

export interface ExportProjectMemberRecord {
  project_id: string;
  user_id: string;
  role_name?: string;
}

export interface ExportTaskRecord {
  id: string;
  project_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  importance: ImportanceLevel;
  start_date: string | null;
  due_date: string | null;
  reviewer_id: string | null;
  observations: string;
  project_title: string;
  project_client: string;
  project_phase: ProjectPhase;
  project_platform: ProjectPlatform;
}

export interface ExportDeliverableRecord {
  id: string;
  task_id: string;
  project_id: string;
  title: string;
  target_date: string;
  importance: ImportanceLevel;
  assignee_id: string | null;
  status: DeliverableStatus;
}

export interface ExportDailyLogRecord {
  id: string;
  project_id: string | null;
  task_id: string | null;
  deliverable_id: string | null;
  user_id: string;
  log_date: string;
  outcome: DailyLogOutcome;
  reason: string;
  blocker_category: BlockerCategory;
  notes: string;
  is_extra?: boolean;
  extra_task_title?: string;
  affected_file?: string;
  project_title?: string | null;
  project_client?: string | null;
  task_title?: string | null;
  deliverable_title?: string | null;
}

export interface CalendarExportInput {
  startDate: string;
  endDate: string;
  scope: CalendarExportScope;
  generatedBy: string;
  generatedAt?: Date;
  filters: {
    department?: string;
    projectId?: string;
    projectTitle?: string;
    includeCompleted: boolean;
  };
  profiles: Profile[];
  projects: ExportProjectRecord[];
  projectMembers: ExportProjectMemberRecord[];
  tasks: ExportTaskRecord[];
  taskAssignees: { task_id: string; user_id: string }[];
  deliverables: ExportDeliverableRecord[];
  events: CalendarEvent[];
  dailyLogs: ExportDailyLogRecord[];
  dailyLogComments: DailyLogComment[];
}

// Paleta corporativa CoPlanner (ARGB sin #)
const COLOR = {
  brandDark: "FF0F5C4D",
  brandSubtle: "FFD1FAE5",
  brandText: "FF065F46",
  headerSlate: "FF1E293B",
  zebra: "FFF8FAFC",
  white: "FFFFFFFF",
  border: "FFE2E8F0",
  borderStrong: "FFCBD5E1",
  totalsBg: "FFF1F5F9",
  textDark: "FF0F172A",
  textMuted: "FF475569",
  greenBg: "FFDCFCE7",
  greenText: "FF166534",
  amberBg: "FFFEF3C7",
  amberText: "FF92400E",
  redBg: "FFFEE2E2",
  redText: "FF991B1B",
  cyanBg: "FFE0F2FE",
  cyanText: "FF075985",
  violetBg: "FFEDE9FE",
  violetText: "FF5B21B6",
  skyBg: "FFE0F2FE",
  skyText: "FF0369A1",
  orangeBg: "FFFFEDD5",
  orangeText: "FF9A3412",
  slateBg: "FFE2E8F0",
  slateText: "FF1E293B",
  neutralBg: "FFF1F5F9",
  neutralText: "FF334155",
  metaBg: "FFF0FDF4",
} as const;

const FONT_NAME = "Calibri";

const SCOPE_LABELS: Record<CalendarExportScope, string> = {
  full: "Reporte completo (Programación + Desempeño + Bitácoras)",
  schedule: "Solo programación mensual (Proyectos y Tareas)",
  performance: "Solo desempeño de colaboradores, bitácoras y eventos",
};

const WEEKDAY_SHORT_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

export const SHEET_NAMES = {
  summary: "Resumen Ejecutivo",
  schedule: "Programación Mensual",
  performance: "Desempeño Colaboradores",
  dailyGrid: "Agenda Diaria",
  logs: "Bitácoras y Causas",
  events: "Eventos y Ausencias",
} as const;

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function formatIsoUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function formatDisplayDateTime(date: Date): string {
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${d}/${m}/${y} ${hh}:${mm}`;
}

export function getInclusiveDayCount(startDate: string, endDate: string): number {
  const start = parseIsoUtc(startDate).getTime();
  const end = parseIsoUtc(endDate).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 0;
  return Math.floor((end - start) / 86400000) + 1;
}

function eachIsoDay(startDate: string, endDate: string): string[] {
  const days: string[] = [];
  const start = parseIsoUtc(startDate);
  const end = parseIsoUtc(endDate);
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime()) {
    days.push(formatIsoUtc(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export function getCalendarExportSheetNames(
  scope: CalendarExportScope,
  startDate: string,
  endDate: string
): string[] {
  const names: string[] = [SHEET_NAMES.summary];
  if (scope === "full" || scope === "schedule") {
    names.push(SHEET_NAMES.schedule);
  }
  if (scope === "full" || scope === "performance") {
    names.push(SHEET_NAMES.performance);
    if (getInclusiveDayCount(startDate, endDate) <= 31) {
      names.push(SHEET_NAMES.dailyGrid);
    }
    names.push(SHEET_NAMES.logs);
    names.push(SHEET_NAMES.events);
  }
  return names;
}

function normalizeDepartment(dept?: string | null): string {
  return (dept || "").trim() || "Sin área asignada";
}

function overlapsPeriod(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  periodStart: string,
  periodEnd: string
): boolean {
  const s = startDate || endDate;
  const e = endDate || startDate;
  if (!s || !e) return false;
  return s <= periodEnd && e >= periodStart;
}

function clampDaysInPeriod(
  startDate: string,
  endDate: string,
  periodStart: string,
  periodEnd: string
): string[] {
  const s = startDate > periodStart ? startDate : periodStart;
  const e = endDate < periodEnd ? endDate : periodEnd;
  if (e < s) return [];
  return eachIsoDay(s, e);
}

function colLetter(colNumber: number): string {
  let n = colNumber;
  let result = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function thinBorder(): Partial<ExcelJS.Borders> {
  const side: Partial<ExcelJS.Border> = { style: "thin", color: { argb: COLOR.border } };
  return { top: side, left: side, bottom: side, right: side };
}

function totalsBorder(): Partial<ExcelJS.Borders> {
  return {
    top: { style: "medium", color: { argb: COLOR.brandDark } },
    bottom: { style: "thin", color: { argb: COLOR.borderStrong } },
    left: { style: "thin", color: { argb: COLOR.border } },
    right: { style: "thin", color: { argb: COLOR.border } },
  };
}

function solidFill(argb: string): ExcelJS.Fill {
  return { type: "pattern", pattern: "solid", fgColor: { argb } };
}

function configurePrintSetup(ws: ExcelJS.Worksheet) {
  ws.pageSetup = {
    orientation: "landscape",
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };
  ws.headerFooter.oddFooter = "&LCoPlanner · Reporte Corporativo&RPágina &P de &N";
}

function addBanner(
  ws: ExcelJS.Worksheet,
  columnCount: number,
  title: string,
  subtitle: string
) {
  const endCol = colLetter(Math.max(1, columnCount));
  ws.mergeCells(`A1:${endCol}1`);
  const titleCell = ws.getCell("A1");
  titleCell.value = title;
  titleCell.font = { name: FONT_NAME, size: 14, bold: true, color: { argb: COLOR.white } };
  titleCell.fill = solidFill(COLOR.brandDark);
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells(`A2:${endCol}2`);
  const subCell = ws.getCell("A2");
  subCell.value = subtitle;
  subCell.font = { name: FONT_NAME, size: 10, italic: false, color: { argb: COLOR.brandSubtle } };
  subCell.fill = solidFill(COLOR.brandDark);
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 19;

  ws.getRow(3).height = 8;
}

function styleHeaderRow(
  row: ExcelJS.Row,
  colCount: number,
  bgColor: string = COLOR.headerSlate
) {
  row.height = 26;
  for (let c = 1; c <= colCount; c += 1) {
    const cell = row.getCell(c);
    cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR.white } };
    cell.fill = solidFill(bgColor);
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = thinBorder();
  }
}

function applyBadge(cell: ExcelJS.Cell, bg: string, fg: string, bold = true) {
  cell.fill = solidFill(bg);
  cell.font = { name: FONT_NAME, size: 9.5, bold, color: { argb: fg } };
  cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
}

function getStatusBadgeColors(label: string): { bg: string; fg: string } {
  const lower = label.toLowerCase();
  if (lower.includes("no cumplido") || lower.includes("bloquead") || lower.includes("cancelad")) {
    return { bg: COLOR.redBg, fg: COLOR.redText };
  }
  if (lower.includes("cumplido") || lower.includes("completad")) {
    return { bg: COLOR.greenBg, fg: COLOR.greenText };
  }
  if (lower.includes("parcial") || lower.includes("pausa")) {
    return { bg: COLOR.amberBg, fg: COLOR.amberText };
  }
  if (lower.includes("revisión") || lower.includes("revision")) {
    return { bg: COLOR.violetBg, fg: COLOR.violetText };
  }
  if (lower.includes("progreso")) {
    return { bg: COLOR.slateBg, fg: COLOR.slateText };
  }
  return { bg: COLOR.neutralBg, fg: COLOR.neutralText };
}

function getPriorityBadgeColors(level: ImportanceLevel): { bg: string; fg: string } {
  if (level === "critica") return { bg: COLOR.redBg, fg: COLOR.redText };
  if (level === "alta") return { bg: COLOR.amberBg, fg: COLOR.amberText };
  if (level === "media") return { bg: COLOR.slateBg, fg: COLOR.slateText };
  return { bg: COLOR.neutralBg, fg: COLOR.neutralText };
}

function getComplianceBadgeColors(ratio: number): { bg: string; fg: string } {
  if (ratio >= 0.85) return { bg: COLOR.greenBg, fg: COLOR.greenText };
  if (ratio >= 0.6) return { bg: COLOR.amberBg, fg: COLOR.amberText };
  return { bg: COLOR.redBg, fg: COLOR.redText };
}

function estimateRowHeight(texts: Array<{ value: string; width: number }>, minHeight = 20): number {
  let maxLines = 1;
  for (const item of texts) {
    if (!item.value) continue;
    const charsPerLine = Math.max(8, Math.floor(item.width * 1.15));
    const segments = item.value.split(/\r?\n/);
    let lines = 0;
    for (const seg of segments) {
      lines += Math.max(1, Math.ceil(seg.length / charsPerLine));
    }
    if (lines > maxLines) maxLines = lines;
  }
  return Math.min(180, Math.max(minHeight, maxLines * 14.5 + 7));
}

function autoFitColumns(
  ws: ExcelJS.Worksheet,
  headerRowIdx: number,
  colSpecs: Array<{ min: number; max: number }>,
  lastRowIdx: number
) {
  colSpecs.forEach((spec, idx) => {
    const colNum = idx + 1;
    let maxLen = spec.min;
    for (let r = headerRowIdx; r <= lastRowIdx; r += 1) {
      const val = ws.getRow(r).getCell(colNum).value;
      let text = "";
      if (typeof val === "string") text = val;
      else if (typeof val === "number") text = String(val);
      else if (val instanceof Date) text = "00/00/0000";
      const longestLine = text
        .split(/\r?\n/)
        .reduce((acc, line) => Math.max(acc, line.length), 0);
      if (longestLine + 3 > maxLen) maxLen = longestLine + 3;
    }
    ws.getColumn(colNum).width = Math.min(spec.max, Math.max(spec.min, maxLen));
  });
}

function addEmptyNoticeRow(
  ws: ExcelJS.Worksheet,
  rowIdx: number,
  colCount: number,
  message: string
) {
  ws.mergeCells(rowIdx, 1, rowIdx, colCount);
  const cell = ws.getCell(rowIdx, 1);
  cell.value = message;
  cell.font = { name: FONT_NAME, size: 10, italic: true, color: { argb: COLOR.textMuted } };
  cell.fill = solidFill(COLOR.zebra);
  cell.alignment = { vertical: "middle", horizontal: "center" };
  cell.border = thinBorder();
  ws.getRow(rowIdx).height = 24;
}

function formatFilterSubtitle(input: CalendarExportInput): string {
  const parts = [
    `Período: ${formatDisplayDate(input.startDate)} al ${formatDisplayDate(input.endDate)}`,
    `Área: ${input.filters.department || "Todas"}`,
    `Proyecto: ${input.filters.projectTitle || "Todos"}`,
    `Completados: ${input.filters.includeCompleted ? "Incluidos" : "Ocultos"}`,
  ];
  return parts.join("  |  ");
}

function taskProgressRatio(
  task: ExportTaskRecord,
  deliverables: ExportDeliverableRecord[]
): number {
  if (deliverables.length > 0) {
    const score =
      deliverables.reduce(
        (acc, d) => acc + (d.status === "cumplido" ? 1 : d.status === "parcial" ? 0.5 : 0),
        0
      ) / deliverables.length;
    return score;
  }
  if (task.status === "completada") return 1;
  if (task.status === "en_revision") return 0.75;
  if (task.status === "en_progreso") return 0.35;
  return 0;
}

export async function buildCalendarExcelBuffer(
  input: CalendarExportInput
): Promise<Buffer> {
  const generatedAt = input.generatedAt || new Date();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = input.generatedBy || "CoPlanner";
  workbook.created = generatedAt;
  workbook.modified = generatedAt;
  workbook.company = "CoPlanner";
  workbook.subject = `Reporte de Calendario y Desempeño (${input.startDate} a ${input.endDate})`;

  const subtitle = formatFilterSubtitle(input);
  const deptFilter = (input.filters.department || "").trim();
  const projectFilter = (input.filters.projectId || "").trim();
  const includeCompleted = input.filters.includeCompleted;

  const profMap = new Map(input.profiles.map((p) => [p.id, p]));
  const projectMap = new Map(input.projects.map((p) => [p.id, p]));

  const deptOrderList = [...DEPARTMENT_PRESETS] as string[];
  const sortByDeptAndName = (a: Profile, b: Profile) => {
    const da = normalizeDepartment(a.department);
    const db = normalizeDepartment(b.department);
    const ia = deptOrderList.indexOf(da);
    const ib = deptOrderList.indexOf(db);
    if (ia !== ib) {
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    }
    const cmp = da.localeCompare(db, "es");
    if (cmp !== 0) return cmp;
    return a.full_name.localeCompare(b.full_name, "es");
  };

  // Índices relacionales
  const membersByProject = new Map<string, ExportProjectMemberRecord[]>();
  for (const pm of input.projectMembers) {
    const arr = membersByProject.get(pm.project_id) || [];
    arr.push(pm);
    membersByProject.set(pm.project_id, arr);
  }

  const assigneesByTask = new Map<string, Profile[]>();
  const assigneeIdsByTask = new Map<string, Set<string>>();
  for (const row of input.taskAssignees) {
    const prof = profMap.get(row.user_id);
    if (prof) {
      const list = assigneesByTask.get(row.task_id) || [];
      list.push(prof);
      assigneesByTask.set(row.task_id, list);
    }
    const idSet = assigneeIdsByTask.get(row.task_id) || new Set<string>();
    idSet.add(row.user_id);
    assigneeIdsByTask.set(row.task_id, idSet);
  }

  const delivsByProject = new Map<string, ExportDeliverableRecord[]>();
  const delivsByTask = new Map<string, ExportDeliverableRecord[]>();
  for (const d of input.deliverables) {
    const pArr = delivsByProject.get(d.project_id) || [];
    pArr.push(d);
    delivsByProject.set(d.project_id, pArr);
    const tArr = delivsByTask.get(d.task_id) || [];
    tArr.push(d);
    delivsByTask.set(d.task_id, tArr);
  }

  const tasksByProject = new Map<string, ExportTaskRecord[]>();
  for (const t of input.tasks) {
    const arr = tasksByProject.get(t.project_id) || [];
    arr.push(t);
    tasksByProject.set(t.project_id, arr);
  }

  const commentsByLog = new Map<string, DailyLogComment[]>();
  for (const c of input.dailyLogComments) {
    const arr = commentsByLog.get(c.daily_log_id) || [];
    arr.push(c);
    commentsByLog.set(c.daily_log_id, arr);
  }

  // Colaboradores activos filtrados por área
  const activeUsers = input.profiles
    .filter((u) => u.is_active)
    .filter((u) => !deptFilter || normalizeDepartment(u.department) === deptFilter)
    .sort(sortByDeptAndName);

  // Helper para comprobar área de proyecto/tarea
  const matchesDeptUserSet = (userIds: Iterable<string>) => {
    if (!deptFilter) return true;
    for (const uid of userIds) {
      const p = profMap.get(uid);
      if (p && normalizeDepartment(p.department) === deptFilter) return true;
    }
    return false;
  };

  // Datos filtrados al período
  const filteredTasks = input.tasks.filter((t) => {
    if (!overlapsPeriod(t.start_date, t.due_date, input.startDate, input.endDate)) {
      return false;
    }
    if (projectFilter && t.project_id !== projectFilter) return false;
    if (!includeCompleted && t.status === "completada") return false;
    if (deptFilter) {
      const aIds = assigneeIdsByTask.get(t.id);
      if (!aIds || !matchesDeptUserSet(aIds)) return false;
    }
    return true;
  });

  const filteredProjects = input.projects.filter((p) => {
    if (!overlapsPeriod(p.start_date, p.due_date, input.startDate, input.endDate)) {
      return false;
    }
    if (projectFilter && p.id !== projectFilter) return false;
    if (!includeCompleted && (p.status === "completado" || p.status === "cancelado")) {
      return false;
    }
    if (deptFilter) {
      const pMembers = (membersByProject.get(p.id) || []).map((m) => m.user_id);
      const taskUsers = (tasksByProject.get(p.id) || []).flatMap((t) => [
        ...(assigneeIdsByTask.get(t.id) || []),
      ]);
      if (!matchesDeptUserSet([...pMembers, ...taskUsers])) return false;
    }
    return true;
  });

  const filteredLogs = input.dailyLogs
    .filter((l) => l.log_date >= input.startDate && l.log_date <= input.endDate)
    .filter((l) => {
      if (projectFilter && l.project_id !== projectFilter) return false;
      if (deptFilter) {
        const author = profMap.get(l.user_id);
        if (!author || normalizeDepartment(author.department) !== deptFilter) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.log_date !== b.log_date) return b.log_date.localeCompare(a.log_date);
      const pa = profMap.get(a.user_id)?.full_name || "";
      const pb = profMap.get(b.user_id)?.full_name || "";
      return pa.localeCompare(pb, "es");
    });

  const filteredEvents = input.events
    .filter((ev) => overlapsPeriod(ev.start_date, ev.end_date, input.startDate, input.endDate))
    .filter((ev) => {
      if (projectFilter && ev.project_id !== projectFilter) return false;
      if (deptFilter && ev.user_id) {
        const u = profMap.get(ev.user_id);
        if (!u || normalizeDepartment(u.department) !== deptFilter) return false;
      }
      return true;
    })
    .sort((a, b) => a.start_date.localeCompare(b.start_date));

  const dayCount = getInclusiveDayCount(input.startDate, input.endDate);
  const days = dayCount <= 31 ? eachIsoDay(input.startDate, input.endDate) : [];

  const includeSchedule = input.scope === "full" || input.scope === "schedule";
  const includePerformance = input.scope === "full" || input.scope === "performance";
  const includeDailyGrid = includePerformance && dayCount <= 31;

  // Métricas por colaborador (usadas en Resumen y Desempeño)
  interface UserPerfStats {
    user: Profile;
    department: string;
    tasksCount: number;
    tasksCompleted: number;
    cumplido: number;
    parcial: number;
    noCumplido: number;
    extraLogs: number;
    absenceDays: number;
    meetingEvents: number;
    topReasons: string;
  }

  const userStats: UserPerfStats[] = activeUsers.map((user) => {
    const uTasks = filteredTasks.filter((t) => assigneeIdsByTask.get(t.id)?.has(user.id));
    const uTasksCompleted = uTasks.filter((t) => t.status === "completada").length;
    const uLogs = filteredLogs.filter((l) => l.user_id === user.id);
    const uScheduledLogs = uLogs.filter((l) => !l.is_extra);
    const cumplido = uScheduledLogs.filter((l) => l.outcome === "cumplido").length;
    const parcial = uScheduledLogs.filter((l) => l.outcome === "parcial").length;
    const noCumplido = uScheduledLogs.filter((l) => l.outcome === "no_cumplido").length;
    const extraLogs = uLogs.filter((l) => l.is_extra).length;

    const absDaySet = new Set<string>();
    let meetingEvents = 0;
    for (const ev of filteredEvents) {
      const applies = ev.user_id === user.id || ev.user_id === null;
      if (!applies) continue;
      if (CALENDAR_EVENT_META[ev.event_type]?.isAbsence) {
        for (const iso of clampDaysInPeriod(
          ev.start_date,
          ev.end_date,
          input.startDate,
          input.endDate
        )) {
          absDaySet.add(iso);
        }
      } else {
        meetingEvents += 1;
      }
    }

    const reasonCounts = new Map<string, number>();
    for (const l of uScheduledLogs) {
      if (l.outcome === "cumplido") continue;
      const cat =
        l.blocker_category && l.blocker_category !== "ninguno"
          ? BLOCKER_CATEGORY_LABEL[l.blocker_category]
          : (l.reason || "").trim().slice(0, 48);
      if (!cat) continue;
      reasonCounts.set(cat, (reasonCounts.get(cat) || 0) + 1);
    }
    const topReasons = Array.from(reasonCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([label, count]) => (count > 1 ? `${label} (${count})` : label))
      .join("; ");

    return {
      user,
      department: normalizeDepartment(user.department),
      tasksCount: uTasks.length,
      tasksCompleted: uTasksCompleted,
      cumplido,
      parcial,
      noCumplido,
      extraLogs,
      absenceDays: absDaySet.size,
      meetingEvents,
      topReasons,
    };
  });

  // =========================================================================
  // HOJA 1: Resumen Ejecutivo
  // =========================================================================
  const wsSummary = workbook.addWorksheet(SHEET_NAMES.summary, {
    properties: { tabColor: { argb: COLOR.brandDark } },
    views: [{ showGridLines: true }],
  });
  configurePrintSetup(wsSummary);
  addBanner(wsSummary, 9, "COPLANNER · RESUMEN EJECUTIVO DE CALENDARIO Y DESEMPEÑO", subtitle);

  // Bloque de metadatos
  const metaRows: Array<[string, string, string, string]> = [
    [
      "Período consultado",
      `${formatDisplayDate(input.startDate)} al ${formatDisplayDate(input.endDate)} (${dayCount} días)`,
      "Emitido por",
      input.generatedBy,
    ],
    ["Alcance del reporte", SCOPE_LABELS[input.scope], "Fecha de emisión", formatDisplayDateTime(generatedAt)],
    [
      "Filtro de área",
      deptFilter || "Todas las áreas",
      "Filtro de proyecto",
      input.filters.projectTitle || "Todos los proyectos",
    ],
    [
      "Tareas/Proyectos completados",
      includeCompleted ? "Incluidos" : "Ocultos",
      "Colaboradores incluidos",
      `${activeUsers.length} activos`,
    ],
  ];

  metaRows.forEach(([k1, v1, k2, v2], i) => {
    const r = 4 + i;
    wsSummary.getCell(r, 1).value = k1;
    wsSummary.getCell(r, 1).font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.brandText } };
    wsSummary.getCell(r, 1).fill = solidFill(COLOR.metaBg);
    wsSummary.getCell(r, 1).border = thinBorder();
    wsSummary.getCell(r, 1).alignment = { vertical: "middle", indent: 1 };

    wsSummary.mergeCells(r, 2, r, 5);
    const vc1 = wsSummary.getCell(r, 2);
    vc1.value = v1;
    vc1.font = { name: FONT_NAME, size: 9.5, color: { argb: COLOR.textDark } };
    vc1.fill = solidFill(COLOR.white);
    vc1.border = thinBorder();
    vc1.alignment = { vertical: "middle", wrapText: true, indent: 1 };

    wsSummary.getCell(r, 6).value = k2;
    wsSummary.getCell(r, 6).font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.brandText } };
    wsSummary.getCell(r, 6).fill = solidFill(COLOR.metaBg);
    wsSummary.getCell(r, 6).border = thinBorder();
    wsSummary.getCell(r, 6).alignment = { vertical: "middle", indent: 1 };

    wsSummary.mergeCells(r, 7, r, 9);
    const vc2 = wsSummary.getCell(r, 7);
    vc2.value = v2;
    vc2.font = { name: FONT_NAME, size: 9.5, color: { argb: COLOR.textDark } };
    vc2.fill = solidFill(COLOR.white);
    vc2.border = thinBorder();
    vc2.alignment = { vertical: "middle", wrapText: true, indent: 1 };

    wsSummary.getRow(r).height = 20;
  });

  // Sección KPIs
  wsSummary.getRow(8).height = 10;
  wsSummary.mergeCells("A9:I9");
  const kpiTitle = wsSummary.getCell("A9");
  kpiTitle.value = "INDICADORES CLAVE DEL PERÍODO";
  kpiTitle.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR.white } };
  kpiTitle.fill = solidFill(COLOR.brandDark);
  kpiTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(9).height = 23;

  const schedLogsAll = filteredLogs.filter((l) => !l.is_extra);
  const kpiCumplido = schedLogsAll.filter((l) => l.outcome === "cumplido").length;
  const kpiParcial = schedLogsAll.filter((l) => l.outcome === "parcial").length;
  const kpiNoCumplido = schedLogsAll.filter((l) => l.outcome === "no_cumplido").length;
  const kpiExtra = filteredLogs.filter((l) => l.is_extra).length;
  const kpiAbsences = filteredEvents.filter(
    (ev) => CALENDAR_EVENT_META[ev.event_type]?.isAbsence
  ).length;
  const kpiMeetings = filteredEvents.length - kpiAbsences;
  const kpiCompletedTasks = filteredTasks.filter((t) => t.status === "completada").length;

  const kpiCards: Array<{ label: string; value: number | ExcelJS.CellFormulaValue; numFmt?: string; tint?: string }> = [
    { label: "Proyectos en período", value: filteredProjects.length, numFmt: "#,##0" },
    { label: "Tareas programadas", value: filteredTasks.length, numFmt: "#,##0" },
    { label: "Tareas completadas", value: kpiCompletedTasks, numFmt: "#,##0", tint: COLOR.greenBg },
    { label: "Reportes: Cumplido", value: kpiCumplido, numFmt: "#,##0", tint: COLOR.greenBg },
    { label: "Reportes: Parcial", value: kpiParcial, numFmt: "#,##0", tint: COLOR.amberBg },
    { label: "Reportes: No cumplido", value: kpiNoCumplido, numFmt: "#,##0", tint: COLOR.redBg },
    {
      label: "% Cumplimiento general",
      value: { formula: `IFERROR((D11+E11*0.5)/(D11+E11+F11),0)` },
      numFmt: "0.0%",
      tint: COLOR.brandSubtle,
    },
    { label: "Bitácoras extra", value: kpiExtra, numFmt: "#,##0", tint: COLOR.cyanBg },
    { label: "Eventos / Ausencias", value: kpiMeetings + kpiAbsences, numFmt: "#,##0", tint: COLOR.violetBg },
  ];

  wsSummary.getRow(10).height = 28;
  wsSummary.getRow(11).height = 30;
  kpiCards.forEach((card, i) => {
    const col = i + 1;
    const lblCell = wsSummary.getCell(10, col);
    lblCell.value = card.label;
    lblCell.font = { name: FONT_NAME, size: 9, bold: true, color: { argb: COLOR.textMuted } };
    lblCell.fill = solidFill(COLOR.totalsBg);
    lblCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    lblCell.border = thinBorder();

    const valCell = wsSummary.getCell(11, col);
    valCell.value = card.value;
    valCell.font = { name: FONT_NAME, size: 15, bold: true, color: { argb: COLOR.brandDark } };
    valCell.fill = solidFill(card.tint || COLOR.white);
    valCell.alignment = { vertical: "middle", horizontal: "center" };
    valCell.border = thinBorder();
    if (card.numFmt) valCell.numFmt = card.numFmt;
  });

  // Sección Resumen por Área / Departamento
  wsSummary.getRow(12).height = 12;
  wsSummary.mergeCells("A13:I13");
  const deptBanner = wsSummary.getCell("A13");
  deptBanner.value = "RESUMEN POR ÁREA / DEPARTAMENTO";
  deptBanner.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR.white } };
  deptBanner.fill = solidFill(COLOR.brandDark);
  deptBanner.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(13).height = 23;

  const deptHeaders = [
    "Área / Departamento",
    "Colaboradores",
    "Tareas asignadas",
    "Cumplido",
    "Parcial",
    "No cumplido",
    "% Cumplimiento",
    "Bitácoras Extra",
    "Días con ausencia",
  ];
  const deptHeaderRow = wsSummary.getRow(14);
  deptHeaders.forEach((h, idx) => {
    deptHeaderRow.getCell(idx + 1).value = h;
  });
  styleHeaderRow(deptHeaderRow, deptHeaders.length, COLOR.headerSlate);

  const deptMap = new Map<
    string,
    {
      users: number;
      tasks: number;
      cumplido: number;
      parcial: number;
      noCumplido: number;
      extra: number;
      absenceDays: number;
    }
  >();

  for (const st of userStats) {
    const curr = deptMap.get(st.department) || {
      users: 0,
      tasks: 0,
      cumplido: 0,
      parcial: 0,
      noCumplido: 0,
      extra: 0,
      absenceDays: 0,
    };
    curr.users += 1;
    curr.tasks += st.tasksCount;
    curr.cumplido += st.cumplido;
    curr.parcial += st.parcial;
    curr.noCumplido += st.noCumplido;
    curr.extra += st.extraLogs;
    curr.absenceDays += st.absenceDays;
    deptMap.set(st.department, curr);
  }

  const deptEntries = Array.from(deptMap.entries()).sort((a, b) => {
    const ia = deptOrderList.indexOf(a[0]);
    const ib = deptOrderList.indexOf(b[0]);
    if (ia !== ib) {
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    }
    return a[0].localeCompare(b[0], "es");
  });

  const deptStartRow = 15;
  if (deptEntries.length === 0) {
    addEmptyNoticeRow(
      wsSummary,
      deptStartRow,
      deptHeaders.length,
      "No hay colaboradores activos que coincidan con los filtros seleccionados."
    );
  } else {
    deptEntries.forEach(([deptName, vals], i) => {
      const r = deptStartRow + i;
      const row = wsSummary.getRow(r);
      const bg = i % 2 === 0 ? COLOR.white : COLOR.zebra;
      row.height = 21;

      row.getCell(1).value = deptName;
      row.getCell(2).value = vals.users;
      row.getCell(3).value = vals.tasks;
      row.getCell(4).value = vals.cumplido;
      row.getCell(5).value = vals.parcial;
      row.getCell(6).value = vals.noCumplido;
      row.getCell(7).value = {
        formula: `IF((D${r}+E${r}+F${r})=0,0,(D${r}+E${r}*0.5)/(D${r}+E${r}+F${r}))`,
      };
      row.getCell(8).value = vals.extra;
      row.getCell(9).value = vals.absenceDays;

      for (let c = 1; c <= 9; c += 1) {
        const cell = row.getCell(c);
        cell.font = { name: FONT_NAME, size: 10, color: { argb: COLOR.textDark } };
        cell.fill = solidFill(bg);
        cell.border = thinBorder();
        cell.alignment = {
          vertical: "middle",
          horizontal: c === 1 ? "left" : "center",
          indent: c === 1 ? 1 : 0,
        };
      }
      row.getCell(1).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR.textDark } };
      row.getCell(7).numFmt = "0.0%";
      const totalRep = vals.cumplido + vals.parcial + vals.noCumplido;
      if (totalRep > 0) {
        const ratio = (vals.cumplido + vals.parcial * 0.5) / totalRep;
        const badge = getComplianceBadgeColors(ratio);
        applyBadge(row.getCell(7), badge.bg, badge.fg);
      }
    });

    const deptEndRow = deptStartRow + deptEntries.length - 1;
    const totalRowIdx = deptEndRow + 1;
    const totRow = wsSummary.getRow(totalRowIdx);
    totRow.height = 23;
    totRow.getCell(1).value = "TOTAL GENERAL";
    totRow.getCell(2).value = { formula: `SUM(B${deptStartRow}:B${deptEndRow})` };
    totRow.getCell(3).value = { formula: `SUM(C${deptStartRow}:C${deptEndRow})` };
    totRow.getCell(4).value = { formula: `SUM(D${deptStartRow}:D${deptEndRow})` };
    totRow.getCell(5).value = { formula: `SUM(E${deptStartRow}:E${deptEndRow})` };
    totRow.getCell(6).value = { formula: `SUM(F${deptStartRow}:F${deptEndRow})` };
    totRow.getCell(7).value = {
      formula: `IF((D${totalRowIdx}+E${totalRowIdx}+F${totalRowIdx})=0,0,(D${totalRowIdx}+E${totalRowIdx}*0.5)/(D${totalRowIdx}+E${totalRowIdx}+F${totalRowIdx}))`,
    };
    totRow.getCell(8).value = { formula: `SUM(H${deptStartRow}:H${deptEndRow})` };
    totRow.getCell(9).value = { formula: `SUM(I${deptStartRow}:I${deptEndRow})` };

    for (let c = 1; c <= 9; c += 1) {
      const cell = totRow.getCell(c);
      cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR.textDark } };
      cell.fill = solidFill(COLOR.totalsBg);
      cell.border = totalsBorder();
      cell.alignment = {
        vertical: "middle",
        horizontal: c === 1 ? "left" : "center",
        indent: c === 1 ? 1 : 0,
      };
    }
    totRow.getCell(7).numFmt = "0.0%";
  }

  wsSummary.getColumn(1).width = 25;
  for (let c = 2; c <= 9; c += 1) {
    wsSummary.getColumn(c).width = 16;
  }

  // Nota sobre hojas incluidas
  const noteRowIdx = deptStartRow + Math.max(1, deptEntries.length) + 2;
  wsSummary.mergeCells(noteRowIdx, 1, noteRowIdx, 9);
  const noteCell = wsSummary.getCell(noteRowIdx, 1);
  const sheetsText = getCalendarExportSheetNames(
    input.scope,
    input.startDate,
    input.endDate
  ).join(" · ");
  noteCell.value = `Hojas incluidas en este archivo: ${sheetsText}${
    includePerformance && !includeDailyGrid
      ? "  (Agenda Diaria omitida automáticamente porque el rango supera los 31 días)."
      : ""
  }`;
  noteCell.font = { name: FONT_NAME, size: 9, italic: true, color: { argb: COLOR.textMuted } };
  noteCell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  wsSummary.getRow(noteRowIdx).height = 20;

  // =========================================================================
  // HOJA 2: Programación Mensual
  // =========================================================================
  if (includeSchedule) {
    const ws = workbook.addWorksheet(SHEET_NAMES.schedule, {
      properties: { tabColor: { argb: "FF047857" } },
      views: [{ state: "frozen", ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws);

    const headers = [
      "Tipo",
      "Cliente",
      "Proyecto",
      "Fase",
      "Plataforma",
      "Actividad / Tarea",
      "Área(s)",
      "Responsable(s) y Rol",
      "Revisor / Coordinador",
      "Fecha Inicio",
      "Fecha Entrega",
      "Estado",
      "Prioridad",
      "Avance",
      "Observaciones / Nota de estado",
    ];
    addBanner(ws, headers.length, "COPLANNER · PROGRAMACIÓN MENSUAL DE PROYECTOS Y TAREAS", subtitle);

    const hRow = ws.getRow(4);
    headers.forEach((h, idx) => {
      hRow.getCell(idx + 1).value = h;
    });
    styleHeaderRow(hRow, headers.length, COLOR.headerSlate);

    interface ScheduleRowData {
      sortDate: string;
      isProject: boolean;
      tipo: string;
      cliente: string;
      proyecto: string;
      fase: string;
      plataforma: string;
      actividad: string;
      areas: string;
      responsables: string;
      revisor: string;
      inicio: string | null;
      entrega: string | null;
      estado: string;
      prioridad: ImportanceLevel;
      avance: number;
      observaciones: string;
    }

    const rows: ScheduleRowData[] = [];

    for (const p of filteredProjects) {
      const pMembers = membersByProject.get(p.id) || [];
      const memberDeptSet = new Set<string>();
      const memberLabels = pMembers
        .map((m) => {
          const prof = profMap.get(m.user_id);
          if (!prof) return null;
          memberDeptSet.add(normalizeDepartment(prof.department));
          return m.role_name ? `${prof.full_name} (${m.role_name})` : prof.full_name;
        })
        .filter((v): v is string => Boolean(v));

      const pTasks = tasksByProject.get(p.id) || [];
      const pDelivs = delivsByProject.get(p.id) || [];
      const progress = calculateProjectProgress(pTasks, pDelivs) / 100;

      rows.push({
        sortDate: p.due_date || p.start_date || input.startDate,
        isProject: true,
        tipo: "Proyecto",
        cliente: p.client_name || "—",
        proyecto: p.title,
        fase: PROJECT_PHASE_META[p.phase]?.label || p.phase,
        plataforma: PROJECT_PLATFORM_META[p.platform]?.label || p.platform,
        actividad: p.activity || p.description || "—",
        areas: Array.from(memberDeptSet).join(", ") || "—",
        responsables: memberLabels.join("\n") || "Sin asignar",
        revisor: "—",
        inicio: p.start_date,
        entrega: p.due_date,
        estado: PROJECT_STATUS_META[p.status]?.label || p.status,
        prioridad: p.importance,
        avance: progress,
        observaciones: p.status_note || p.description || "",
      });
    }

    for (const t of filteredTasks) {
      const tAssignees = assigneesByTask.get(t.id) || [];
      const deptSet = new Set<string>();
      const roleMap = new Map(
        (membersByProject.get(t.project_id) || []).map((m) => [m.user_id, m.role_name || ""])
      );
      const assigneeLabels = tAssignees.map((prof) => {
        deptSet.add(normalizeDepartment(prof.department));
        const rName = roleMap.get(prof.id);
        return rName ? `${prof.full_name} (${rName})` : prof.full_name;
      });
      const reviewer = t.reviewer_id ? profMap.get(t.reviewer_id) : null;
      const tDelivs = delivsByTask.get(t.id) || [];

      rows.push({
        sortDate: t.due_date || t.start_date || input.startDate,
        isProject: false,
        tipo: "Tarea",
        cliente: t.project_client || "—",
        proyecto: t.project_title,
        fase: PROJECT_PHASE_META[t.project_phase]?.label || t.project_phase,
        plataforma: PROJECT_PLATFORM_META[t.project_platform]?.label || t.project_platform,
        actividad: t.title,
        areas: Array.from(deptSet).join(", ") || "—",
        responsables: assigneeLabels.join("\n") || "Sin asignar",
        revisor: reviewer?.full_name || "—",
        inicio: t.start_date,
        entrega: t.due_date,
        estado: TASK_STATUS_META[t.status]?.label || t.status,
        prioridad: t.importance,
        avance: taskProgressRatio(t, tDelivs),
        observaciones: t.observations || t.description || "",
      });
    }

    rows.sort((a, b) => {
      if (a.sortDate !== b.sortDate) return a.sortDate.localeCompare(b.sortDate);
      if (a.isProject !== b.isProject) return a.isProject ? -1 : 1;
      return a.proyecto.localeCompare(b.proyecto, "es");
    });

    const dataStart = 5;
    if (rows.length === 0) {
      addEmptyNoticeRow(
        ws,
        dataStart,
        headers.length,
        "No hay proyectos ni tareas programadas en el período y filtros seleccionados."
      );
    } else {
      rows.forEach((item, idx) => {
        const r = dataStart + idx;
        const row = ws.getRow(r);
        const bg = idx % 2 === 0 ? COLOR.white : COLOR.zebra;

        row.getCell(1).value = item.tipo;
        row.getCell(2).value = item.cliente;
        row.getCell(3).value = item.proyecto;
        row.getCell(4).value = item.fase;
        row.getCell(5).value = item.plataforma;
        row.getCell(6).value = item.actividad;
        row.getCell(7).value = item.areas;
        row.getCell(8).value = item.responsables;
        row.getCell(9).value = item.revisor;
        row.getCell(10).value = item.inicio ? parseIsoUtc(item.inicio) : "";
        row.getCell(11).value = item.entrega ? parseIsoUtc(item.entrega) : "";
        row.getCell(12).value = item.estado;
        row.getCell(13).value = IMPORTANCE_META[item.prioridad]?.label || item.prioridad;
        row.getCell(14).value = item.avance;
        row.getCell(15).value = item.observaciones;

        for (let c = 1; c <= headers.length; c += 1) {
          const cell = row.getCell(c);
          cell.font = {
            name: FONT_NAME,
            size: 9.5,
            bold: item.isProject && c === 3,
            color: { argb: COLOR.textDark },
          };
          cell.fill = solidFill(bg);
          cell.border = thinBorder();
          cell.alignment = {
            vertical: "middle",
            horizontal: [1, 4, 5, 10, 11, 12, 13, 14].includes(c) ? "center" : "left",
            wrapText: true,
          };
        }

        // Formato fechas y % avance
        if (item.inicio) row.getCell(10).numFmt = "dd/mm/yyyy";
        if (item.entrega) row.getCell(11).numFmt = "dd/mm/yyyy";
        row.getCell(14).numFmt = "0%";

        // Etiquetas semánticas
        if (item.isProject) {
          applyBadge(row.getCell(1), COLOR.brandSubtle, COLOR.brandText);
        } else {
          applyBadge(row.getCell(1), COLOR.slateBg, COLOR.slateText, false);
        }
        const statusColors = getStatusBadgeColors(item.estado);
        applyBadge(row.getCell(12), statusColors.bg, statusColors.fg);
        const prioColors = getPriorityBadgeColors(item.prioridad);
        applyBadge(row.getCell(13), prioColors.bg, prioColors.fg);

        row.height = estimateRowHeight([
          { value: item.actividad, width: 28 },
          { value: item.responsables, width: 26 },
          { value: item.observaciones, width: 32 },
          { value: item.proyecto, width: 24 },
        ]);
      });

      const dataEnd = dataStart + rows.length - 1;
      const totIdx = dataEnd + 1;
      const totRow = ws.getRow(totIdx);
      totRow.height = 23;
      totRow.getCell(1).value = "TOTAL";
      totRow.getCell(3).value = { formula: `COUNTA(A${dataStart}:A${dataEnd})` };
      totRow.getCell(3).numFmt = '#,##0" registros"';
      totRow.getCell(13).value = "Avance prom.";
      totRow.getCell(14).value = { formula: `AVERAGE(N${dataStart}:N${dataEnd})` };
      totRow.getCell(14).numFmt = "0.0%";

      for (let c = 1; c <= headers.length; c += 1) {
        const cell = totRow.getCell(c);
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR.textDark } };
        cell.fill = solidFill(COLOR.totalsBg);
        cell.border = totalsBorder();
        cell.alignment = {
          vertical: "middle",
          horizontal: c === 1 || c === 3 || c === 13 || c === 14 ? "center" : "left",
        };
      }
      ws.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: dataEnd, column: headers.length },
      };
    }

    autoFitColumns(
      ws,
      4,
      [
        { min: 11, max: 14 }, // Tipo
        { min: 16, max: 26 }, // Cliente
        { min: 20, max: 32 }, // Proyecto
        { min: 11, max: 14 }, // Fase
        { min: 13, max: 16 }, // Plataforma
        { min: 24, max: 38 }, // Actividad
        { min: 14, max: 24 }, // Área(s)
        { min: 24, max: 36 }, // Responsables
        { min: 18, max: 28 }, // Revisor
        { min: 13, max: 15 }, // Inicio
        { min: 13, max: 15 }, // Entrega
        { min: 14, max: 18 }, // Estado
        { min: 11, max: 14 }, // Prioridad
        { min: 10, max: 12 }, // Avance
        { min: 28, max: 46 }, // Observaciones
      ],
      Math.max(4, dataStart + rows.length - 1)
    );
  }

  // =========================================================================
  // HOJA 3: Desempeño Colaboradores
  // =========================================================================
  if (includePerformance) {
    const ws = workbook.addWorksheet(SHEET_NAMES.performance, {
      properties: { tabColor: { argb: "FF0284C7" } },
      views: [{ state: "frozen", ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws);

    const headers = [
      "Área / Departamento",
      "Colaborador",
      "Correo",
      "Tareas en período",
      "Tareas completadas",
      "Reportes Cumplido",
      "Reportes Parcial",
      "Reportes No cumplido",
      "% Cumplimiento",
      "Bitácoras Extra",
      "Días con Ausencia",
      "Reuniones / Visitas",
      "Principales causas / bloqueos",
    ];
    addBanner(ws, headers.length, "COPLANNER · DESEMPEÑO DE COLABORADORES", subtitle);

    const hRow = ws.getRow(4);
    headers.forEach((h, idx) => {
      hRow.getCell(idx + 1).value = h;
    });
    styleHeaderRow(hRow, headers.length, COLOR.headerSlate);

    const dataStart = 5;
    if (userStats.length === 0) {
      addEmptyNoticeRow(
        ws,
        dataStart,
        headers.length,
        "No hay colaboradores activos para mostrar en este período."
      );
    } else {
      userStats.forEach((st, idx) => {
        const r = dataStart + idx;
        const row = ws.getRow(r);
        const bg = idx % 2 === 0 ? COLOR.white : COLOR.zebra;

        row.getCell(1).value = st.department;
        row.getCell(2).value = st.user.full_name;
        row.getCell(3).value = st.user.email;
        row.getCell(4).value = st.tasksCount;
        row.getCell(5).value = st.tasksCompleted;
        row.getCell(6).value = st.cumplido;
        row.getCell(7).value = st.parcial;
        row.getCell(8).value = st.noCumplido;
        row.getCell(9).value = {
          formula: `IF((F${r}+G${r}+H${r})=0,0,(F${r}+G${r}*0.5)/(F${r}+G${r}+H${r}))`,
        };
        row.getCell(10).value = st.extraLogs;
        row.getCell(11).value = st.absenceDays;
        row.getCell(12).value = st.meetingEvents;
        row.getCell(13).value = st.topReasons || "—";

        for (let c = 1; c <= headers.length; c += 1) {
          const cell = row.getCell(c);
          cell.font = {
            name: FONT_NAME,
            size: 9.5,
            bold: c === 2,
            color: { argb: COLOR.textDark },
          };
          cell.fill = solidFill(bg);
          cell.border = thinBorder();
          cell.alignment = {
            vertical: "middle",
            horizontal: c >= 4 && c <= 12 ? "center" : "left",
            wrapText: true,
          };
        }
        row.getCell(9).numFmt = "0.0%";
        const totalRep = st.cumplido + st.parcial + st.noCumplido;
        if (totalRep > 0) {
          const badge = getComplianceBadgeColors((st.cumplido + st.parcial * 0.5) / totalRep);
          applyBadge(row.getCell(9), badge.bg, badge.fg);
        }
        if (st.extraLogs > 0) {
          applyBadge(row.getCell(10), COLOR.cyanBg, COLOR.cyanText);
        }
        if (st.absenceDays > 0) {
          applyBadge(row.getCell(11), COLOR.amberBg, COLOR.amberText);
        }

        row.height = estimateRowHeight([{ value: st.topReasons, width: 34 }], 21);
      });

      const dataEnd = dataStart + userStats.length - 1;
      const totIdx = dataEnd + 1;
      const totRow = ws.getRow(totIdx);
      totRow.height = 24;
      totRow.getCell(1).value = "TOTAL / PROMEDIO";
      totRow.getCell(2).value = `${userStats.length} colaboradores`;
      totRow.getCell(4).value = { formula: `SUM(D${dataStart}:D${dataEnd})` };
      totRow.getCell(5).value = { formula: `SUM(E${dataStart}:E${dataEnd})` };
      totRow.getCell(6).value = { formula: `SUM(F${dataStart}:F${dataEnd})` };
      totRow.getCell(7).value = { formula: `SUM(G${dataStart}:G${dataEnd})` };
      totRow.getCell(8).value = { formula: `SUM(H${dataStart}:H${dataEnd})` };
      totRow.getCell(9).value = {
        formula: `IF((F${totIdx}+G${totIdx}+H${totIdx})=0,0,(F${totIdx}+G${totIdx}*0.5)/(F${totIdx}+G${totIdx}+H${totIdx}))`,
      };
      totRow.getCell(10).value = { formula: `SUM(J${dataStart}:J${dataEnd})` };
      totRow.getCell(11).value = { formula: `SUM(K${dataStart}:K${dataEnd})` };
      totRow.getCell(12).value = { formula: `SUM(L${dataStart}:L${dataEnd})` };

      for (let c = 1; c <= headers.length; c += 1) {
        const cell = totRow.getCell(c);
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR.textDark } };
        cell.fill = solidFill(COLOR.totalsBg);
        cell.border = totalsBorder();
        cell.alignment = {
          vertical: "middle",
          horizontal: c >= 4 && c <= 12 ? "center" : "left",
        };
      }
      totRow.getCell(9).numFmt = "0.0%";

      ws.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: dataEnd, column: headers.length },
      };
    }

    autoFitColumns(
      ws,
      4,
      [
        { min: 18, max: 24 },
        { min: 22, max: 32 },
        { min: 22, max: 32 },
        { min: 13, max: 16 },
        { min: 13, max: 16 },
        { min: 13, max: 16 },
        { min: 13, max: 16 },
        { min: 14, max: 17 },
        { min: 14, max: 17 },
        { min: 12, max: 15 },
        { min: 13, max: 16 },
        { min: 13, max: 16 },
        { min: 30, max: 48 },
      ],
      Math.max(4, dataStart + userStats.length - 1)
    );
  }

  // =========================================================================
  // HOJA 4: Agenda Diaria (solo si rango <= 31 días)
  // =========================================================================
  if (includeDailyGrid) {
    const ws = workbook.addWorksheet(SHEET_NAMES.dailyGrid, {
      properties: { tabColor: { argb: "FF7C3AED" } },
      views: [{ state: "frozen", xSplit: 2, ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws);

    const totalCols = 2 + days.length;
    addBanner(ws, totalCols, "COPLANNER · AGENDA DIARIA DE COLABORADORES", subtitle);

    const hRow = ws.getRow(4);
    hRow.getCell(1).value = "Área";
    hRow.getCell(2).value = "Colaborador";
    days.forEach((iso, i) => {
      const dt = parseIsoUtc(iso);
      const dd = iso.slice(8, 10);
      const mm = iso.slice(5, 7);
      const wd = WEEKDAY_SHORT_ES[dt.getUTCDay()];
      hRow.getCell(3 + i).value = `${dd}/${mm}\n${wd}`;
    });
    styleHeaderRow(hRow, totalCols, COLOR.headerSlate);
    hRow.height = 30;

    // Pre-indexar logs por usuario+día
    const logsByUserDay = new Map<string, ExportDailyLogRecord[]>();
    for (const l of filteredLogs) {
      const key = `${l.user_id}|${l.log_date}`;
      const list = logsByUserDay.get(key) || [];
      list.push(l);
      logsByUserDay.set(key, list);
    }

    const dataStart = 5;
    if (activeUsers.length === 0) {
      addEmptyNoticeRow(
        ws,
        dataStart,
        totalCols,
        "No hay colaboradores activos para la matriz diaria."
      );
    } else {
      activeUsers.forEach((user, uIdx) => {
        const r = dataStart + uIdx;
        const row = ws.getRow(r);
        const baseBg = uIdx % 2 === 0 ? COLOR.white : COLOR.zebra;

        const cDept = row.getCell(1);
        cDept.value = normalizeDepartment(user.department);
        cDept.font = { name: FONT_NAME, size: 9, color: { argb: COLOR.textMuted } };
        cDept.fill = solidFill(baseBg);
        cDept.border = thinBorder();
        cDept.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

        const cUser = row.getCell(2);
        cUser.value = user.full_name;
        cUser.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.textDark } };
        cUser.fill = solidFill(baseBg);
        cUser.border = thinBorder();
        cUser.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

        let maxLinesInRow = 1;
        days.forEach((iso, dIdx) => {
          const cell = row.getCell(3 + dIdx);
          const lines: string[] = [];

          const dayEvents = filteredEvents.filter(
            (ev) =>
              (ev.user_id === user.id || ev.user_id === null) &&
              ev.start_date <= iso &&
              iso <= ev.end_date
          );
          const absenceEv = dayEvents.find((ev) => CALENDAR_EVENT_META[ev.event_type]?.isAbsence);
          const otherEvents = dayEvents.filter(
            (ev) => !CALENDAR_EVENT_META[ev.event_type]?.isAbsence
          );
          const dayLogs = logsByUserDay.get(`${user.id}|${iso}`) || [];
          const dayTasks = filteredTasks.filter((t) => {
            if (!assigneeIdsByTask.get(t.id)?.has(user.id)) return false;
            if (t.start_date && t.due_date) return t.start_date <= iso && iso <= t.due_date;
            return t.due_date === iso || t.start_date === iso;
          });

          if (absenceEv) {
            lines.push(`[${CALENDAR_EVENT_META[absenceEv.event_type].label}] ${absenceEv.title}`);
          }
          for (const ev of otherEvents.slice(0, 2)) {
            const label = CALENDAR_EVENT_META[ev.event_type]?.label || ev.event_type;
            lines.push(`${label}${ev.event_time ? ` ${ev.event_time}` : ""}: ${ev.title}`);
          }
          for (const t of dayTasks.slice(0, 2)) {
            lines.push(`• ${t.title}`);
          }
          if (dayTasks.length > 2) {
            lines.push(`+${dayTasks.length - 2} tarea(s)`);
          }
          for (const lg of dayLogs) {
            if (lg.is_extra) {
              const fileTag = lg.affected_file ? ` [${lg.affected_file}]` : "";
              lines.push(`★ Extra${fileTag}: ${lg.extra_task_title || "Trabajo adicional"}`);
            } else {
              const sym =
                lg.outcome === "cumplido" ? "✓" : lg.outcome === "parcial" ? "◐" : "✗";
              const title = lg.deliverable_title || lg.task_title || "Bitácora";
              const reasonText =
                lg.outcome !== "cumplido" && lg.reason ? ` (${lg.reason})` : "";
              lines.push(`${sym} ${title}${reasonText}`);
            }
          }

          cell.value = lines.join("\n");
          cell.border = thinBorder();
          cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
          cell.font = { name: FONT_NAME, size: 8.5, color: { argb: COLOR.textDark } };

          const hasNoCumplido = dayLogs.some((l) => !l.is_extra && l.outcome === "no_cumplido");
          const hasParcial = dayLogs.some((l) => !l.is_extra && l.outcome === "parcial");
          const hasCumplido = dayLogs.some((l) => !l.is_extra && l.outcome === "cumplido");
          const hasExtra = dayLogs.some((l) => l.is_extra);
          const dt = parseIsoUtc(iso);
          const isWeekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;

          if (absenceEv) {
            cell.fill = solidFill(
              absenceEv.event_type === "isss" ? COLOR.redBg : COLOR.amberBg
            );
          } else if (hasNoCumplido) {
            cell.fill = solidFill(COLOR.redBg);
          } else if (hasParcial) {
            cell.fill = solidFill(COLOR.amberBg);
          } else if (hasExtra) {
            cell.fill = solidFill(COLOR.cyanBg);
          } else if (hasCumplido) {
            cell.fill = solidFill(COLOR.greenBg);
          } else if (otherEvents.length > 0) {
            cell.fill = solidFill(COLOR.violetBg);
          } else if (dayTasks.length > 0) {
            cell.fill = solidFill(COLOR.neutralBg);
          } else if (isWeekend) {
            cell.fill = solidFill("FFEFF6FF");
          } else {
            cell.fill = solidFill(baseBg);
          }

          if (lines.length > maxLinesInRow) maxLinesInRow = lines.length;
        });

        row.height = Math.min(130, Math.max(24, maxLinesInRow * 14 + 8));
      });
    }

    ws.getColumn(1).width = 16;
    ws.getColumn(2).width = 22;
    for (let c = 3; c <= totalCols; c += 1) {
      ws.getColumn(c).width = 22;
    }
  }

  // =========================================================================
  // HOJA 5: Bitácoras y Causas
  // =========================================================================
  if (includePerformance) {
    const ws = workbook.addWorksheet(SHEET_NAMES.logs, {
      properties: { tabColor: { argb: "FFD97706" } },
      views: [{ state: "frozen", ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws);

    const headers = [
      "Fecha",
      "Tipo",
      "Área",
      "Colaborador",
      "Cliente",
      "Proyecto",
      "Tarea / Actividad",
      "Entregable",
      "Archivo / Carpeta",
      "Resultado",
      "Categoría de bloqueo",
      "Causa / Motivo",
      "Notas de avance",
      "Comentarios de administración",
    ];
    addBanner(ws, headers.length, "COPLANNER · BITÁCORAS DIARIAS, EXTRAS Y CAUSAS", subtitle);

    const hRow = ws.getRow(4);
    headers.forEach((h, idx) => {
      hRow.getCell(idx + 1).value = h;
    });
    styleHeaderRow(hRow, headers.length, COLOR.headerSlate);

    const dataStart = 5;
    if (filteredLogs.length === 0) {
      addEmptyNoticeRow(
        ws,
        dataStart,
        headers.length,
        "No hay entradas de bitácora registradas en el período seleccionado."
      );
    } else {
      filteredLogs.forEach((lg, idx) => {
        const r = dataStart + idx;
        const row = ws.getRow(r);
        const bg = idx % 2 === 0 ? COLOR.white : COLOR.zebra;
        const author = profMap.get(lg.user_id);
        const isExtra = Boolean(lg.is_extra);
        const outcomeLabel = OUTCOME_META[lg.outcome]?.label || lg.outcome;
        const commentsText = (commentsByLog.get(lg.id) || [])
          .map((cm) => {
            const name = profMap.get(cm.author_id)?.full_name || "Admin";
            return `${name}: ${cm.body}`;
          })
          .join("\n");

        row.getCell(1).value = parseIsoUtc(lg.log_date);
        row.getCell(2).value = isExtra ? "Extra" : "Programada";
        row.getCell(3).value = normalizeDepartment(author?.department);
        row.getCell(4).value = author?.full_name || "—";
        row.getCell(5).value = lg.project_client || "—";
        row.getCell(6).value = lg.project_title || "General / sin proyecto";
        row.getCell(7).value = isExtra
          ? lg.extra_task_title || "Actividad extra"
          : lg.task_title || "—";
        row.getCell(8).value = isExtra ? "—" : lg.deliverable_title || "Tarea completa";
        row.getCell(9).value = lg.affected_file || "—";
        row.getCell(10).value = outcomeLabel;
        row.getCell(11).value = BLOCKER_CATEGORY_LABEL[lg.blocker_category] || lg.blocker_category;
        row.getCell(12).value = lg.reason || "";
        row.getCell(13).value = lg.notes || "";
        row.getCell(14).value = commentsText;

        for (let c = 1; c <= headers.length; c += 1) {
          const cell = row.getCell(c);
          cell.font = { name: FONT_NAME, size: 9.5, color: { argb: COLOR.textDark } };
          cell.fill = solidFill(bg);
          cell.border = thinBorder();
          cell.alignment = {
            vertical: "middle",
            horizontal: [1, 2, 10].includes(c) ? "center" : "left",
            wrapText: true,
          };
        }
        row.getCell(1).numFmt = "dd/mm/yyyy";

        if (isExtra) {
          applyBadge(row.getCell(2), COLOR.cyanBg, COLOR.cyanText);
        } else {
          applyBadge(row.getCell(2), COLOR.neutralBg, COLOR.neutralText, false);
        }
        const outBadge = getStatusBadgeColors(outcomeLabel);
        applyBadge(row.getCell(10), outBadge.bg, outBadge.fg);

        row.height = estimateRowHeight([
          { value: isExtra ? lg.extra_task_title || "" : lg.task_title || "", width: 26 },
          { value: lg.affected_file || "", width: 24 },
          { value: lg.reason || "", width: 28 },
          { value: lg.notes || "", width: 32 },
          { value: commentsText, width: 30 },
        ]);
      });

      const dataEnd = dataStart + filteredLogs.length - 1;
      ws.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: dataEnd, column: headers.length },
      };
    }

    autoFitColumns(
      ws,
      4,
      [
        { min: 13, max: 15 }, // Fecha
        { min: 12, max: 14 }, // Tipo
        { min: 15, max: 22 }, // Área
        { min: 20, max: 28 }, // Colaborador
        { min: 15, max: 24 }, // Cliente
        { min: 18, max: 28 }, // Proyecto
        { min: 22, max: 34 }, // Tarea / Actividad
        { min: 18, max: 28 }, // Entregable
        { min: 20, max: 32 }, // Archivo / Carpeta
        { min: 14, max: 16 }, // Resultado
        { min: 18, max: 24 }, // Categoría
        { min: 24, max: 38 }, // Causa
        { min: 26, max: 42 }, // Notas
        { min: 24, max: 38 }, // Comentarios
      ],
      Math.max(4, dataStart + filteredLogs.length - 1)
    );
  }

  // =========================================================================
  // HOJA 6: Eventos y Ausencias
  // =========================================================================
  if (includePerformance) {
    const ws = workbook.addWorksheet(SHEET_NAMES.events, {
      properties: { tabColor: { argb: "FFDC2626" } },
      views: [{ state: "frozen", ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws);

    const headers = [
      "Fecha Inicio",
      "Fecha Fin",
      "Días en período",
      "Tipo",
      "Clasificación",
      "Área",
      "Colaborador",
      "Proyecto",
      "Hora",
      "Título",
      "Notas",
    ];
    addBanner(ws, headers.length, "COPLANNER · EVENTOS, REUNIONES Y AUSENCIAS", subtitle);

    const hRow = ws.getRow(4);
    headers.forEach((h, idx) => {
      hRow.getCell(idx + 1).value = h;
    });
    styleHeaderRow(hRow, headers.length, COLOR.headerSlate);

    const dataStart = 5;
    if (filteredEvents.length === 0) {
      addEmptyNoticeRow(
        ws,
        dataStart,
        headers.length,
        "No hay eventos ni ausencias registradas en el período seleccionado."
      );
    } else {
      filteredEvents.forEach((ev, idx) => {
        const r = dataStart + idx;
        const row = ws.getRow(r);
        const bg = idx % 2 === 0 ? COLOR.white : COLOR.zebra;
        const meta = CALENDAR_EVENT_META[ev.event_type];
        const user = ev.user_id ? profMap.get(ev.user_id) : null;
        const project = ev.project_id ? projectMap.get(ev.project_id) : null;
        const daysInPeriod = clampDaysInPeriod(
          ev.start_date,
          ev.end_date,
          input.startDate,
          input.endDate
        ).length;

        row.getCell(1).value = parseIsoUtc(ev.start_date);
        row.getCell(2).value = parseIsoUtc(ev.end_date);
        row.getCell(3).value = daysInPeriod;
        row.getCell(4).value = meta?.label || ev.event_type;
        row.getCell(5).value = meta?.isAbsence ? "Ausencia" : "Actividad";
        row.getCell(6).value = user ? normalizeDepartment(user.department) : "General";
        row.getCell(7).value = user ? user.full_name : "Todo el equipo";
        row.getCell(8).value = project?.title || "—";
        row.getCell(9).value = ev.event_time || "—";
        row.getCell(10).value = ev.title;
        row.getCell(11).value = ev.notes || "";

        for (let c = 1; c <= headers.length; c += 1) {
          const cell = row.getCell(c);
          cell.font = { name: FONT_NAME, size: 9.5, color: { argb: COLOR.textDark } };
          cell.fill = solidFill(bg);
          cell.border = thinBorder();
          cell.alignment = {
            vertical: "middle",
            horizontal: [1, 2, 3, 4, 5, 9].includes(c) ? "center" : "left",
            wrapText: true,
          };
        }
        row.getCell(1).numFmt = "dd/mm/yyyy";
        row.getCell(2).numFmt = "dd/mm/yyyy";

        if (ev.event_type === "isss") {
          applyBadge(row.getCell(4), COLOR.redBg, COLOR.redText);
        } else if (meta?.isAbsence) {
          applyBadge(row.getCell(4), COLOR.orangeBg, COLOR.orangeText);
        } else if (ev.event_type === "reunion") {
          applyBadge(row.getCell(4), COLOR.violetBg, COLOR.violetText);
        } else if (ev.event_type === "visita") {
          applyBadge(row.getCell(4), COLOR.skyBg, COLOR.skyText);
        } else {
          applyBadge(row.getCell(4), COLOR.brandSubtle, COLOR.brandText);
        }

        if (meta?.isAbsence) {
          applyBadge(row.getCell(5), COLOR.amberBg, COLOR.amberText);
        } else {
          applyBadge(row.getCell(5), COLOR.neutralBg, COLOR.neutralText, false);
        }

        row.height = estimateRowHeight([
          { value: ev.title, width: 28 },
          { value: ev.notes || "", width: 32 },
        ]);
      });

      const dataEnd = dataStart + filteredEvents.length - 1;
      const totIdx = dataEnd + 1;
      const totRow = ws.getRow(totIdx);
      totRow.height = 22;
      totRow.getCell(1).value = "TOTAL";
      totRow.getCell(3).value = { formula: `SUM(C${dataStart}:C${dataEnd})` };
      totRow.getCell(4).value = { formula: `COUNTA(D${dataStart}:D${dataEnd})` };
      totRow.getCell(4).numFmt = '#,##0" eventos"';

      for (let c = 1; c <= headers.length; c += 1) {
        const cell = totRow.getCell(c);
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR.textDark } };
        cell.fill = solidFill(COLOR.totalsBg);
        cell.border = totalsBorder();
        cell.alignment = {
          vertical: "middle",
          horizontal: c <= 4 ? "center" : "left",
        };
      }

      ws.autoFilter = {
        from: { row: 4, column: 1 },
        to: { row: dataEnd, column: headers.length },
      };
    }

    autoFitColumns(
      ws,
      4,
      [
        { min: 13, max: 15 },
        { min: 13, max: 15 },
        { min: 14, max: 16 },
        { min: 16, max: 22 },
        { min: 12, max: 15 },
        { min: 15, max: 22 },
        { min: 20, max: 28 },
        { min: 18, max: 28 },
        { min: 10, max: 13 },
        { min: 24, max: 36 },
        { min: 26, max: 42 },
      ],
      Math.max(4, dataStart + filteredEvents.length - 1)
    );
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
