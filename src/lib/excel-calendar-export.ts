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
import { safeUrl } from "@/lib/utils";
import type {
  BlockerCategory,
  CalendarEvent,
  DailyLogComment,
  DailyLogOutcome,
  DeliverableStatus,
  EvidenceFile,
  EvidenceLink,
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
  description?: string;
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
  evidence_links?: EvidenceLink[];
  evidence_files?: EvidenceFile[];
  edited_at?: string | null;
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
  headerWeekend: "FF334155",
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
  projectRowBg: "FFF0FDF4",
  deliverableRowBg: "FFFAFCFB",
  weekendBg: "FFEFF6FF",
  holidayBg: "FFFEF9C3",
  headerRoleSub: "FF2A3B52",
  platRevitBg: "FFE0F2FE",
  platRevitFg: "FF075985",
  platRevitCadBg: "FFD1FAE5",
  platRevitCadFg: "FF065F46",
  platCadBg: "FFEDE9FE",
  platCadFg: "FF5B21B6",
  platOtroBg: "FFF1F5F9",
  platOtroFg: "FF334155",
} as const;

const AREA_BAND_COLORS: ReadonlyArray<{ areaBg: string; userBg: string; textFg: string }> = [
  { areaBg: "FFD1FAE5", userBg: "FFF0FDF4", textFg: "FF065F46" }, // Esmeralda suave
  { areaBg: "FFDBEAFE", userBg: "FFEFF6FF", textFg: "FF1E40AF" }, // Azul suave
  { areaBg: "FFEDE9FE", userBg: "FFF5F3FF", textFg: "FF5B21B6" }, // Violeta suave
  { areaBg: "FFFEF3C7", userBg: "FFFFFBEB", textFg: "FF92400E" }, // Ámbar suave
  { areaBg: "FFE2E8F0", userBg: "FFF8FAFC", textFg: "FF334155" }, // Pizarra suave
];

const FONT_NAME = "Calibri";

const SCOPE_LABELS: Record<CalendarExportScope, string> = {
  full: "Reporte completo (Programación + Desempeño + Bitácoras)",
  schedule: "Solo programación mensual (Proyectos, Tareas y Entregables)",
  performance: "Solo desempeño de colaboradores, bitácoras y eventos",
};

const WEEKDAY_FULL_ES = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
];
const MONTH_SHORT_ES = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

const PLATFORM_ORDER: ProjectPlatform[] = ["revit", "revit_cad", "cad", "otro"];

function getPlatformBandColors(platform: ProjectPlatform): { bg: string; fg: string } {
  if (platform === "revit") return { bg: COLOR.platRevitBg, fg: COLOR.platRevitFg };
  if (platform === "revit_cad") return { bg: COLOR.platRevitCadBg, fg: COLOR.platRevitCadFg };
  if (platform === "cad") return { bg: COLOR.platCadBg, fg: COLOR.platCadFg };
  return { bg: COLOR.platOtroBg, fg: COLOR.platOtroFg };
}

function bucketProjectMembersByRole(
  members: ExportProjectMemberRecord[],
  profMap: Map<string, Profile>
): { ing1: string[]; ing2: string[]; modelador: string[]; dibujo: string[]; otros: string[] } {
  const buckets = {
    ing1: [] as string[],
    ing2: [] as string[],
    modelador: [] as string[],
    dibujo: [] as string[],
    otros: [] as string[],
  };
  for (const m of members) {
    const prof = profMap.get(m.user_id);
    if (!prof) continue;
    const name = getDisplayUserName(prof);
    const roleRaw = (m.role_name || "").trim();
    const role = roleRaw.toLowerCase();
    if (/ingenier/.test(role) && /2/.test(role)) {
      buckets.ing2.push(name);
    } else if (/ingenier|l[íi]der/.test(role)) {
      buckets.ing1.push(name);
    } else if (/model|bim/.test(role)) {
      buckets.modelador.push(name);
    } else if (/dibuj|cad/.test(role)) {
      buckets.dibujo.push(name);
    } else {
      buckets.otros.push(roleRaw ? `${name} (${roleRaw})` : name);
    }
  }
  return buckets;
}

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

function formatDateTimeDisplay(iso?: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return formatDisplayDateTime(date);
}

function combineNotes(primary?: string | null, secondary?: string | null): string {
  const a = (primary || "").trim();
  const b = (secondary || "").trim();
  if (a && b) {
    if (a.toLowerCase() === b.toLowerCase()) return a;
    return `${a}\n${b}`;
  }
  return a || b;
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

function configurePrintSetup(
  ws: ExcelJS.Worksheet,
  opts: { repeatHeaderRows?: boolean; repeatLeftCols?: string } = {}
) {
  ws.pageSetup = {
    orientation: "landscape",
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    ...(opts.repeatHeaderRows ? { printTitlesRow: "1:4" } : {}),
    ...(opts.repeatLeftCols ? { printTitlesColumn: opts.repeatLeftCols } : {}),
    margins: {
      left: 0.3,
      right: 0.3,
      top: 0.4,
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
  row.height = 34;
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

function cellPlainText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (val instanceof Date) return "00/00/0000 00:00";
  if (typeof val === "object") {
    if ("text" in val && typeof val.text === "string") return val.text;
    if ("result" in val && val.result !== undefined && val.result !== null) {
      if (typeof val.result === "number") return `${val.result.toFixed(1)}%`;
      return String(val.result);
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || "").join("");
    }
  }
  return "";
}

function autoFitColumns(
  ws: ExcelJS.Worksheet,
  headerRowIdx: number,
  colSpecs: Array<{ min: number; max: number }>,
  lastRowIdx: number,
  hasAutoFilter = false
) {
  colSpecs.forEach((spec, idx) => {
    const colNum = idx + 1;
    let maxLen = spec.min;
    for (let r = headerRowIdx; r <= lastRowIdx; r += 1) {
      const cell = ws.getRow(r).getCell(colNum);
      if (cell.isMerged) continue;
      const text = cellPlainText(cell.value);
      const pad = hasAutoFilter && r === headerRowIdx ? 6 : 3;
      const longestLine = text
        .split(/\r?\n/)
        .reduce((acc, line) => Math.max(acc, line.length), 0);
      if (longestLine + pad > maxLen) maxLen = longestLine + pad;
    }
    ws.getColumn(colNum).width = Math.min(spec.max, Math.max(spec.min, maxLen));
  });
}

function applyDynamicRowHeights(
  ws: ExcelJS.Worksheet,
  startRow: number,
  endRow: number,
  colCount: number,
  minHeight = 20,
  maxHeight = 260
) {
  if (endRow < startRow) return;
  for (let r = startRow; r <= endRow; r += 1) {
    const row = ws.getRow(r);
    let maxLines = 1;
    for (let c = 1; c <= colCount; c += 1) {
      const cell = row.getCell(c);
      if (cell.isMerged) continue;
      const text = cellPlainText(cell.value);
      if (!text) continue;
      const colWidth = ws.getColumn(c).width || 14;
      const charsPerLine = Math.max(8, Math.floor((colWidth - 2) * 0.9));
      let lines = 0;
      for (const seg of text.split(/\r?\n/)) {
        lines += Math.max(1, Math.ceil(seg.length / charsPerLine));
      }
      if (lines > maxLines) maxLines = lines;
    }
    row.height = Math.min(maxHeight, Math.max(minHeight, maxLines * 15 + 10));
  }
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

function deliverableProgressRatio(status: DeliverableStatus): number {
  if (status === "cumplido") return 1;
  if (status === "parcial") return 0.5;
  return 0;
}

function getDisplayUserName(user?: Profile | null): string {
  if (!user) return "—";
  return user.is_active ? user.full_name : `${user.full_name} (Inactivo)`;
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
  workbook.calcProperties.fullCalcOnLoad = true;

  const subtitle = formatFilterSubtitle(input);
  const deptFilter = (input.filters.department || "").trim();
  const projectFilter = (input.filters.projectId || "").trim();
  const includeCompleted = input.filters.includeCompleted;

  const profMap = new Map(input.profiles.map((p) => [p.id, p]));
  const projectMap = new Map(input.projects.map((p) => [p.id, p]));
  const taskMap = new Map(input.tasks.map((t) => [t.id, t]));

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

  // Helper para comprobar área de proyecto/tarea
  const matchesDeptUserSet = (userIds: Iterable<string>) => {
    if (!deptFilter) return true;
    for (const uid of userIds) {
      const p = profMap.get(uid);
      if (p && normalizeDepartment(p.department) === deptFilter) return true;
    }
    return false;
  };

  // Logs y eventos filtrados primero para poder incluir proyectos/tareas/usuarios con actividad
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

  // Entregables del período
  const filteredDeliverables = input.deliverables
    .filter((d) => d.target_date >= input.startDate && d.target_date <= input.endDate)
    .filter((d) => {
      if (projectFilter && d.project_id !== projectFilter) return false;
      if (!includeCompleted && d.status === "cumplido") return false;
      if (deptFilter) {
        const relevantUsers: string[] = [];
        if (d.assignee_id) relevantUsers.push(d.assignee_id);
        for (const uid of assigneeIdsByTask.get(d.task_id) || []) {
          relevantUsers.push(uid);
        }
        if (relevantUsers.length === 0 || !matchesDeptUserSet(relevantUsers)) return false;
      }
      return true;
    })
    .sort((a, b) => a.target_date.localeCompare(b.target_date));

  const delivTaskIds = new Set(filteredDeliverables.map((d) => d.task_id));
  const delivProjectIds = new Set(filteredDeliverables.map((d) => d.project_id));
  const logTaskIds = new Set(
    filteredLogs.map((l) => l.task_id).filter((id): id is string => Boolean(id))
  );
  const logProjectIds = new Set(
    filteredLogs.map((l) => l.project_id).filter((id): id is string => Boolean(id))
  );
  const eventProjectIds = new Set(
    filteredEvents.map((e) => e.project_id).filter((id): id is string => Boolean(id))
  );

  // Tareas que solapan el período O tienen entregables/bitácoras en el período
  const filteredTasks = input.tasks.filter((t) => {
    const activeInPeriod =
      overlapsPeriod(t.start_date, t.due_date, input.startDate, input.endDate) ||
      delivTaskIds.has(t.id) ||
      logTaskIds.has(t.id);
    if (!activeInPeriod) return false;
    if (projectFilter && t.project_id !== projectFilter) return false;
    if (!includeCompleted && t.status === "completada") return false;
    if (deptFilter) {
      const aIds = assigneeIdsByTask.get(t.id);
      if (!aIds || !matchesDeptUserSet(aIds)) return false;
    }
    return true;
  });

  const taskProjectIds = new Set(filteredTasks.map((t) => t.project_id));

  // Proyectos que solapan el período O tienen actividad (tareas/entregables/bitácoras/eventos)
  const filteredProjects = input.projects.filter((p) => {
    const activeInPeriod =
      overlapsPeriod(p.start_date, p.due_date, input.startDate, input.endDate) ||
      taskProjectIds.has(p.id) ||
      delivProjectIds.has(p.id) ||
      logProjectIds.has(p.id) ||
      eventProjectIds.has(p.id);
    if (!activeInPeriod) return false;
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

  // Usuarios con actividad en el período (incluye inactivos con bitácoras/tareas/eventos para que los totales cuadren)
  const activeActivityUserIds = new Set<string>();
  for (const l of filteredLogs) activeActivityUserIds.add(l.user_id);
  for (const t of filteredTasks) {
    for (const uid of assigneeIdsByTask.get(t.id) || []) {
      activeActivityUserIds.add(uid);
    }
  }
  for (const d of filteredDeliverables) {
    if (d.assignee_id) activeActivityUserIds.add(d.assignee_id);
  }
  for (const ev of filteredEvents) {
    if (ev.user_id) activeActivityUserIds.add(ev.user_id);
  }

  const reportUsers = input.profiles
    .filter((u) => u.is_active || activeActivityUserIds.has(u.id))
    .filter((u) => !deptFilter || normalizeDepartment(u.department) === deptFilter)
    .sort(sortByDeptAndName);

  const dayCount = getInclusiveDayCount(input.startDate, input.endDate);
  const days = dayCount <= 31 ? eachIsoDay(input.startDate, input.endDate) : [];

  const includeSchedule = input.scope === "full" || input.scope === "schedule";
  const includePerformance = input.scope === "full" || input.scope === "performance";
  const includeDailyGrid = includePerformance && dayCount <= 31;

  // Métricas por colaborador (usadas en Resumen y Desempeño)
  interface UserPerfStats {
    user: Profile;
    displayName: string;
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

  const userStats: UserPerfStats[] = reportUsers.map((user) => {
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
    for (const l of uLogs) {
      if (l.outcome === "cumplido") continue;
      const cat =
        l.blocker_category && l.blocker_category !== "ninguno"
          ? BLOCKER_CATEGORY_LABEL[l.blocker_category]
          : (l.reason || "").trim().slice(0, 60);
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
      displayName: getDisplayUserName(user),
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

  const inactiveIncluded = reportUsers.filter((u) => !u.is_active).length;
  const activeIncluded = reportUsers.length - inactiveIncluded;
  const usersMetaLabel =
    inactiveIncluded > 0
      ? `${activeIncluded} activos + ${inactiveIncluded} inactivo(s) con actividad`
      : `${activeIncluded} activos`;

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
      usersMetaLabel,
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

    wsSummary.mergeCells(r, 6, r, 7);
    const k2Cell = wsSummary.getCell(r, 6);
    k2Cell.value = k2;
    k2Cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.brandText } };
    k2Cell.fill = solidFill(COLOR.metaBg);
    k2Cell.border = thinBorder();
    k2Cell.alignment = { vertical: "middle", indent: 1 };

    wsSummary.mergeCells(r, 8, r, 9);
    const vc2 = wsSummary.getCell(r, 8);
    vc2.value = v2;
    vc2.font = { name: FONT_NAME, size: 9.5, color: { argb: COLOR.textDark } };
    vc2.fill = solidFill(COLOR.white);
    vc2.border = thinBorder();
    vc2.alignment = { vertical: "middle", wrapText: true, indent: 1 };

    wsSummary.getRow(r).height = 22;
  });

  // Sección KPIs
  wsSummary.getRow(8).height = 10;
  wsSummary.mergeCells("A9:I9");
  const kpiTitle = wsSummary.getCell("A9");
  kpiTitle.value = "INDICADORES CLAVE DEL PERÍODO";
  kpiTitle.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR.white } };
  kpiTitle.fill = solidFill(COLOR.brandDark);
  kpiTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(9).height = 24;

  const schedLogsAll = filteredLogs.filter((l) => !l.is_extra);
  const kpiCumplido = schedLogsAll.filter((l) => l.outcome === "cumplido").length;
  const kpiParcial = schedLogsAll.filter((l) => l.outcome === "parcial").length;
  const kpiNoCumplido = schedLogsAll.filter((l) => l.outcome === "no_cumplido").length;
  const kpiTotalSched = kpiCumplido + kpiParcial + kpiNoCumplido;
  const kpiComplianceRatio =
    kpiTotalSched > 0 ? (kpiCumplido + kpiParcial * 0.5) / kpiTotalSched : 0;
  const kpiExtra = filteredLogs.filter((l) => l.is_extra).length;
  const kpiAbsences = filteredEvents.filter(
    (ev) => CALENDAR_EVENT_META[ev.event_type]?.isAbsence
  ).length;
  const kpiMeetings = filteredEvents.length - kpiAbsences;
  const kpiCompletedTasks = filteredTasks.filter((t) => t.status === "completada").length;

  const kpiCards: Array<{
    label: string;
    value: number | string | ExcelJS.CellFormulaValue;
    numFmt?: string;
    tint?: string;
    mutedWhenZero?: boolean;
    numericValue?: number;
  }> = [
    { label: "Proyectos en período", value: filteredProjects.length, numFmt: "#,##0", numericValue: filteredProjects.length },
    { label: "Tareas programadas", value: filteredTasks.length, numFmt: "#,##0", numericValue: filteredTasks.length },
    { label: "Tareas completadas", value: kpiCompletedTasks, numFmt: "#,##0", tint: COLOR.greenBg, mutedWhenZero: true, numericValue: kpiCompletedTasks },
    { label: "Reportes: Cumplido", value: kpiCumplido, numFmt: "#,##0", tint: COLOR.greenBg, mutedWhenZero: true, numericValue: kpiCumplido },
    { label: "Reportes: Parcial", value: kpiParcial, numFmt: "#,##0", tint: COLOR.amberBg, mutedWhenZero: true, numericValue: kpiParcial },
    { label: "Reportes: No cumplido", value: kpiNoCumplido, numFmt: "#,##0", tint: COLOR.redBg, mutedWhenZero: true, numericValue: kpiNoCumplido },
    {
      label: "% Cumplimiento general",
      value: kpiTotalSched > 0
        ? {
            formula: "IFERROR((D11+E11*0.5)/(D11+E11+F11),\"—\")",
            result: kpiComplianceRatio,
          }
        : "—",
      numFmt: kpiTotalSched > 0 ? "0.0%" : undefined,
      tint: kpiTotalSched > 0 ? COLOR.brandSubtle : COLOR.white,
      mutedWhenZero: kpiTotalSched === 0,
      numericValue: kpiTotalSched,
    },
    { label: "Bitácoras extra", value: kpiExtra, numFmt: "#,##0", tint: COLOR.cyanBg, mutedWhenZero: true, numericValue: kpiExtra },
    { label: "Eventos / Ausencias", value: kpiMeetings + kpiAbsences, numFmt: "#,##0", tint: COLOR.violetBg, mutedWhenZero: true, numericValue: kpiMeetings + kpiAbsences },
  ];

  wsSummary.getRow(10).height = 32;
  wsSummary.getRow(11).height = 34;
  kpiCards.forEach((card, i) => {
    const col = i + 1;
    const isZeroMuted = Boolean(card.mutedWhenZero && (card.numericValue ?? 0) === 0);
    const lblCell = wsSummary.getCell(10, col);
    lblCell.value = card.label;
    lblCell.font = { name: FONT_NAME, size: 9, bold: true, color: { argb: COLOR.textMuted } };
    lblCell.fill = solidFill(COLOR.totalsBg);
    lblCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    lblCell.border = thinBorder();

    const valCell = wsSummary.getCell(11, col);
    valCell.value = card.value;
    valCell.font = {
      name: FONT_NAME,
      size: 15,
      bold: !isZeroMuted,
      color: { argb: isZeroMuted ? COLOR.textMuted : COLOR.brandDark },
    };
    valCell.fill = solidFill(isZeroMuted ? COLOR.white : card.tint || COLOR.white);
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
  wsSummary.getRow(13).height = 24;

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
  let afterDeptRow = deptStartRow + 1;
  if (deptEntries.length === 0) {
    addEmptyNoticeRow(
      wsSummary,
      deptStartRow,
      deptHeaders.length,
      "No hay colaboradores que coincidan con los filtros seleccionados."
    );
  } else {
    let sumUsers = 0;
    let sumTasks = 0;
    let sumCumplido = 0;
    let sumParcial = 0;
    let sumNoCumplido = 0;
    let sumExtra = 0;
    let sumAbsenceDays = 0;

    deptEntries.forEach(([deptName, vals], i) => {
      const r = deptStartRow + i;
      const row = wsSummary.getRow(r);
      const bg = i % 2 === 0 ? COLOR.white : COLOR.zebra;
      row.height = 22;

      const totalRep = vals.cumplido + vals.parcial + vals.noCumplido;
      const ratio = totalRep > 0 ? (vals.cumplido + vals.parcial * 0.5) / totalRep : 0;

      sumUsers += vals.users;
      sumTasks += vals.tasks;
      sumCumplido += vals.cumplido;
      sumParcial += vals.parcial;
      sumNoCumplido += vals.noCumplido;
      sumExtra += vals.extra;
      sumAbsenceDays += vals.absenceDays;

      row.getCell(1).value = deptName;
      row.getCell(2).value = vals.users;
      row.getCell(3).value = vals.tasks;
      row.getCell(4).value = vals.cumplido;
      row.getCell(5).value = vals.parcial;
      row.getCell(6).value = vals.noCumplido;
      row.getCell(7).value = {
        formula: `IF((D${r}+E${r}+F${r})=0,"—",(D${r}+E${r}*0.5)/(D${r}+E${r}+F${r}))`,
        result: totalRep > 0 ? ratio : "—",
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
      if (totalRep > 0) {
        row.getCell(7).numFmt = "0.0%";
        const badge = getComplianceBadgeColors(ratio);
        applyBadge(row.getCell(7), badge.bg, badge.fg);
      } else {
        row.getCell(7).font = { name: FONT_NAME, size: 10, color: { argb: COLOR.textMuted } };
      }
    });

    const deptEndRow = deptStartRow + deptEntries.length - 1;
    const totalRowIdx = deptEndRow + 1;
    const totRep = sumCumplido + sumParcial + sumNoCumplido;
    const totRatio = totRep > 0 ? (sumCumplido + sumParcial * 0.5) / totRep : 0;

    const totRow = wsSummary.getRow(totalRowIdx);
    totRow.height = 24;
    totRow.getCell(1).value = "TOTAL GENERAL";
    totRow.getCell(2).value = { formula: `SUM(B${deptStartRow}:B${deptEndRow})`, result: sumUsers };
    totRow.getCell(3).value = { formula: `SUM(C${deptStartRow}:C${deptEndRow})`, result: sumTasks };
    totRow.getCell(4).value = { formula: `SUM(D${deptStartRow}:D${deptEndRow})`, result: sumCumplido };
    totRow.getCell(5).value = { formula: `SUM(E${deptStartRow}:E${deptEndRow})`, result: sumParcial };
    totRow.getCell(6).value = { formula: `SUM(F${deptStartRow}:F${deptEndRow})`, result: sumNoCumplido };
    totRow.getCell(7).value = {
      formula: `IF((D${totalRowIdx}+E${totalRowIdx}+F${totalRowIdx})=0,"—",(D${totalRowIdx}+E${totalRowIdx}*0.5)/(D${totalRowIdx}+E${totalRowIdx}+F${totalRowIdx}))`,
      result: totRep > 0 ? totRatio : "—",
    };
    totRow.getCell(8).value = { formula: `SUM(H${deptStartRow}:H${deptEndRow})`, result: sumExtra };
    totRow.getCell(9).value = { formula: `SUM(I${deptStartRow}:I${deptEndRow})`, result: sumAbsenceDays };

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
    if (totRep > 0) {
      totRow.getCell(7).numFmt = "0.0%";
    } else {
      totRow.getCell(7).font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR.textMuted } };
    }
    afterDeptRow = totalRowIdx + 1;
  }

  wsSummary.getColumn(1).width = 28;
  for (let c = 2; c <= 9; c += 1) {
    wsSummary.getColumn(c).width = 17;
  }

  // Nota sobre hojas incluidas
  const noteRowIdx = afterDeptRow + 1;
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

  // Leyenda corporativa de referencia
  const legTitleRow = noteRowIdx + 1;
  wsSummary.mergeCells(legTitleRow, 1, legTitleRow, 9);
  const legTitle = wsSummary.getCell(legTitleRow, 1);
  legTitle.value = "LEYENDA DE INDICADORES Y CÓDIGO DE COLORES";
  legTitle.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.brandText } };
  legTitle.fill = solidFill(COLOR.metaBg);
  legTitle.border = thinBorder();
  legTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  wsSummary.getRow(legTitleRow).height = 20;

  const legItems: Array<[number, number, string, string, string]> = [
    [1, 2, "Cumplido / ≥ 85%", COLOR.greenBg, COLOR.greenText],
    [3, 4, "Parcial / 60%–84% / Ausencia", COLOR.amberBg, COLOR.amberText],
    [5, 6, "No cumplido / < 60% / ISSS", COLOR.redBg, COLOR.redText],
    [7, 7, "Bitácora extra", COLOR.cyanBg, COLOR.cyanText],
    [8, 9, "Reunión / Actividad", COLOR.violetBg, COLOR.violetText],
  ];
  const legRowIdx = legTitleRow + 1;
  for (const [c1, c2, label, bg, fg] of legItems) {
    if (c2 > c1) wsSummary.mergeCells(legRowIdx, c1, legRowIdx, c2);
    const lc = wsSummary.getCell(legRowIdx, c1);
    lc.value = label;
    applyBadge(lc, bg, fg, true);
    lc.border = thinBorder();
  }
  wsSummary.getRow(legRowIdx).height = 22;

  const formulaNoteRow = legRowIdx + 1;
  wsSummary.mergeCells(formulaNoteRow, 1, formulaNoteRow, 9);
  const fnCell = wsSummary.getCell(formulaNoteRow, 1);
  fnCell.value =
    "Cálculo de % Cumplimiento: (Cumplido + 0.5 × Parcial) / (Cumplido + Parcial + No cumplido). Las bitácoras extra se contabilizan aparte y no penalizan el cumplimiento programado.";
  fnCell.font = { name: FONT_NAME, size: 8.5, italic: true, color: { argb: COLOR.textMuted } };
  fnCell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  wsSummary.getRow(formulaNoteRow).height = 18;

  // =========================================================================
  // HOJA 2: Programación Mensual (Matriz por Fase/Plataforma + Detalle Tareas)
  // =========================================================================
  if (includeSchedule) {
    const ws = workbook.addWorksheet(SHEET_NAMES.schedule, {
      properties: { tabColor: { argb: "FF047857" } },
      views: [{ state: "frozen", xSplit: 4, ySplit: 3, showGridLines: true }],
    });
    configurePrintSetup(ws, { repeatHeaderRows: false });

    const COL_COUNT = 15;
    addBanner(
      ws,
      COL_COUNT,
      "COPLANNER · PROGRAMACIÓN MENSUAL DE PROYECTOS, TAREAS Y ENTREGABLES",
      subtitle
    );

    let cursorRow = 4;

    // --- Bloque 1: Matriz de Proyectos por Fase y Plataforma (inspirada en Proyectos JUN 26) ---
    const phases: Array<{ key: ProjectPhase; label: string; bg: string }> = [
      { key: "diseno", label: "FASE: DISEÑO", bg: COLOR.brandDark },
      { key: "ejecucion", label: "FASE: EJECUCIÓN", bg: COLOR.headerSlate },
    ];

    const activePhases = phases
      .map((ph) => ({
        ...ph,
        projects: filteredProjects.filter((p) => p.phase === ph.key),
      }))
      .filter((ph) => ph.projects.length > 0);

    if (activePhases.length === 0) {
      ws.mergeCells(cursorRow, 1, cursorRow, COL_COUNT);
      const pBanner = ws.getCell(cursorRow, 1);
      pBanner.value = "MATRIZ DE PROYECTOS POR FASE Y PLATAFORMA";
      pBanner.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR.white } };
      pBanner.fill = solidFill(COLOR.brandDark);
      pBanner.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      ws.getRow(cursorRow).height = 24;
      cursorRow += 1;

      addEmptyNoticeRow(
        ws,
        cursorRow,
        COL_COUNT,
        "No hay proyectos programados ni con actividad en el período y filtros seleccionados."
      );
      cursorRow += 2;
    } else {
      for (const ph of activePhases) {
        // Banner de fase alineado A..O
        ws.mergeCells(cursorRow, 1, cursorRow, COL_COUNT);
        const phaseBanner = ws.getCell(cursorRow, 1);
        phaseBanner.value = `${ph.label}  (${ph.projects.length} ${ph.projects.length === 1 ? "proyecto" : "proyectos"})`;
        phaseBanner.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR.white } };
        phaseBanner.fill = solidFill(ph.bg);
        phaseBanner.alignment = { vertical: "middle", horizontal: "center" };
        ws.getRow(cursorRow).height = 24;
        cursorRow += 1;

        // Cabecera de 2 filas (grupo RESPONSABLES con 5 subroles)
        const h1 = cursorRow;
        const h2 = cursorRow + 1;
        const singleHeaders: Array<[number, string]> = [
          [1, "Plataforma"],
          [2, "#"],
          [3, "Cliente"],
          [4, "Proyecto"],
          [5, "Actividad"],
          [11, "Fecha Entrega"],
          [12, "Estado"],
          [13, "Prioridad"],
          [14, "Avance"],
          [15, "Nota de Estado / Descripción"],
        ];
        for (const [col, label] of singleHeaders) {
          ws.mergeCells(h1, col, h2, col);
          const cell = ws.getCell(h1, col);
          cell.value = label;
          cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.white } };
          cell.fill = solidFill(COLOR.headerSlate);
          cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
          cell.border = thinBorder();
          ws.getCell(h2, col).border = thinBorder();
        }

        ws.mergeCells(h1, 6, h1, 10);
        const respGroupCell = ws.getCell(h1, 6);
        respGroupCell.value = "RESPONSABLES";
        respGroupCell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.white } };
        respGroupCell.fill = solidFill(COLOR.headerSlate);
        respGroupCell.alignment = { vertical: "middle", horizontal: "center" };
        for (let c = 6; c <= 10; c += 1) {
          ws.getCell(h1, c).border = thinBorder();
        }

        const roleSubHeaders = [
          "Ingeniería 1",
          "Ingeniería 2",
          "Modelador",
          "Dibujo",
          "Revisor / Otros",
        ];
        roleSubHeaders.forEach((label, idx) => {
          const cell = ws.getCell(h2, 6 + idx);
          cell.value = label;
          cell.font = { name: FONT_NAME, size: 8.5, bold: true, color: { argb: COLOR.white } };
          cell.fill = solidFill(COLOR.headerRoleSub);
          cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
          cell.border = thinBorder();
        });
        ws.getRow(h1).height = 20;
        ws.getRow(h2).height = 22;
        cursorRow += 2;

        // Filas agrupadas por Plataforma con fusión vertical en columna A
        const phaseDataStart = cursorRow;
        let projectCounter = 1;
        for (const plat of PLATFORM_ORDER) {
          const platProjects = ph.projects
            .filter((p) => (p.platform || "otro") === plat)
            .sort((a, b) => {
              const da = a.due_date || a.start_date || "9999-12-31";
              const db = b.due_date || b.start_date || "9999-12-31";
              if (da !== db) return da.localeCompare(db);
              return a.title.localeCompare(b.title, "es");
            });
          if (platProjects.length === 0) continue;

          const platStartRow = cursorRow;
          const platColors = getPlatformBandColors(plat);
          const platLabel = PROJECT_PLATFORM_META[plat]?.label || plat.toUpperCase();

          platProjects.forEach((p, pIdx) => {
            const r = cursorRow;
            const row = ws.getRow(r);
            const bg = pIdx % 2 === 0 ? COLOR.white : COLOR.zebra;
            const pMembers = membersByProject.get(p.id) || [];
            const roleBuckets = bucketProjectMembersByRole(pMembers, profMap);
            const pAllTasks = tasksByProject.get(p.id) || [];
            const pAllDelivs = delivsByProject.get(p.id) || [];
            const progress = calculateProjectProgress(pAllTasks, pAllDelivs) / 100;
            const statusLabel = PROJECT_STATUS_META[p.status]?.label || p.status;
            const obs = combineNotes(p.status_note, p.description);

            row.getCell(2).value = projectCounter;
            projectCounter += 1;
            row.getCell(3).value = p.client_name || "—";
            row.getCell(4).value = p.title;
            row.getCell(5).value = p.activity || p.description || "—";
            row.getCell(6).value = roleBuckets.ing1.join("\n") || "—";
            row.getCell(7).value = roleBuckets.ing2.join("\n") || "—";
            row.getCell(8).value = roleBuckets.modelador.join("\n") || "—";
            row.getCell(9).value = roleBuckets.dibujo.join("\n") || "—";
            row.getCell(10).value = roleBuckets.otros.join("\n") || "—";
            row.getCell(11).value = p.due_date ? parseIsoUtc(p.due_date) : "—";
            row.getCell(12).value = statusLabel;
            row.getCell(13).value = IMPORTANCE_META[p.importance]?.label || p.importance;
            row.getCell(14).value = progress;
            row.getCell(15).value = obs || "—";

            for (let c = 2; c <= COL_COUNT; c += 1) {
              const cell = row.getCell(c);
              const isDash = cell.value === "—";
              cell.font = {
                name: FONT_NAME,
                size: 9.5,
                bold: c === 4 || c === 2,
                color: {
                  argb: c === 4 ? COLOR.brandDark : isDash ? COLOR.textMuted : COLOR.textDark,
                },
              };
              cell.fill = solidFill(bg);
              cell.border = thinBorder();
              cell.alignment = {
                vertical: "middle",
                horizontal: [2, 6, 7, 8, 9, 10, 11, 12, 13, 14].includes(c)
                  ? "center"
                  : "left",
                wrapText: true,
              };
            }
            if (p.due_date) row.getCell(11).numFmt = "dd/mm/yyyy";
            row.getCell(14).numFmt = "0%";
            const stColors = getStatusBadgeColors(statusLabel);
            applyBadge(row.getCell(12), stColors.bg, stColors.fg);
            const prColors = getPriorityBadgeColors(p.importance);
            applyBadge(row.getCell(13), prColors.bg, prColors.fg);

            cursorRow += 1;
          });

          const platEndRow = cursorRow - 1;
          if (platEndRow > platStartRow) {
            ws.mergeCells(platStartRow, 1, platEndRow, 1);
          }
          const platCell = ws.getCell(platStartRow, 1);
          platCell.value = platLabel;
          platCell.font = {
            name: FONT_NAME,
            size: 9.5,
            bold: true,
            color: { argb: platColors.fg },
          };
          platCell.fill = solidFill(platColors.bg);
          platCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
          for (let r = platStartRow; r <= platEndRow; r += 1) {
            ws.getCell(r, 1).border = thinBorder();
          }
        }

        if (cursorRow > phaseDataStart) {
          applyDynamicRowHeights(ws, phaseDataStart, cursorRow - 1, COL_COUNT, 24, 220);
        }

        // Espacio entre fases
        ws.getRow(cursorRow).height = 10;
        cursorRow += 1;
      }
    }

    // --- Bloque 2: Detalle jerárquico de Tareas y Entregables del Período ---
    ws.mergeCells(cursorRow, 1, cursorRow, COL_COUNT);
    const taskBanner = ws.getCell(cursorRow, 1);
    taskBanner.value = "DETALLE DE TAREAS Y ENTREGABLES DEL PERÍODO";
    taskBanner.font = { name: FONT_NAME, size: 11, bold: true, color: { argb: COLOR.white } };
    taskBanner.fill = solidFill(COLOR.brandDark);
    taskBanner.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    ws.getRow(cursorRow).height = 24;
    cursorRow += 1;

    const taskHeaders = [
      "Tipo",
      "#",
      "Cliente",
      "Proyecto",
      "Tarea / Entregable",
      "Área(s)",
      "Responsable(s)",
      "Revisor",
      "Fase · Plat.",
      "Fecha Inicio",
      "Fecha Entrega",
      "Estado",
      "Prioridad",
      "Avance",
      "Observaciones / Descripción",
    ];
    const taskHeaderRowIdx = cursorRow;
    const tHRow = ws.getRow(taskHeaderRowIdx);
    taskHeaders.forEach((h, idx) => {
      tHRow.getCell(idx + 1).value = h;
    });
    styleHeaderRow(tHRow, COL_COUNT, COLOR.headerSlate);
    cursorRow += 1;

    type DetailKind = "task" | "deliverable";
    interface DetailRowData {
      kind: DetailKind;
      num: number | string;
      cliente: string;
      proyecto: string;
      titulo: string;
      areas: string;
      responsables: string;
      revisor: string;
      fasePlat: string;
      inicio: string | null;
      entrega: string | null;
      estado: string;
      prioridad: ImportanceLevel;
      avance: number;
      observaciones: string;
    }

    const detailRows: DetailRowData[] = [];
    const emittedDelivIds = new Set<string>();
    let taskCounter = 1;

    const sortedTasks = [...filteredTasks].sort((a, b) => {
      const pCmp = a.project_title.localeCompare(b.project_title, "es");
      if (pCmp !== 0) return pCmp;
      const da = a.due_date || a.start_date || "9999-12-31";
      const db = b.due_date || b.start_date || "9999-12-31";
      if (da !== db) return da.localeCompare(db);
      return a.title.localeCompare(b.title, "es");
    });

    for (const t of sortedTasks) {
      const tAssignees = assigneesByTask.get(t.id) || [];
      const deptSet = new Set<string>();
      const roleMap = new Map(
        (membersByProject.get(t.project_id) || []).map((m) => [m.user_id, m.role_name || ""])
      );
      const assigneeLabels = tAssignees.map((prof) => {
        deptSet.add(normalizeDepartment(prof.department));
        const rName = roleMap.get(prof.id);
        return rName ? `${getDisplayUserName(prof)} (${rName})` : getDisplayUserName(prof);
      });
      const reviewer = t.reviewer_id ? profMap.get(t.reviewer_id) : null;
      const allTaskDelivs = delivsByTask.get(t.id) || [];
      const phaseLabel = PROJECT_PHASE_META[t.project_phase]?.label || t.project_phase;
      const platLabel = PROJECT_PLATFORM_META[t.project_platform]?.label || t.project_platform;

      detailRows.push({
        kind: "task",
        num: taskCounter,
        cliente: t.project_client || "—",
        proyecto: t.project_title,
        titulo: t.title,
        areas: Array.from(deptSet).join(", ") || "—",
        responsables: assigneeLabels.join("\n") || "Sin asignar",
        revisor: reviewer ? getDisplayUserName(reviewer) : "—",
        fasePlat: `${phaseLabel} · ${platLabel}`,
        inicio: t.start_date,
        entrega: t.due_date,
        estado: TASK_STATUS_META[t.status]?.label || t.status,
        prioridad: t.importance,
        avance: taskProgressRatio(t, allTaskDelivs),
        observaciones: combineNotes(t.observations, t.description),
      });
      taskCounter += 1;

      const taskFilteredDelivs = filteredDeliverables
        .filter((d) => d.task_id === t.id)
        .sort((a, b) => a.target_date.localeCompare(b.target_date));
      for (const d of taskFilteredDelivs) {
        emittedDelivIds.add(d.id);
        const assignee = d.assignee_id ? profMap.get(d.assignee_id) : null;
        const dArea = assignee
          ? normalizeDepartment(assignee.department)
          : Array.from(deptSet).join(", ") || "—";
        detailRows.push({
          kind: "deliverable",
          num: "—",
          cliente: t.project_client || "—",
          proyecto: t.project_title,
          titulo: `↳ ${d.title}`,
          areas: dArea,
          responsables: assignee
            ? getDisplayUserName(assignee)
            : assigneeLabels.join("\n") || "Sin asignar",
          revisor: reviewer ? getDisplayUserName(reviewer) : "—",
          fasePlat: `${phaseLabel} · ${platLabel}`,
          inicio: null,
          entrega: d.target_date,
          estado: OUTCOME_META[d.status]?.label || d.status,
          prioridad: d.importance,
          avance: deliverableProgressRatio(d.status),
          observaciones: combineNotes(d.description, `Tarea: ${t.title}`),
        });
      }
    }

    // Entregables huérfanos
    for (const d of filteredDeliverables) {
      if (emittedDelivIds.has(d.id)) continue;
      const parentTask = taskMap.get(d.task_id);
      const parentProj = projectMap.get(d.project_id);
      const assignee = d.assignee_id ? profMap.get(d.assignee_id) : null;
      const reviewer = parentTask?.reviewer_id ? profMap.get(parentTask.reviewer_id) : null;
      const phaseKey = parentTask?.project_phase || parentProj?.phase;
      const platKey = parentTask?.project_platform || parentProj?.platform;
      detailRows.push({
        kind: "deliverable",
        num: "—",
        cliente: parentTask?.project_client || parentProj?.client_name || "—",
        proyecto: parentTask?.project_title || parentProj?.title || "—",
        titulo: `↳ ${d.title}`,
        areas: assignee ? normalizeDepartment(assignee.department) : "—",
        responsables: assignee ? getDisplayUserName(assignee) : "Sin asignar",
        revisor: reviewer ? getDisplayUserName(reviewer) : "—",
        fasePlat: phaseKey && platKey
          ? `${PROJECT_PHASE_META[phaseKey]?.label || phaseKey} · ${PROJECT_PLATFORM_META[platKey]?.label || platKey}`
          : "—",
        inicio: null,
        entrega: d.target_date,
        estado: OUTCOME_META[d.status]?.label || d.status,
        prioridad: d.importance,
        avance: deliverableProgressRatio(d.status),
        observaciones: combineNotes(
          d.description,
          parentTask ? `Tarea: ${parentTask.title}` : undefined
        ),
      });
    }

    const taskDataStart = cursorRow;
    if (detailRows.length === 0) {
      addEmptyNoticeRow(
        ws,
        taskDataStart,
        COL_COUNT,
        "No hay tareas ni entregables programados en el período y filtros seleccionados."
      );
    } else {
      detailRows.forEach((item, idx) => {
        const r = taskDataStart + idx;
        const row = ws.getRow(r);
        const bg =
          item.kind === "deliverable"
            ? COLOR.deliverableRowBg
            : idx % 2 === 0
              ? COLOR.white
              : COLOR.zebra;

        row.getCell(1).value = item.kind === "task" ? "Tarea" : "Entregable";
        row.getCell(2).value = item.num;
        row.getCell(3).value = item.cliente;
        row.getCell(4).value = item.proyecto;
        row.getCell(5).value = item.titulo;
        row.getCell(6).value = item.areas;
        row.getCell(7).value = item.responsables;
        row.getCell(8).value = item.revisor;
        row.getCell(9).value = item.fasePlat;
        row.getCell(10).value = item.inicio ? parseIsoUtc(item.inicio) : "—";
        row.getCell(11).value = item.entrega ? parseIsoUtc(item.entrega) : "—";
        row.getCell(12).value = item.estado;
        row.getCell(13).value = IMPORTANCE_META[item.prioridad]?.label || item.prioridad;
        row.getCell(14).value = item.avance;
        row.getCell(15).value = item.observaciones || "—";

        for (let c = 1; c <= COL_COUNT; c += 1) {
          const cell = row.getCell(c);
          const isDash = cell.value === "—";
          cell.font = {
            name: FONT_NAME,
            size: item.kind === "deliverable" ? 9 : 9.5,
            bold: item.kind === "task" && c === 5,
            italic: item.kind === "deliverable" && c === 5,
            color: { argb: isDash ? COLOR.textMuted : COLOR.textDark },
          };
          cell.fill = solidFill(bg);
          cell.border = thinBorder();
          cell.alignment = {
            vertical: "middle",
            horizontal: [1, 2, 9, 10, 11, 12, 13, 14].includes(c) ? "center" : "left",
            wrapText: true,
            indent: item.kind === "deliverable" && c === 5 ? 1 : 0,
          };
        }

        if (item.inicio) row.getCell(10).numFmt = "dd/mm/yyyy";
        if (item.entrega) row.getCell(11).numFmt = "dd/mm/yyyy";
        row.getCell(14).numFmt = "0%";

        if (item.kind === "deliverable") {
          applyBadge(row.getCell(1), COLOR.brandSubtle, COLOR.brandText, true);
        } else {
          applyBadge(row.getCell(1), COLOR.slateBg, COLOR.slateText, false);
        }
        const stColors = getStatusBadgeColors(item.estado);
        applyBadge(row.getCell(12), stColors.bg, stColors.fg);
        const prColors = getPriorityBadgeColors(item.prioridad);
        applyBadge(row.getCell(13), prColors.bg, prColors.fg);
      });

      const taskDataEnd = taskDataStart + detailRows.length - 1;
      const totIdx = taskDataEnd + 1;
      const taskOnlyRows = detailRows.filter((item) => item.kind === "task");
      const avgProgress =
        taskOnlyRows.length > 0
          ? taskOnlyRows.reduce((acc, item) => acc + item.avance, 0) / taskOnlyRows.length
          : detailRows.reduce((acc, item) => acc + item.avance, 0) / detailRows.length;

      const totRow = ws.getRow(totIdx);
      totRow.height = 24;
      totRow.getCell(1).value = "TOTAL";
      totRow.getCell(4).value = {
        formula: `COUNTA(A${taskDataStart}:A${taskDataEnd})`,
        result: detailRows.length,
      };
      totRow.getCell(4).numFmt = '#,##0" registros"';
      totRow.getCell(13).value = taskOnlyRows.length > 0 ? "Prom. tareas" : "Avance prom.";
      totRow.getCell(14).value = {
        formula: `IFERROR(AVERAGEIF(A${taskDataStart}:A${taskDataEnd},"Tarea",N${taskDataStart}:N${taskDataEnd}),AVERAGE(N${taskDataStart}:N${taskDataEnd}))`,
        result: avgProgress,
      };
      totRow.getCell(14).numFmt = "0.0%";

      for (let c = 1; c <= COL_COUNT; c += 1) {
        const cell = totRow.getCell(c);
        cell.font = { name: FONT_NAME, size: 10, bold: true, color: { argb: COLOR.textDark } };
        cell.fill = solidFill(COLOR.totalsBg);
        cell.border = totalsBorder();
        cell.alignment = {
          vertical: "middle",
          horizontal: c === 1 || c === 4 || c === 13 || c === 14 ? "center" : "left",
        };
      }

      ws.autoFilter = {
        from: { row: taskHeaderRowIdx, column: 1 },
        to: { row: taskDataEnd, column: COL_COUNT },
      };

      applyDynamicRowHeights(ws, taskDataStart, taskDataEnd, COL_COUNT, 22, 220);
    }

    // Anchos equilibrados compartidos por ambas matrices (A..O alineadas)
    const scheduleWidths = [
      15, // A: Plataforma / Tipo
      6,  // B: #
      17, // C: Cliente
      24, // D: Proyecto
      28, // E: Actividad / Tarea / Entregable
      21, // F: Ingeniería 1 / Área(s)
      20, // G: Ingeniería 2 / Responsable(s)
      21, // H: Modelador / Revisor
      18, // I: Dibujo / Fase · Plat.
      18, // J: Revisor / Otros / Fecha Inicio
      17, // K: Fecha Entrega
      16, // L: Estado
      14, // M: Prioridad
      12, // N: Avance
      38, // O: Nota de Estado / Observaciones y Descripción
    ];
    scheduleWidths.forEach((w, idx) => {
      ws.getColumn(idx + 1).width = w;
    });
  }

  // =========================================================================
  // HOJA 3: Desempeño Colaboradores
  // =========================================================================
  if (includePerformance) {
    const ws = workbook.addWorksheet(SHEET_NAMES.performance, {
      properties: { tabColor: { argb: "FF0284C7" } },
      views: [{ state: "frozen", xSplit: 3, ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws, { repeatHeaderRows: true });

    const headers = [
      "Colaborador",
      "Área / Departamento",
      "% Cumplimiento",
      "Tareas en período",
      "Tareas completadas",
      "Reportes Cumplido",
      "Reportes Parcial",
      "Reportes No cumplido",
      "Bitácoras Extra",
      "Días con Ausencia",
      "Reuniones / Visitas",
      "Principales causas / bloqueos",
      "Correo",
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
        "No hay colaboradores para mostrar en este período."
      );
    } else {
      let sumTasks = 0;
      let sumCompleted = 0;
      let sumCumplido = 0;
      let sumParcial = 0;
      let sumNoCumplido = 0;
      let sumExtra = 0;
      let sumAbsences = 0;
      let sumMeetings = 0;

      userStats.forEach((st, idx) => {
        const r = dataStart + idx;
        const row = ws.getRow(r);
        const bg = idx % 2 === 0 ? COLOR.white : COLOR.zebra;

        const totalRep = st.cumplido + st.parcial + st.noCumplido;
        const ratio = totalRep > 0 ? (st.cumplido + st.parcial * 0.5) / totalRep : 0;

        sumTasks += st.tasksCount;
        sumCompleted += st.tasksCompleted;
        sumCumplido += st.cumplido;
        sumParcial += st.parcial;
        sumNoCumplido += st.noCumplido;
        sumExtra += st.extraLogs;
        sumAbsences += st.absenceDays;
        sumMeetings += st.meetingEvents;

        row.getCell(1).value = st.displayName;
        row.getCell(2).value = st.department;
        row.getCell(3).value = {
          formula: `IF((F${r}+G${r}+H${r})=0,"—",(F${r}+G${r}*0.5)/(F${r}+G${r}+H${r}))`,
          result: totalRep > 0 ? ratio : "—",
        };
        row.getCell(4).value = st.tasksCount;
        row.getCell(5).value = st.tasksCompleted;
        row.getCell(6).value = st.cumplido;
        row.getCell(7).value = st.parcial;
        row.getCell(8).value = st.noCumplido;
        row.getCell(9).value = st.extraLogs;
        row.getCell(10).value = st.absenceDays;
        row.getCell(11).value = st.meetingEvents;
        row.getCell(12).value = st.topReasons || "—";
        row.getCell(13).value = st.user.email;

        for (let c = 1; c <= headers.length; c += 1) {
          const cell = row.getCell(c);
          const isMutedDash = (c === 12 && !st.topReasons) || (c === 3 && totalRep === 0);
          cell.font = {
            name: FONT_NAME,
            size: 9.5,
            bold: c === 1,
            color: { argb: isMutedDash || c === 13 ? COLOR.textMuted : COLOR.textDark },
          };
          cell.fill = solidFill(bg);
          cell.border = thinBorder();
          cell.alignment = {
            vertical: "middle",
            horizontal: c >= 3 && c <= 11 ? "center" : "left",
            wrapText: true,
          };
        }
        if (totalRep > 0) {
          row.getCell(3).numFmt = "0.0%";
          const badge = getComplianceBadgeColors(ratio);
          applyBadge(row.getCell(3), badge.bg, badge.fg);
        }
        if (st.extraLogs > 0) {
          applyBadge(row.getCell(9), COLOR.cyanBg, COLOR.cyanText);
        }
        if (st.absenceDays > 0) {
          applyBadge(row.getCell(10), COLOR.amberBg, COLOR.amberText);
        }
      });

      const dataEnd = dataStart + userStats.length - 1;
      const totIdx = dataEnd + 1;
      const totRep = sumCumplido + sumParcial + sumNoCumplido;
      const totRatio = totRep > 0 ? (sumCumplido + sumParcial * 0.5) / totRep : 0;

      const totRow = ws.getRow(totIdx);
      totRow.height = 24;
      totRow.getCell(1).value = "TOTAL / PROMEDIO";
      totRow.getCell(2).value = `${userStats.length} colaboradores`;
      totRow.getCell(3).value = {
        formula: `IF((F${totIdx}+G${totIdx}+H${totIdx})=0,"—",(F${totIdx}+G${totIdx}*0.5)/(F${totIdx}+G${totIdx}+H${totIdx}))`,
        result: totRep > 0 ? totRatio : "—",
      };
      totRow.getCell(4).value = { formula: `SUM(D${dataStart}:D${dataEnd})`, result: sumTasks };
      totRow.getCell(5).value = { formula: `SUM(E${dataStart}:E${dataEnd})`, result: sumCompleted };
      totRow.getCell(6).value = { formula: `SUM(F${dataStart}:F${dataEnd})`, result: sumCumplido };
      totRow.getCell(7).value = { formula: `SUM(G${dataStart}:G${dataEnd})`, result: sumParcial };
      totRow.getCell(8).value = { formula: `SUM(H${dataStart}:H${dataEnd})`, result: sumNoCumplido };
      totRow.getCell(9).value = { formula: `SUM(I${dataStart}:I${dataEnd})`, result: sumExtra };
      totRow.getCell(10).value = { formula: `SUM(J${dataStart}:J${dataEnd})`, result: sumAbsences };
      totRow.getCell(11).value = { formula: `SUM(K${dataStart}:K${dataEnd})`, result: sumMeetings };

      for (let c = 1; c <= headers.length; c += 1) {
        const cell = totRow.getCell(c);
        cell.font = {
          name: FONT_NAME,
          size: 10,
          bold: true,
          color: { argb: c === 3 && totRep === 0 ? COLOR.textMuted : COLOR.textDark },
        };
        cell.fill = solidFill(COLOR.totalsBg);
        cell.border = totalsBorder();
        cell.alignment = {
          vertical: "middle",
          horizontal: c >= 3 && c <= 11 ? "center" : "left",
        };
      }
      if (totRep > 0) {
        totRow.getCell(3).numFmt = "0.0%";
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
        { min: 22, max: 32 }, // Colaborador
        { min: 18, max: 24 }, // Área
        { min: 15, max: 18 }, // % Cumplimiento
        { min: 14, max: 18 }, // Tareas en período
        { min: 14, max: 18 }, // Tareas completadas
        { min: 14, max: 18 }, // Reportes Cumplido
        { min: 14, max: 17 }, // Reportes Parcial
        { min: 15, max: 19 }, // Reportes No cumplido
        { min: 13, max: 16 }, // Bitácoras Extra
        { min: 14, max: 18 }, // Días con Ausencia
        { min: 14, max: 18 }, // Reuniones / Visitas
        { min: 28, max: 46 }, // Principales causas / bloqueos
        { min: 24, max: 34 }, // Correo
      ],
      Math.max(4, dataStart + userStats.length - 1),
      true
    );
    if (userStats.length > 0) {
      applyDynamicRowHeights(ws, dataStart, dataStart + userStats.length - 1, headers.length, 22, 180);
    }
  }

  // =========================================================================
  // HOJA 4: Agenda Diaria (inspirada en Programacion, corregida e imprimible)
  // =========================================================================
  if (includeDailyGrid) {
    const ws = workbook.addWorksheet(SHEET_NAMES.dailyGrid, {
      properties: { tabColor: { argb: "FF7C3AED" } },
      views: [{ state: "frozen", xSplit: 2, ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws, { repeatHeaderRows: true, repeatLeftCols: "A:B" });

    const totalCols = 2 + days.length;
    addBanner(ws, totalCols, "COPLANNER · AGENDA DIARIA DE COLABORADORES", subtitle);

    const hRow = ws.getRow(4);
    hRow.getCell(1).value = "Área";
    hRow.getCell(2).value = "Colaborador";
    const holidayDaySet = new Set<string>();
    for (const iso of days) {
      const hasGlobalHoliday = filteredEvents.some(
        (ev) =>
          ev.user_id === null &&
          CALENDAR_EVENT_META[ev.event_type]?.isAbsence &&
          ev.start_date <= iso &&
          iso <= ev.end_date
      );
      if (hasGlobalHoliday) holidayDaySet.add(iso);
    }

    days.forEach((iso, i) => {
      const dt = parseIsoUtc(iso);
      const dd = iso.slice(8, 10);
      const wd = WEEKDAY_FULL_ES[dt.getUTCDay()];
      const mon = MONTH_SHORT_ES[dt.getUTCMonth()];
      hRow.getCell(3 + i).value = `${wd}\n${dd} ${mon}`;
    });
    styleHeaderRow(hRow, totalCols, COLOR.headerSlate);
    hRow.height = 34;
    days.forEach((iso, i) => {
      const dt = parseIsoUtc(iso);
      if (holidayDaySet.has(iso)) {
        hRow.getCell(3 + i).fill = solidFill("FFB45309");
      } else if (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) {
        hRow.getCell(3 + i).fill = solidFill(COLOR.headerWeekend);
      }
    });

    // Pre-indexar logs por usuario+día
    const logsByUserDay = new Map<string, ExportDailyLogRecord[]>();
    for (const l of filteredLogs) {
      const key = `${l.user_id}|${l.log_date}`;
      const list = logsByUserDay.get(key) || [];
      list.push(l);
      logsByUserDay.set(key, list);
    }

    const pushRichLine = (
      rich: ExcelJS.RichText[],
      parts: Array<{ text: string; bold?: boolean; color?: string }>
    ) => {
      if (rich.length > 0) {
        rich.push({ text: "\n", font: { name: FONT_NAME, size: 8.5, color: { argb: COLOR.textDark } } });
      }
      for (const p of parts) {
        rich.push({
          text: p.text,
          font: {
            name: FONT_NAME,
            size: 8.5,
            bold: Boolean(p.bold),
            color: { argb: p.color || COLOR.textDark },
          },
        });
      }
    };

    const dataStart = 5;
    let legendStartRow = dataStart + 2;

    if (reportUsers.length === 0) {
      addEmptyNoticeRow(
        ws,
        dataStart,
        totalCols,
        "No hay colaboradores para la matriz diaria."
      );
    } else {
      // Agrupar por departamento para fusionar verticalmente la columna A
      const deptBlocks: Array<{ dept: string; startRow: number; endRow: number; palette: (typeof AREA_BAND_COLORS)[number] }> = [];
      let colorCursor = 0;

      reportUsers.forEach((user, uIdx) => {
        const r = dataStart + uIdx;
        const row = ws.getRow(r);
        const deptName = normalizeDepartment(user.department);
        const prevBlock = deptBlocks[deptBlocks.length - 1];
        if (!prevBlock || prevBlock.dept !== deptName) {
          const palette = AREA_BAND_COLORS[colorCursor % AREA_BAND_COLORS.length];
          colorCursor += 1;
          deptBlocks.push({ dept: deptName, startRow: r, endRow: r, palette });
        } else {
          prevBlock.endRow = r;
        }
        const activePalette = deptBlocks[deptBlocks.length - 1].palette;
        const baseBg = uIdx % 2 === 0 ? COLOR.white : COLOR.zebra;

        const cUser = row.getCell(2);
        cUser.value = getDisplayUserName(user);
        cUser.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.textDark } };
        cUser.fill = solidFill(activePalette.userBg);
        cUser.border = thinBorder();
        cUser.alignment = { vertical: "middle", horizontal: "left", wrapText: true };

        days.forEach((iso, dIdx) => {
          const cell = row.getCell(3 + dIdx);
          const rich: ExcelJS.RichText[] = [];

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
          const dayDeliverables = filteredDeliverables.filter((d) => {
            if (d.target_date !== iso) return false;
            if (d.assignee_id) return d.assignee_id === user.id;
            return Boolean(assigneeIdsByTask.get(d.task_id)?.has(user.id));
          });

          if (absenceEv) {
            const absLabel = CALENDAR_EVENT_META[absenceEv.event_type].label.toUpperCase();
            const absColor = absenceEv.event_type === "isss" ? COLOR.redText : COLOR.amberText;
            pushRichLine(rich, [
              { text: `[${absLabel}] `, bold: true, color: absColor },
              { text: absenceEv.title, color: COLOR.textDark },
            ]);
          }
          for (const ev of otherEvents.slice(0, 2)) {
            const label = CALENDAR_EVENT_META[ev.event_type]?.label || ev.event_type;
            pushRichLine(rich, [
              { text: `${label}${ev.event_time ? ` ${ev.event_time}` : ""}: `, bold: true, color: COLOR.violetText },
              { text: ev.title, color: COLOR.textDark },
            ]);
          }
          if (otherEvents.length > 2) {
            pushRichLine(rich, [
              { text: `+${otherEvents.length - 2} evento(s)`, color: COLOR.textMuted },
            ]);
          }
          for (const t of dayTasks.slice(0, 2)) {
            pushRichLine(rich, [
              { text: `• ${t.project_title}: `, bold: true, color: COLOR.brandDark },
              { text: t.title, color: COLOR.textDark },
            ]);
          }
          if (dayTasks.length > 2) {
            pushRichLine(rich, [
              { text: `+${dayTasks.length - 2} tarea(s)`, color: COLOR.textMuted },
            ]);
          }
          for (const d of dayDeliverables) {
            const parentProjTitle =
              taskMap.get(d.task_id)?.project_title || projectMap.get(d.project_id)?.title;
            pushRichLine(rich, [
              {
                text: parentProjTitle ? `◇ ${parentProjTitle}: ` : "◇ ",
                bold: true,
                color: COLOR.brandDark,
              },
              { text: d.title, color: COLOR.textDark },
            ]);
          }
          for (const lg of dayLogs) {
            if (lg.is_extra) {
              const parts: Array<{ text: string; bold?: boolean; color?: string }> = [
                { text: "★ Extra", bold: true, color: COLOR.cyanText },
              ];
              if (lg.project_title) {
                parts.push({ text: ` (${lg.project_title})`, bold: true, color: COLOR.brandDark });
              }
              parts.push({ text: `: ${lg.extra_task_title || "Trabajo adicional"}`, color: COLOR.textDark });
              if (lg.affected_file) {
                parts.push({ text: ` [${lg.affected_file}]`, color: COLOR.textMuted });
              }
              pushRichLine(rich, parts);
            } else {
              const sym =
                lg.outcome === "cumplido" ? "✓" : lg.outcome === "parcial" ? "◐" : "✗";
              const symColor =
                lg.outcome === "cumplido"
                  ? COLOR.greenText
                  : lg.outcome === "parcial"
                    ? COLOR.amberText
                    : COLOR.redText;
              const title = lg.deliverable_title || lg.task_title || "Bitácora";
              const parts: Array<{ text: string; bold?: boolean; color?: string }> = [
                { text: `${sym} `, bold: true, color: symColor },
                { text: title, color: COLOR.textDark },
              ];
              if (lg.outcome !== "cumplido" && lg.reason) {
                parts.push({ text: ` (${lg.reason})`, color: COLOR.textMuted });
              }
              pushRichLine(rich, parts);
            }
          }

          cell.value = rich.length > 0 ? { richText: rich } : "";
          cell.border = thinBorder();
          cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };

          const hasNoCumplido = dayLogs.some((l) => !l.is_extra && l.outcome === "no_cumplido");
          const hasParcial = dayLogs.some((l) => !l.is_extra && l.outcome === "parcial");
          const hasCumplido = dayLogs.some((l) => !l.is_extra && l.outcome === "cumplido");
          const hasExtra = dayLogs.some((l) => l.is_extra);
          const dt = parseIsoUtc(iso);
          const isWeekend = dt.getUTCDay() === 0 || dt.getUTCDay() === 6;
          const isGlobalHoliday = holidayDaySet.has(iso);

          if (isGlobalHoliday) {
            cell.fill = solidFill(COLOR.holidayBg);
          } else if (absenceEv) {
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
          } else if (dayTasks.length > 0 || dayDeliverables.length > 0) {
            cell.fill = solidFill(COLOR.neutralBg);
          } else if (isWeekend) {
            cell.fill = solidFill(COLOR.weekendBg);
          } else {
            cell.fill = solidFill(baseBg);
          }
        });
      });

      // Aplicar fusiones verticales de Área en columna A
      for (const blk of deptBlocks) {
        if (blk.endRow > blk.startRow) {
          ws.mergeCells(blk.startRow, 1, blk.endRow, 1);
        }
        const aCell = ws.getCell(blk.startRow, 1);
        aCell.value = blk.dept.toUpperCase();
        aCell.font = {
          name: FONT_NAME,
          size: 9,
          bold: true,
          color: { argb: blk.palette.textFg },
        };
        aCell.fill = solidFill(blk.palette.areaBg);
        aCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        for (let rr = blk.startRow; rr <= blk.endRow; rr += 1) {
          ws.getCell(rr, 1).border = thinBorder();
        }
      }

      legendStartRow = dataStart + reportUsers.length + 1;
    }

    ws.getColumn(1).width = 18;
    ws.getColumn(2).width = 24;
    for (let c = 3; c <= totalCols; c += 1) {
      ws.getColumn(c).width = 26;
    }
    if (reportUsers.length > 0) {
      applyDynamicRowHeights(ws, dataStart, dataStart + reportUsers.length - 1, totalCols, 28, 260);
    }

    // Leyenda compacta al pie de Agenda Diaria
    const legendEndCol = Math.min(totalCols, 14);
    ws.mergeCells(legendStartRow, 1, legendStartRow, legendEndCol);
    const lCell = ws.getCell(legendStartRow, 1);
    lCell.value =
      "Leyenda:  Proyecto (verde negrita)   |   • Tarea   |   ◇ Entregable   |   ✓ Cumplido   |   ◐ Parcial   |   ✗ No cumplido   |   ★ Extra   |   Amarillo: Asueto general   |   Azul: Fin de semana";
    lCell.font = { name: FONT_NAME, size: 9, italic: true, color: { argb: COLOR.textMuted } };
    lCell.fill = solidFill(COLOR.zebra);
    lCell.border = thinBorder();
    lCell.alignment = { vertical: "middle", horizontal: "left", indent: 1, wrapText: true };
    ws.getRow(legendStartRow).height = 22;
  }

  // =========================================================================
  // HOJA 5: Bitácoras y Causas
  // =========================================================================
  if (includePerformance) {
    const ws = workbook.addWorksheet(SHEET_NAMES.logs, {
      properties: { tabColor: { argb: "FFD97706" } },
      views: [{ state: "frozen", xSplit: 4, ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws, { repeatHeaderRows: true });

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
      "Evidencias (enlaces y archivos)",
      "Última edición",
    ];
    addBanner(ws, headers.length, "COPLANNER · BITÁCORAS DIARIAS, EXTRAS, EVIDENCIAS Y CAUSAS", subtitle);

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

        const rawLinks = Array.isArray(lg.evidence_links) ? lg.evidence_links : [];
        const rawFiles = Array.isArray(lg.evidence_files) ? lg.evidence_files : [];
        const validLinks = rawLinks
          .map((l) => ({ label: (l.label || l.url || "").trim(), url: safeUrl(l.url) }))
          .filter((l): l is { label: string; url: string } => Boolean(l.url));

        row.getCell(1).value = parseIsoUtc(lg.log_date);
        row.getCell(2).value = isExtra ? "Extra" : "Programada";
        row.getCell(3).value = normalizeDepartment(author?.department);
        row.getCell(4).value = author ? getDisplayUserName(author) : "—";
        row.getCell(5).value = lg.project_client || "—";
        row.getCell(6).value = lg.project_title || "General / sin proyecto";
        row.getCell(7).value = isExtra
          ? lg.extra_task_title || "Actividad extra"
          : lg.task_title || "—";
        row.getCell(8).value = isExtra ? "—" : lg.deliverable_title || "Tarea completa";
        row.getCell(9).value = lg.affected_file || "—";
        row.getCell(10).value = outcomeLabel;
        const hasBlocker = Boolean(lg.blocker_category && lg.blocker_category !== "ninguno");
        row.getCell(11).value = hasBlocker
          ? BLOCKER_CATEGORY_LABEL[lg.blocker_category] || lg.blocker_category
          : "—";
        row.getCell(12).value = lg.reason || "—";
        row.getCell(13).value = lg.notes || "—";
        row.getCell(14).value = commentsText || "—";

        const evCell = row.getCell(15);
        if (validLinks.length === 1 && rawFiles.length === 0) {
          evCell.value = {
            text: validLinks[0].label || validLinks[0].url,
            hyperlink: validLinks[0].url,
          };
        } else if (validLinks.length > 0 || rawFiles.length > 0) {
          const evLines: string[] = [];
          for (const l of validLinks) {
            evLines.push(
              l.label && l.label !== l.url ? `Enlace: ${l.label} — ${l.url}` : `Enlace: ${l.url}`
            );
          }
          for (const f of rawFiles) {
            evLines.push(`Archivo: ${f.name || f.path}`);
          }
          evCell.value = evLines.join("\n");
        } else {
          evCell.value = "—";
        }

        row.getCell(16).value = formatDateTimeDisplay(lg.edited_at);

        for (let c = 1; c <= headers.length; c += 1) {
          const cell = row.getCell(c);
          const isDash = cell.value === "—";
          cell.font = {
            name: FONT_NAME,
            size: 9.5,
            bold: c === 7,
            color: { argb: isDash ? COLOR.textMuted : COLOR.textDark },
          };
          cell.fill = solidFill(bg);
          cell.border = thinBorder();
          cell.alignment = {
            vertical: "middle",
            horizontal: [1, 2, 10, 11, 16].includes(c) ? "center" : "left",
            wrapText: true,
          };
        }
        row.getCell(1).numFmt = "dd/mm/yyyy";

        if (validLinks.length === 1 && rawFiles.length === 0) {
          evCell.font = {
            name: FONT_NAME,
            size: 9.5,
            underline: true,
            color: { argb: COLOR.brandDark },
          };
        }

        if (isExtra) {
          applyBadge(row.getCell(2), COLOR.cyanBg, COLOR.cyanText);
        } else {
          applyBadge(row.getCell(2), COLOR.neutralBg, COLOR.neutralText, false);
        }
        const outBadge = getStatusBadgeColors(outcomeLabel);
        applyBadge(row.getCell(10), outBadge.bg, outBadge.fg);
        if (hasBlocker) {
          applyBadge(row.getCell(11), COLOR.amberBg, COLOR.amberText);
        }
      });

      const dataEnd = dataStart + filteredLogs.length - 1;
      const totIdx = dataEnd + 1;
      const countCumplido = filteredLogs.filter((l) => l.outcome === "cumplido").length;
      const countParcial = filteredLogs.filter((l) => l.outcome === "parcial").length;
      const countNoCumplido = filteredLogs.filter((l) => l.outcome === "no_cumplido").length;
      const countExtra = filteredLogs.filter((l) => l.is_extra).length;

      const totRow = ws.getRow(totIdx);
      totRow.height = 24;
      totRow.getCell(1).value = "TOTAL";
      totRow.getCell(2).value = {
        formula: `COUNTA(A${dataStart}:A${dataEnd})`,
        result: filteredLogs.length,
      };
      totRow.getCell(2).numFmt = '#,##0" entradas"';
      ws.mergeCells(totIdx, 10, totIdx, 12);
      totRow.getCell(10).value = `${countCumplido} Cumplido · ${countParcial} Parcial · ${countNoCumplido} No cumplido · ${countExtra} Extra`;

      for (let c = 1; c <= headers.length; c += 1) {
        const cell = totRow.getCell(c);
        cell.font = { name: FONT_NAME, size: 9.5, bold: true, color: { argb: COLOR.textDark } };
        cell.fill = solidFill(COLOR.totalsBg);
        cell.border = totalsBorder();
        cell.alignment = {
          vertical: "middle",
          horizontal: [1, 2, 10].includes(c) ? "center" : "left",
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
        { min: 13, max: 15 }, // Fecha
        { min: 12, max: 15 }, // Tipo
        { min: 15, max: 22 }, // Área
        { min: 20, max: 28 }, // Colaborador
        { min: 15, max: 24 }, // Cliente
        { min: 18, max: 28 }, // Proyecto
        { min: 22, max: 34 }, // Tarea / Actividad
        { min: 18, max: 28 }, // Entregable
        { min: 20, max: 32 }, // Archivo / Carpeta
        { min: 14, max: 18 }, // Resultado
        { min: 18, max: 24 }, // Categoría
        { min: 24, max: 38 }, // Causa
        { min: 26, max: 42 }, // Notas
        { min: 24, max: 38 }, // Comentarios
        { min: 26, max: 44 }, // Evidencias
        { min: 16, max: 19 }, // Última edición
      ],
      Math.max(4, dataStart + filteredLogs.length - 1),
      true
    );
    if (filteredLogs.length > 0) {
      applyDynamicRowHeights(ws, dataStart, dataStart + filteredLogs.length - 1, headers.length, 22, 240);
    }
  }

  // =========================================================================
  // HOJA 6: Eventos y Ausencias
  // =========================================================================
  if (includePerformance) {
    const ws = workbook.addWorksheet(SHEET_NAMES.events, {
      properties: { tabColor: { argb: "FFDC2626" } },
      views: [{ state: "frozen", ySplit: 4, showGridLines: true }],
    });
    configurePrintSetup(ws, { repeatHeaderRows: true });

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
      let totalDaysInPeriod = 0;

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
        totalDaysInPeriod += daysInPeriod;

        row.getCell(1).value = parseIsoUtc(ev.start_date);
        row.getCell(2).value = parseIsoUtc(ev.end_date);
        row.getCell(3).value = daysInPeriod;
        row.getCell(4).value = meta?.label || ev.event_type;
        row.getCell(5).value = meta?.isAbsence ? "Ausencia" : "Actividad";
        row.getCell(6).value = user ? normalizeDepartment(user.department) : "General";
        row.getCell(7).value = user ? getDisplayUserName(user) : "Todo el equipo";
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
      });

      const dataEnd = dataStart + filteredEvents.length - 1;
      const totIdx = dataEnd + 1;
      const totRow = ws.getRow(totIdx);
      totRow.height = 24;
      totRow.getCell(1).value = "TOTAL";
      totRow.getCell(3).value = {
        formula: `SUM(C${dataStart}:C${dataEnd})`,
        result: totalDaysInPeriod,
      };
      totRow.getCell(4).value = {
        formula: `COUNTA(D${dataStart}:D${dataEnd})`,
        result: filteredEvents.length,
      };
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
      Math.max(4, dataStart + filteredEvents.length - 1),
      true
    );
    if (filteredEvents.length > 0) {
      applyDynamicRowHeights(ws, dataStart, dataStart + filteredEvents.length - 1, headers.length, 22, 180);
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
