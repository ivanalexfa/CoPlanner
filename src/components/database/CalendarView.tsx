"use client";

import React, { useMemo, useState } from "react";
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns";
import { es } from "date-fns/locale";
import type { DatabaseViewProps } from "./PropertyCell";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export default function CalendarView({
  properties,
  rows,
  datePropertyId,
  onAddRow,
  onOpenRow,
}: DatabaseViewProps) {
  const [cursor, setCursor] = useState(() => new Date());

  const dateProp =
    properties.find((p) => p.id === datePropertyId) ||
    properties.find((p) => p.type === "date");

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [cursor]);

  if (!dateProp) {
    return (
      <div className="p-6 text-center text-xs text-neutral-500 border-t border-neutral-200 dark:border-[#263D37]">
        Añade una propiedad de tipo <strong>Fecha</strong> para activar la vista de Calendario.
      </div>
    );
  }

  return (
    <div className="border-t border-neutral-200 dark:border-[#263D37]">
      <div className="flex items-center justify-between px-4 py-2.5 bg-neutral-50 dark:bg-[#1C2E29]/40 border-b border-neutral-200 dark:border-[#263D37]">
        <span className="text-xs font-bold uppercase tracking-wider font-mono-tech text-neutral-900 dark:text-white capitalize">
          {format(cursor, "MMMM yyyy", { locale: es })}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCursor((d) => subMonths(d, 1))}
            className="btn-ghost p-1"
            aria-label="Mes anterior"
          >
            <span className="material-symbols-outlined text-[16px]">chevron_left</span>
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date())}
            className="btn-secondary py-1 px-2 text-[10px] font-mono-tech uppercase"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={() => setCursor((d) => addMonths(d, 1))}
            className="btn-ghost p-1"
            aria-label="Mes siguiente"
          >
            <span className="material-symbols-outlined text-[16px]">chevron_right</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/60 dark:bg-[#0E1715]/40">
        {WEEKDAYS.map((wd) => (
          <div
            key={wd}
            className="px-2 py-1.5 text-[10px] font-mono-tech uppercase tracking-wider text-neutral-400 text-center"
          >
            {wd}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 divide-x divide-y divide-neutral-200/70 dark:divide-[#263D37]">
        {days.map((day) => {
          const iso = format(day, "yyyy-MM-dd");
          const dayRows = rows.filter((r) => r.values?.[dateProp.id] === iso);
          const inMonth = isSameMonth(day, cursor);
          return (
            <div
              key={iso}
              className={`min-h-[92px] p-1.5 flex flex-col gap-1 group ${
                inMonth ? "bg-white dark:bg-[#14211E]" : "bg-neutral-50/60 dark:bg-[#0E1715]/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <span
                  className={`text-[10px] font-mono-tech px-1 rounded-sm ${
                    isToday(day)
                      ? "bg-[#0F5C4D] text-white font-semibold"
                      : inMonth
                        ? "text-neutral-600 dark:text-neutral-300"
                        : "text-neutral-400"
                  }`}
                >
                  {format(day, "d")}
                </span>
                <button
                  type="button"
                  onClick={() => onAddRow({ [dateProp.id]: iso })}
                  className="opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
                  title="Añadir registro este día"
                >
                  <span className="material-symbols-outlined text-[14px]">add</span>
                </button>
              </div>
              <div className="space-y-1">
                {dayRows.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => onOpenRow(row)}
                    className="w-full text-left px-1.5 py-1 rounded-sm bg-[#0F5C4D]/10 hover:bg-[#0F5C4D]/20 text-[#0F5C4D] dark:text-emerald-300 text-[10px] font-medium truncate transition"
                  >
                    {row.title || "Sin título"}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
