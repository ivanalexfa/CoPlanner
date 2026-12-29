"use client";

import React from "react";
import { PropertyDisplayBadge, type DatabaseViewProps } from "./PropertyCell";
import AppIcon from "@/components/ui/AppIcon";

export default function ListView({
  properties,
  rows,
  profiles,
  onAddRow,
  onOpenRow,
}: DatabaseViewProps) {
  return (
    <div className="border-t border-neutral-200 dark:border-[#263D37] divide-y divide-neutral-100 dark:divide-[#263D37]">
      {rows.map((row) => (
        <button
          key={row.id}
          type="button"
          onClick={() => onOpenRow(row)}
          className="w-full flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-neutral-50 dark:hover:bg-[#1C2E29]/40 transition"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AppIcon name="description" size={16} className="text-[#0F5C4D] dark:text-emerald-400" />
            <span className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
              {row.title || "Sin título"}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-2">
            {properties.slice(0, 4).map((p) => (
              <PropertyDisplayBadge
                key={p.id}
                property={p}
                value={row.values?.[p.id]}
                profiles={profiles}
              />
            ))}
          </span>
        </button>
      ))}
      <button
        type="button"
        onClick={() => onAddRow()}
        className="w-full flex items-center gap-1.5 px-4 py-2 text-xs text-neutral-500 hover:text-[#0F5C4D] hover:bg-neutral-50 dark:hover:bg-[#1C2E29]/40 transition"
      >
        <AppIcon name="add" size={16} />
        Nuevo elemento
      </button>
    </div>
  );
}
