"use client";

import React from "react";
import { resolvePageCover } from "@/lib/page-covers";
import { PropertyDisplayBadge, type DatabaseViewProps } from "./PropertyCell";
import AppIcon from "@/components/ui/AppIcon";

export default function GalleryView({
  properties,
  rows,
  profiles,
  onAddRow,
  onOpenRow,
}: DatabaseViewProps) {
  return (
    <div className="p-4 border-t border-neutral-200 dark:border-[#263D37]">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {rows.map((row) => {
          const cover = resolvePageCover(row.cover_url);
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => onOpenRow(row)}
              className="card-flat overflow-hidden text-left group hover:border-neutral-900 dark:hover:border-emerald-400 transition flex flex-col"
            >
              <div
                className="aspect-[16/9] bg-neutral-100 dark:bg-[#0E1715] overflow-hidden flex items-center justify-center"
                style={cover?.kind === "style" ? cover.style : undefined}
              >
                {cover?.kind === "image" ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={cover.src}
                    alt={row.title}
                    className="w-full h-full object-cover transition duration-500 group-hover:scale-105"
                  />
                ) : cover?.kind === "style" ? null : (
                  <AppIcon name="article" size={32} className="text-neutral-300 dark:text-slate-700" />
                )}
              </div>
              <div className="p-3.5 space-y-2 flex-1">
                <p className="text-sm font-bold text-neutral-900 dark:text-white group-hover:text-[#0F5C4D] dark:group-hover:text-emerald-400 line-clamp-2">
                  {row.title || "Sin título"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {properties.slice(0, 3).map((p) => (
                    <PropertyDisplayBadge
                      key={p.id}
                      property={p}
                      value={row.values?.[p.id]}
                      profiles={profiles}
                    />
                  ))}
                </div>
              </div>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onAddRow()}
          className="border border-dashed border-neutral-300 dark:border-[#263D37] rounded-sm min-h-[160px] flex flex-col items-center justify-center gap-1.5 text-neutral-400 hover:text-[#0F5C4D] hover:border-[#0F5C4D] transition"
        >
          <AppIcon name="add" size={24} />
          <span className="text-xs font-medium">Nuevo registro</span>
        </button>
      </div>
    </div>
  );
}
