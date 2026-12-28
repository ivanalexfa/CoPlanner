import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  SHEET_NAMES,
  buildCalendarExcelBuffer,
  type CalendarExportInput,
} from "@/lib/excel-calendar-export";

const baseProfiles: CalendarExportInput["profiles"] = [
  {
    id: "u1",
    email: "ana@coplanner.local",
    full_name: "Ana Gómez",
    avatar_url: null,
    system_role: "admin",
    department: "Ingeniería",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "u2",
    email: "luis@coplanner.local",
    full_name: "Luis Pérez",
    avatar_url: null,
    system_role: "member",
    department: "Modelado",
    is_active: true,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  },
];

function createSampleInput(
  overrides: Partial<CalendarExportInput> = {}
): CalendarExportInput {
  return {
    startDate: "2026-12-01",
    endDate: "2026-12-31",
    scope: "full",
    generatedBy: "Ana Gómez",
    generatedAt: new Date("2026-12-28T15:00:00Z"),
    filters: {
      includeCompleted: true,
    },
    profiles: baseProfiles,
    projects: [
      {
        id: "p1",
        title: "Torre Norte",
        description: "Diseño integral MEP",
        client_name: "Grupo Horizonte",
        phase: "diseno",
        platform: "revit_cad",
        activity: "Coordinación HVAC",
        status_note: "Pendiente aprobación de nivel 3",
        status: "en_progreso",
        importance: "alta",
        start_date: "2026-12-01",
        due_date: "2026-12-20",
      },
    ],
    projectMembers: [
      { project_id: "p1", user_id: "u1", role_name: "Revisor / Coordinador" },
      { project_id: "p1", user_id: "u2", role_name: "Modelador" },
    ],
    tasks: [
      {
        id: "t1",
        project_id: "p1",
        title: "Modelar ductos Nivel 3",
        description: "",
        status: "en_progreso",
        importance: "critica",
        start_date: "2026-12-05",
        due_date: "2026-12-12",
        reviewer_id: "u1",
        observations: "Validar interferencias con vigas",
        project_title: "Torre Norte",
        project_client: "Grupo Horizonte",
        project_phase: "diseno",
        project_platform: "revit_cad",
      },
    ],
    taskAssignees: [{ task_id: "t1", user_id: "u2" }],
    deliverables: [
      {
        id: "d1",
        task_id: "t1",
        project_id: "p1",
        title: "Modelo RVT Nivel 3",
        target_date: "2026-12-12",
        importance: "alta",
        assignee_id: "u2",
        status: "parcial",
      },
    ],
    events: [
      {
        id: "e1",
        user_id: "u2",
        project_id: "p1",
        event_type: "permiso",
        title: "Permiso médico",
        start_date: "2026-12-10",
        end_date: "2026-12-10",
        event_time: "",
        notes: "Cita AM",
        created_by: "u1",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      },
    ],
    dailyLogs: [
      {
        id: "l1",
        project_id: "p1",
        task_id: "t1",
        deliverable_id: "d1",
        user_id: "u2",
        log_date: "2026-12-12",
        outcome: "parcial",
        reason: "Falta plano estructural actualizado",
        blocker_category: "falta_informacion",
        notes: "Se avanzó 70%",
        is_extra: false,
        project_title: "Torre Norte",
        project_client: "Grupo Horizonte",
        task_title: "Modelar ductos Nivel 3",
        deliverable_title: "Modelo RVT Nivel 3",
      },
      {
        id: "l2",
        project_id: "p1",
        task_id: null,
        deliverable_id: null,
        user_id: "u1",
        log_date: "2026-12-11",
        outcome: "cumplido",
        reason: "",
        blocker_category: "ninguno",
        notes: "Apoyo por ausencia de compañero",
        is_extra: true,
        extra_task_title: "Corrección de lámina A-102",
        affected_file: "Planos/Nivel3/A-102.dwg",
        project_title: "Torre Norte",
        project_client: "Grupo Horizonte",
      },
    ],
    dailyLogComments: [
      {
        id: "c1",
        daily_log_id: "l1",
        author_id: "u1",
        body: "Ya solicité el plano al cliente",
        created_at: "2026-12-12T18:00:00Z",
        updated_at: "2026-12-12T18:00:00Z",
      },
    ],
    ...overrides,
  };
}

describe("Exportación corporativa de Calendario a Excel (.xlsx)", () => {
  it("genera las 6 hojas en scope 'full' (<= 31 días) con campos de referencia y fórmulas válidas", async () => {
    const buffer = await buildCalendarExcelBuffer(createSampleInput());
    expect(buffer.length).toBeGreaterThan(2000);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);

    expect(wb.worksheets.map((w) => w.name)).toEqual([
      SHEET_NAMES.summary,
      SHEET_NAMES.schedule,
      SHEET_NAMES.performance,
      SHEET_NAMES.dailyGrid,
      SHEET_NAMES.logs,
      SHEET_NAMES.events,
    ]);

    const scheduleWs = wb.getWorksheet(SHEET_NAMES.schedule)!;
    const scheduleHeaders = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((c) =>
      String(scheduleWs.getRow(4).getCell(c).value)
    );
    expect(scheduleHeaders).toContain("Cliente");
    expect(scheduleHeaders).toContain("Fase");
    expect(scheduleHeaders).toContain("Plataforma");
    expect(scheduleHeaders).toContain("Revisor / Coordinador");
    expect(scheduleWs.getRow(5).getCell(2).value).toBe("Grupo Horizonte");
    expect(scheduleWs.getRow(5).getCell(5).value).toBe("REVIT + CAD");

    const perfWs = wb.getWorksheet(SHEET_NAMES.performance)!;
    const complianceFormula = perfWs.getRow(5).getCell(9).value as { formula?: string };
    expect(complianceFormula?.formula).toMatch(/^IF\(/);

    const logsWs = wb.getWorksheet(SHEET_NAMES.logs)!;
    const logHeaders = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((c) =>
      String(logsWs.getRow(4).getCell(c).value)
    );
    expect(logHeaders).toContain("Archivo / Carpeta");
    expect(logHeaders).toContain("Causa / Motivo");
    expect(String(logsWs.getRow(6).getCell(9).value)).toBe("Planos/Nivel3/A-102.dwg");
    expect(String(logsWs.getRow(5).getCell(14).value)).toContain("Ya solicité el plano");
  });

  it("genera únicamente Resumen Ejecutivo y Programación Mensual cuando scope='schedule'", async () => {
    const buffer = await buildCalendarExcelBuffer(
      createSampleInput({ scope: "schedule" })
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);

    expect(wb.worksheets.map((w) => w.name)).toEqual([
      SHEET_NAMES.summary,
      SHEET_NAMES.schedule,
    ]);
  });

  it("omite Agenda Diaria cuando scope='performance' y el rango supera los 31 días", async () => {
    const buffer = await buildCalendarExcelBuffer(
      createSampleInput({
        scope: "performance",
        startDate: "2026-11-01",
        endDate: "2026-12-31",
      })
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);

    expect(wb.worksheets.map((w) => w.name)).toEqual([
      SHEET_NAMES.summary,
      SHEET_NAMES.performance,
      SHEET_NAMES.logs,
      SHEET_NAMES.events,
    ]);
  });

  it("genera un libro válido sin errores cuando el período no tiene datos", async () => {
    const buffer = await buildCalendarExcelBuffer(
      createSampleInput({
        profiles: [],
        projects: [],
        projectMembers: [],
        tasks: [],
        taskAssignees: [],
        deliverables: [],
        events: [],
        dailyLogs: [],
        dailyLogComments: [],
      })
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);

    expect(wb.worksheets.length).toBe(6);
    const scheduleWs = wb.getWorksheet(SHEET_NAMES.schedule)!;
    expect(String(scheduleWs.getRow(5).getCell(1).value)).toContain("No hay proyectos");
  });
});
