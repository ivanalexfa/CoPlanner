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
        description: "Incluir retornos y difusores",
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
        description: "Versión revisada sin choques",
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
        evidence_links: [
          { label: "Carpeta Drive", url: "https://drive.google.com/drive/folders/abc123" },
        ],
        evidence_files: [],
        edited_at: "2026-12-12T19:30:00Z",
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
        evidence_links: [
          { label: "Lámina PDF", url: "https://example.com/a-102.pdf" },
        ],
        evidence_files: [
          { name: "Captura.png", path: "p1/u1/captura.png", size: 12000, mimeType: "image/png" },
        ],
        edited_at: null,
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
    // Bloque 1: Fase DISEÑO (fila 4 banner, fila 5-6 cabeceras con subroles, fila 7 proyecto)
    expect(String(scheduleWs.getRow(4).getCell(1).value)).toContain("FASE: DISEÑO");
    expect(scheduleWs.getRow(5).getCell(6).value).toBe("RESPONSABLES");
    expect(scheduleWs.getRow(6).getCell(6).value).toBe("Ingeniería 1");
    expect(scheduleWs.getRow(6).getCell(8).value).toBe("Modelador");
    expect(scheduleWs.getRow(6).getCell(10).value).toBe("Revisor / Otros");
    expect(scheduleWs.getRow(7).getCell(1).value).toBe("REVIT + CAD");
    expect(scheduleWs.getRow(7).getCell(2).value).toBe(1);
    expect(scheduleWs.getRow(7).getCell(3).value).toBe("Grupo Horizonte");
    expect(scheduleWs.getRow(7).getCell(4).value).toBe("Torre Norte");
    expect(String(scheduleWs.getRow(7).getCell(8).value)).toContain("Luis Pérez");
    expect(String(scheduleWs.getRow(7).getCell(10).value)).toContain("Ana Gómez");
    expect(String(scheduleWs.getRow(7).getCell(15).value)).toContain("Pendiente aprobación");
    expect(String(scheduleWs.getRow(7).getCell(15).value)).toContain("Diseño integral MEP");

    // Bloque 2: DETALLE DE TAREAS Y ENTREGABLES (fila 9 banner, 10 header, 11 Tarea, 12 Entregable, 13 TOTAL)
    expect(String(scheduleWs.getRow(9).getCell(1).value)).toContain("DETALLE DE TAREAS Y ENTREGABLES");
    expect(scheduleWs.getRow(11).getCell(1).value).toBe("Tarea");
    expect(String(scheduleWs.getRow(11).getCell(15).value)).toContain("Validar interferencias");
    expect(String(scheduleWs.getRow(11).getCell(15).value)).toContain("Incluir retornos");
    expect(scheduleWs.getRow(12).getCell(1).value).toBe("Entregable");
    expect(String(scheduleWs.getRow(12).getCell(5).value)).toContain("Modelo RVT Nivel 3");
    const schedTotal = scheduleWs.getRow(13).getCell(4).value as { formula?: string; result?: number };
    expect(schedTotal.result).toBe(2);

    const summaryWs = wb.getWorksheet(SHEET_NAMES.summary)!;
    const kpiPct = summaryWs.getRow(11).getCell(7).value as { formula?: string; result?: number };
    expect(kpiPct.formula).toContain("IFERROR");
    expect(kpiPct.result).toBeCloseTo(0.5, 4);

    const perfWs = wb.getWorksheet(SHEET_NAMES.performance)!;
    expect(perfWs.getRow(4).getCell(1).value).toBe("Colaborador");
    expect(perfWs.getRow(4).getCell(3).value).toBe("% Cumplimiento");
    const complianceFormula = perfWs.getRow(5).getCell(3).value as {
      formula?: string;
      result?: number | string;
    };
    expect(complianceFormula?.formula).toMatch(/^IF\(/);
    expect(complianceFormula?.result).toBeDefined();

    const gridWs = wb.getWorksheet(SHEET_NAMES.dailyGrid)!;
    expect(String(gridWs.getRow(4).getCell(3).value)).toBe("Martes\n01 Dic");
    const luisRowIdx = [5, 6].find((r) => String(gridWs.getRow(r).getCell(2).value) === "Luis Pérez")!;
    expect(luisRowIdx).toBeGreaterThanOrEqual(5);
    // Día 12 está en col 3 + 11 = 14 (richText)
    const day12Val = gridWs.getRow(luisRowIdx).getCell(14).value as {
      richText?: Array<{ text: string }>;
    };
    const day12Text = day12Val?.richText?.map((p) => p.text).join("") || String(day12Val);
    expect(day12Text).toContain("◇ Torre Norte: Modelo RVT Nivel 3");
    expect(String(gridWs.getRow(8).getCell(1).value)).toContain("Leyenda:");

    const logsWs = wb.getWorksheet(SHEET_NAMES.logs)!;
    const logHeaders = Array.from({ length: 16 }, (_, i) =>
      String(logsWs.getRow(4).getCell(i + 1).value)
    );
    expect(logHeaders).toContain("Archivo / Carpeta");
    expect(logHeaders).toContain("Causa / Motivo");
    expect(logHeaders).toContain("Evidencias (enlaces y archivos)");
    expect(logHeaders).toContain("Última edición");
    expect(String(logsWs.getRow(6).getCell(9).value)).toBe("Planos/Nivel3/A-102.dwg");
    expect(String(logsWs.getRow(6).getCell(11).value)).toBe("—");
    expect(String(logsWs.getRow(5).getCell(14).value)).toContain("Ya solicité el plano");
    // Un solo enlace -> hipervínculo clicable
    const singleLink = logsWs.getRow(5).getCell(15).value as { text?: string; hyperlink?: string };
    expect(singleLink.hyperlink).toBe("https://drive.google.com/drive/folders/abc123");
    expect(singleLink.text).toBe("Carpeta Drive");
    expect(String(logsWs.getRow(5).getCell(16).value)).not.toBe("—");
    // Enlace + archivo -> multilínea
    const mixedEv = String(logsWs.getRow(6).getCell(15).value);
    expect(mixedEv).toContain("Enlace: Lámina PDF — https://example.com/a-102.pdf");
    expect(mixedEv).toContain("Archivo: Captura.png");
    // Fila TOTAL
    expect(logsWs.getRow(7).getCell(1).value).toBe("TOTAL");
    const logTotal = logsWs.getRow(7).getCell(2).value as { formula?: string; result?: number };
    expect(logTotal.result).toBe(2);
  });

  it("incluye usuarios inactivos con bitácoras en el período para cuadrar totales", async () => {
    const inactiveUser = {
      ...baseProfiles[1],
      id: "u3",
      email: "ex@coplanner.local",
      full_name: "Carlos Ex",
      is_active: false,
    };
    const input = createSampleInput({
      profiles: [...baseProfiles, inactiveUser],
      dailyLogs: [
        ...createSampleInput().dailyLogs,
        {
          id: "l3",
          project_id: "p1",
          task_id: "t1",
          deliverable_id: "d1",
          user_id: "u3",
          log_date: "2026-12-13",
          outcome: "cumplido",
          reason: "",
          blocker_category: "ninguno",
          notes: "Cerrado antes de salir",
          is_extra: false,
          project_title: "Torre Norte",
          project_client: "Grupo Horizonte",
          task_title: "Modelar ductos Nivel 3",
          deliverable_title: "Modelo RVT Nivel 3",
        },
      ],
    });
    const buffer = await buildCalendarExcelBuffer(input);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<typeof wb.xlsx.load>[0]);

    const perfWs = wb.getWorksheet(SHEET_NAMES.performance)!;
    const names = [5, 6, 7].map((r) => String(perfWs.getRow(r).getCell(1).value));
    expect(names).toContain("Carlos Ex (Inactivo)");

    const totalCumplido = perfWs.getRow(8).getCell(6).value as { result?: number };
    const summaryWs = wb.getWorksheet(SHEET_NAMES.summary)!;
    expect(summaryWs.getRow(11).getCell(4).value).toBe(totalCumplido.result);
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
