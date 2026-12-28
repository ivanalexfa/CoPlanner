"use client";

import React from "react";
import { getSelectOptionClass } from "@/lib/domain";
import { safeUrl } from "@/lib/utils";
import type { DatabaseProperty, DatabaseRow, Profile } from "@/types/database";

interface PropertyCellProps {
  property: DatabaseProperty;
  value: unknown;
  profiles: Profile[];
  onChange: (nextVal: unknown) => void;
  compact?: boolean;
}

export default function PropertyCell({
  property,
  value,
  profiles,
  onChange,
  compact = false,
}: PropertyCellProps) {
  const baseInput = `w-full bg-transparent border-0 focus:ring-1 focus:ring-[#0F5C4D] rounded-sm text-xs p-1 text-neutral-800 dark:text-neutral-100 ${
    compact ? "py-0.5" : "py-1"
  }`;

  switch (property.type) {
    case "text":
      return (
        <input
          type="text"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          placeholder="—"
          className={baseInput}
        />
      );

    case "number":
      return (
        <input
          type="number"
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          placeholder="0"
          className={`${baseInput} font-mono-tech tabular-nums`}
        />
      );

    case "date":
      return (
        <input
          type="date"
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value || null)}
          className={`${baseInput} font-mono-tech`}
        />
      );

    case "checkbox":
      return (
        <div className="flex items-center px-1">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            className="rounded-sm border-neutral-300 text-[#0F5C4D] focus:ring-[#0F5C4D] dark:border-[#263D37] dark:text-emerald-500 dark:focus:ring-emerald-400"
          />
        </div>
      );

    case "url": {
      const href = typeof value === "string" ? safeUrl(value) : null;
      return (
        <div className="flex items-center gap-1">
          <input
            type="url"
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value)}
            placeholder="https://…"
            className={baseInput}
          />
          {href && (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0F5C4D] dark:text-emerald-400 hover:opacity-80 shrink-0 px-1"
              title="Abrir enlace"
            >
              <span className="material-symbols-outlined text-[14px]">open_in_new</span>
            </a>
          )}
        </div>
      );
    }

    case "person":
      return (
        <select
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value || null)}
          className={`${baseInput} cursor-pointer`}
        >
          <option value="">Sin asignar</option>
          {profiles.map((u) => (
            <option key={u.id} value={u.id}>
              {u.full_name || u.email}
            </option>
          ))}
        </select>
      );

    case "select": {
      const options = property.config?.options ?? [];
      const selected = options.find((o) => o.id === value);
      return (
        <div className="relative flex items-center">
          <select
            value={typeof value === "string" ? value : ""}
            onChange={(e) => onChange(e.target.value || null)}
            className={`w-full border rounded-sm text-[11px] font-medium py-0.5 px-1.5 cursor-pointer focus:ring-1 focus:ring-[#0F5C4D] ${
              selected
                ? getSelectOptionClass(selected.color)
                : "bg-transparent border-transparent text-neutral-400"
            }`}
          >
            <option value="">—</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      );
    }

    case "multi_select": {
      const options = property.config?.options ?? [];
      const current = Array.isArray(value) ? (value as string[]) : [];
      const toggle = (optId: string) => {
        const next = current.includes(optId)
          ? current.filter((x) => x !== optId)
          : [...current, optId];
        onChange(next);
      };
      return (
        <div className="flex flex-wrap gap-1 px-1 py-0.5">
          {options.map((o) => {
            const active = current.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => toggle(o.id)}
                className={`px-1.5 py-0.5 rounded-sm border text-[10px] font-medium transition ${
                  active
                    ? getSelectOptionClass(o.color)
                    : "border-neutral-200 dark:border-[#263D37] text-neutral-400 opacity-60 hover:opacity-100"
                }`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
      );
    }

    default:
      return <span className="text-xs text-neutral-400 px-1">—</span>;
  }
}

export function PropertyDisplayBadge({
  property,
  value,
  profiles,
}: {
  property: DatabaseProperty;
  value: unknown;
  profiles: Profile[];
}) {
  if (value === null || value === undefined || value === "") return null;

  if (property.type === "select") {
    const opt = property.config?.options?.find((o) => o.id === value);
    if (!opt) return null;
    return (
      <span className={`inline-flex px-1.5 py-0.5 rounded-sm border text-[10px] font-medium ${getSelectOptionClass(opt.color)}`}>
        {opt.label}
      </span>
    );
  }

  if (property.type === "multi_select" && Array.isArray(value)) {
    return (
      <span className="inline-flex flex-wrap gap-1">
        {value.map((id) => {
          const opt = property.config?.options?.find((o) => o.id === id);
          if (!opt) return null;
          return (
            <span
              key={opt.id}
              className={`inline-flex px-1.5 py-0.5 rounded-sm border text-[10px] font-medium ${getSelectOptionClass(opt.color)}`}
            >
              {opt.label}
            </span>
          );
        })}
      </span>
    );
  }

  if (property.type === "person") {
    const user = profiles.find((u) => u.id === value);
    if (!user) return null;
    return (
      <span className="text-[11px] text-neutral-600 dark:text-neutral-300 font-medium">
        {user.full_name || user.email}
      </span>
    );
  }

  if (property.type === "checkbox") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-mono-tech uppercase text-neutral-500">
        <span className="material-symbols-outlined text-[13px]">
          {value ? "check_box" : "check_box_outline_blank"}
        </span>
        {property.name}
      </span>
    );
  }

  return (
    <span className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400 truncate max-w-[140px]">
      {String(value)}
    </span>
  );
}

export interface DatabaseViewProps {
  properties: DatabaseProperty[];
  rows: DatabaseRow[];
  profiles: Profile[];
  groupByPropertyId?: string | null;
  datePropertyId?: string | null;
  onUpdateRowTitle: (rowId: string, title: string) => void;
  onUpdateRowValue: (rowId: string, propertyId: string, value: unknown) => void;
  onAddRow: (presetValues?: Record<string, unknown>, title?: string) => void;
  onDeleteRow: (rowId: string) => void;
  onOpenRow: (row: DatabaseRow) => void;
}
