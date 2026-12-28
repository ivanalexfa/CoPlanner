"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from "date-fns";
import { useToast } from "@/components/layout/ToastProvider";

export type CalendarExportScope = "full" | "schedule" | "performance";

interface ExportCalendarModalProps {
  open: boolean;
  onClose: () => void;
  calendarMode: "monthly" | "weekly";
  cursor: Date;
  departments: string[];
  projects: { id: string; title: string; client_name?: string }[];
  defaultDepartment?: string;
  defaultProjectId?: string;
  defaultIncludeCompleted?: boolean;
}

type PresetKey = "month" | "week" | "prev_month" | "last_30" | "custom";

function formatIso(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

function getInclusiveDays(startIso: string, endIso: string): number {
  if (!startIso || !endIso) return 0;
  const s = new Date(`${startIso}T00:00:00Z`).getTime();
  const e = new Date(`${endIso}T00:00:00Z`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return 0;
  return Math.floor((e - s) / 86400000) + 1;
}

function getSheetPreview(scope: CalendarExportScope, dayCount: number): string[] {
  const list = ["Resumen Ejecutivo"];
  if (scope === "full" || scope === "schedule") {
    list.push("Programación Mensual");
  }
  if (scope === "full" || scope === "performance") {
    list.push("Desempeño Colaboradores");
    if (dayCount > 0 && dayCount <= 31) {
      list.push("Agenda Diaria");
    }
    list.push("Bitácoras y Causas", "Eventos y Ausencias");
  }
  return list;
}

export default function ExportCalendarModal({
  open,
  onClose,
  calendarMode,
  cursor,
  departments,
  projects,
  defaultDepartment = "",
  defaultProjectId = "",
  defaultIncludeCompleted = true,
}: ExportCalendarModalProps) {
  const toast = useToast();
  const [preset, setPreset] = useState<PresetKey>("month");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [scope, setScope] = useState<CalendarExportScope>("full");
  const [department, setDepartment] = useState(defaultDepartment);
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [includeCompleted, setIncludeCompleted] = useState(defaultIncludeCompleted);
  const [downloading, setDownloading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    setErrorMsg("");
    setScope("full");
    setDepartment(defaultDepartment);
    setProjectId(defaultProjectId);
    setIncludeCompleted(defaultIncludeCompleted);

    if (calendarMode === "weekly") {
      setPreset("week");
      setStartDate(formatIso(startOfWeek(cursor, { weekStartsOn: 1 })));
      setEndDate(formatIso(endOfWeek(cursor, { weekStartsOn: 1 })));
    } else {
      setPreset("month");
      setStartDate(formatIso(startOfMonth(cursor)));
      setEndDate(formatIso(endOfMonth(cursor)));
    }
  }, [
    open,
    calendarMode,
    cursor,
    defaultDepartment,
    defaultProjectId,
    defaultIncludeCompleted,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !downloading) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, downloading, onClose]);

  const applyPreset = (key: PresetKey) => {
    setPreset(key);
    setErrorMsg("");
    if (key === "month") {
      setStartDate(formatIso(startOfMonth(cursor)));
      setEndDate(formatIso(endOfMonth(cursor)));
    } else if (key === "week") {
      setStartDate(formatIso(startOfWeek(cursor, { weekStartsOn: 1 })));
      setEndDate(formatIso(endOfWeek(cursor, { weekStartsOn: 1 })));
    } else if (key === "prev_month") {
      const prev = subMonths(cursor, 1);
      setStartDate(formatIso(startOfMonth(prev)));
      setEndDate(formatIso(endOfMonth(prev)));
    } else if (key === "last_30") {
      const today = new Date();
      setStartDate(formatIso(subDays(today, 29)));
      setEndDate(formatIso(today));
    }
  };

  const dayCount = useMemo(() => getInclusiveDays(startDate, endDate), [startDate, endDate]);
  const sheets = useMemo(() => getSheetPreview(scope, dayCount), [scope, dayCount]);

  if (!open) return null;

  const isRangeValid = Boolean(startDate && endDate && endDate >= startDate && dayCount <= 366);
  const dailyGridOmitted =
    (scope === "full" || scope === "performance") && dayCount > 31;

  const handleDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!startDate || !endDate || endDate < startDate) {
      setErrorMsg("Selecciona un rango de fechas válido (Hasta ≥ Desde).");
      return;
    }
    if (dayCount > 366) {
      setErrorMsg("El rango máximo permitido es de 366 días.");
      return;
    }

    setDownloading(true);
    try {
      const params = new URLSearchParams({
        startDate,
        endDate,
        scope,
        includeCompleted: includeCompleted ? "true" : "false",
      });
      if (department) params.set("department", department);
      if (projectId) params.set("projectId", projectId);

      const res = await fetch(`/api/admin/calendar/export?${params.toString()}`, {
        method: "GET",
        credentials: "same-origin",
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || `No se pudo generar el archivo (HTTP ${res.status}).`);
      }

      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/i);
      const filename =
        match?.[1] || `CoPlanner_Calendario_${startDate}_a_${endDate}.xlsx`;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      toast.success("Reporte Excel generado", filename);
      onClose();
    } catch (err) {
      setErrorMsg((err as Error).message || "Error al exportar a Excel.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-neutral-950/50 dark:bg-black/70 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !downloading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-excel-title"
        className="w-full max-w-2xl bg-white dark:bg-[#14211E] border border-neutral-200 dark:border-[#263D37] shadow-2xl overflow-hidden"
      >
        {/* Cabecera */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/70 dark:bg-[#0E1715]/60">
          <div>
            <p className="text-[10px] font-mono-tech uppercase tracking-widest text-[#0F5C4D] dark:text-emerald-400">
              Reporte Corporativo
            </p>
            <h2
              id="export-excel-title"
              className="text-base font-bold text-neutral-950 dark:text-white mt-0.5"
            >
              Exportar Calendario y Desempeño a Excel (.xlsx)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={downloading}
            aria-label="Cerrar"
            className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-[#1C2E29] transition disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleDownload} className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Rangos rápidos */}
          <div className="space-y-2">
            <label className="block text-[11px] font-mono-tech uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
              Período de análisis
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { key: "month", label: "Mes visible" },
                  { key: "week", label: "Semana visible" },
                  { key: "prev_month", label: "Mes anterior" },
                  { key: "last_30", label: "Últimos 30 días" },
                  { key: "custom", label: "Personalizado" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => applyPreset(item.key)}
                  className={`px-2.5 py-1 text-xs font-medium border transition ${
                    preset === item.key
                      ? "bg-[#0F5C4D] text-white border-[#0F5C4D] dark:bg-emerald-700 dark:border-emerald-700"
                      : "bg-white dark:bg-[#0E1715] text-neutral-700 dark:text-neutral-300 border-neutral-200 dark:border-[#263D37] hover:border-[#0F5C4D]/50"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                  Desde
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setPreset("custom");
                    setStartDate(e.target.value);
                    setErrorMsg("");
                  }}
                  required
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-[11px] text-neutral-500 dark:text-neutral-400 mb-1">
                  Hasta
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setPreset("custom");
                    setEndDate(e.target.value);
                    setErrorMsg("");
                  }}
                  required
                  className="input-field"
                />
              </div>
            </div>
            {dayCount > 0 && (
              <p className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                Rango seleccionado: <strong className="text-neutral-800 dark:text-neutral-200">{dayCount}</strong>{" "}
                {dayCount === 1 ? "día" : "días"} (máximo 366).
              </p>
            )}
          </div>

          {/* Alcance */}
          <div className="space-y-2">
            <label className="block text-[11px] font-mono-tech uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
              Contenido del archivo
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    value: "full",
                    title: "Reporte completo",
                    desc: "Programación + Desempeño + Bitácoras",
                  },
                  {
                    value: "schedule",
                    title: "Programación mensual",
                    desc: "Resumen + Proyectos y Tareas",
                  },
                  {
                    value: "performance",
                    title: "Desempeño y causas",
                    desc: "Colaboradores + Bitácoras + Eventos",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setScope(opt.value)}
                  className={`p-3 text-left border transition ${
                    scope === opt.value
                      ? "border-[#0F5C4D] bg-[#0F5C4D]/[0.06] dark:border-emerald-500 dark:bg-emerald-950/40"
                      : "border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#0E1715]/60 hover:border-neutral-300 dark:hover:border-[#36544C]"
                  }`}
                >
                  <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                    {opt.title}
                  </p>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 leading-snug">
                    {opt.desc}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Filtros opcionales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-mono-tech uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-1">
                Área / Departamento
              </label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="input-field"
              >
                <option value="">Todas las áreas</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-mono-tech uppercase tracking-wider text-neutral-600 dark:text-neutral-300 mb-1">
                Proyecto
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="input-field"
              >
                <option value="">Todos los proyectos</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.client_name ? `${p.title} (${p.client_name})` : p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeCompleted}
              onChange={(e) => setIncludeCompleted(e.target.checked)}
              className="border-neutral-300 dark:border-[#263D37] text-[#0F5C4D] focus:ring-[#0F5C4D]"
            />
            Incluir proyectos y tareas completadas en el reporte
          </label>

          {/* Vista previa de hojas */}
          <div className="p-3 bg-neutral-50 dark:bg-[#0E1715]/80 border border-neutral-200 dark:border-[#263D37] space-y-2">
            <p className="text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Hojas que contendrá el libro Excel ({sheets.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {sheets.map((name) => (
                <span
                  key={name}
                  className="px-2 py-0.5 text-[11px] font-medium bg-white dark:bg-[#14211E] border border-neutral-200 dark:border-[#263D37] text-neutral-800 dark:text-neutral-200"
                >
                  {name}
                </span>
              ))}
            </div>
            {dailyGridOmitted && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                La matriz <strong>Agenda Diaria</strong> se omite automáticamente cuando el rango
                supera los 31 días para mantener legible el archivo al imprimir.
              </p>
            )}
          </div>

          {errorMsg && (
            <div className="p-2.5 border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-xs text-[#B91C1C] dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {/* Acciones */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-[#263D37]">
            <button
              type="button"
              onClick={onClose}
              disabled={downloading}
              className="btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={downloading || !isRangeValid}
              className="btn-primary disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[16px]">
                {downloading ? "hourglass_top" : "download"}
              </span>
              {downloading ? "Generando Excel..." : "Descargar Excel (.xlsx)"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
