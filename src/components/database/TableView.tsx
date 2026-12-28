"use client";

import React from "react";
import PropertyCell, { type DatabaseViewProps } from "./PropertyCell";

export default function TableView({
  properties,
  rows,
  profiles,
  onUpdateRowTitle,
  onUpdateRowValue,
  onAddRow,
  onDeleteRow,
  onOpenRow,
}: DatabaseViewProps) {
  return (
    <div className="overflow-x-auto border-t border-neutral-200 dark:border-[#263D37]">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="bg-neutral-50 dark:bg-[#1C2E29] border-b border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase tracking-widest text-neutral-500">
            <th className="px-3 py-2.5 min-w-[210px] border-r border-neutral-200/70 dark:border-[#263D37]">
              Título
            </th>
            {properties.map((prop) => (
              <th
                key={prop.id}
                className="px-3 py-2.5 min-w-[140px] border-r border-neutral-200/70 dark:border-[#263D37]"
              >
                {prop.name}
              </th>
            ))}
            <th className="px-2 py-2.5 w-20 text-right">Acción</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200/70 dark:divide-[#263D37]">
          {rows.map((row) => (
            <tr key={row.id} className="group hover:bg-neutral-50/70 dark:hover:bg-[#1C2E29]/30">
              <td className="px-2 py-1 border-r border-neutral-200/70 dark:border-[#263D37]">
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={row.title}
                    onChange={(e) => onUpdateRowTitle(row.id, e.target.value)}
                    className="flex-1 bg-transparent border-0 focus:ring-1 focus:ring-[#0F5C4D] rounded-sm text-xs font-semibold text-neutral-900 dark:text-white p-1"
                  />
                  <button
                    type="button"
                    onClick={() => onOpenRow(row)}
                    className="opacity-0 group-hover:opacity-100 text-[10px] font-mono-tech uppercase px-1.5 py-0.5 border border-neutral-200 dark:border-[#263D37] rounded-sm text-[#0F5C4D] dark:text-emerald-400 hover:bg-white dark:hover:bg-[#14211E] shrink-0"
                  >
                    Abrir
                  </button>
                </div>
              </td>
              {properties.map((prop) => (
                <td
                  key={prop.id}
                  className="px-1.5 py-1 border-r border-neutral-200/70 dark:border-[#263D37]"
                >
                  <PropertyCell
                    property={prop}
                    value={row.values?.[prop.id]}
                    profiles={profiles}
                    onChange={(val) => onUpdateRowValue(row.id, prop.id, val)}
                    compact
                  />
                </td>
              ))}
              <td className="px-2 py-1 text-right">
                <button
                  type="button"
                  onClick={() => onDeleteRow(row.id)}
                  className="opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400 p-1"
                  title="Eliminar fila"
                >
                  <span className="material-symbols-outlined text-[15px]">delete</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        onClick={() => onAddRow()}
        className="w-full flex items-center gap-1.5 px-3 py-2 text-xs text-neutral-500 hover:text-[#0F5C4D] hover:bg-neutral-50 dark:hover:bg-[#1C2E29]/40 transition border-t border-neutral-200/70 dark:border-[#263D37]"
      >
        <span className="material-symbols-outlined text-[16px]">add</span>
        Nuevo registro
      </button>
    </div>
  );
}
