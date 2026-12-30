"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { getSelectOptionClass } from "@/lib/domain";
import { PropertyDisplayBadge, type DatabaseViewProps } from "./PropertyCell";
import type { DatabaseProperty, DatabaseRow, Profile } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";

function KanbanCardBody({
  row,
  displayProps,
  profiles,
  isOverlay = false,
}: {
  row: DatabaseRow;
  displayProps: DatabaseProperty[];
  profiles: Profile[];
  isOverlay?: boolean;
}) {
  return (
    <div
      className={`card-flat p-3 space-y-2 transition-[border-color,opacity] duration-150 ${
        isOverlay
          ? "shadow-xl border-[#0F5C4D] dark:border-emerald-400 cursor-grabbing"
          : "cursor-grab active:cursor-grabbing pointer-fine:hover:border-neutral-900 dark:pointer-fine:hover:border-emerald-400"
      }`}
    >
      <p className="text-xs font-semibold text-neutral-900 dark:text-white leading-snug">
        {row.title || "Sin título"}
      </p>
      {displayProps.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {displayProps.slice(0, 3).map((p) => (
            <PropertyDisplayBadge
              key={p.id}
              property={p}
              value={row.values?.[p.id]}
              profiles={profiles}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function KanbanCard({
  row,
  displayProps,
  profiles,
  recentlyDraggedRef,
  onOpenRow,
}: {
  row: DatabaseRow;
  displayProps: DatabaseProperty[];
  profiles: Profile[];
  recentlyDraggedRef: React.MutableRefObject<boolean>;
  onOpenRow: (row: DatabaseRow) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: row.id,
  });

  const handleClick = () => {
    if (recentlyDraggedRef.current) return;
    onOpenRow(row);
  };

  return (
    <div
      ref={setNodeRef}
      style={{ opacity: isDragging ? 0.35 : 1 }}
      data-no-press
      data-dnd-sortable
      {...listeners}
      {...attributes}
      onClick={handleClick}
      className="cursor-grab active:cursor-grabbing select-none touch-none"
    >
      <KanbanCardBody row={row} displayProps={displayProps} profiles={profiles} />
    </div>
  );
}

function KanbanColumn({
  id,
  label,
  colorClass,
  count,
  onAdd,
  children,
}: {
  id: string;
  label: string;
  colorClass: string;
  count: number;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });

  return (
    <div
      ref={setNodeRef}
      className={`w-64 shrink-0 flex flex-col rounded-sm p-2.5 space-y-2 border transition ${
        isOver
          ? "bg-[#0F5C4D]/5 border-[#0F5C4D]"
          : "bg-neutral-50/80 dark:bg-[#0E1715]/60 border-neutral-200 dark:border-[#263D37]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <span className={`px-2 py-0.5 rounded-sm border text-[10px] font-mono-tech uppercase tracking-wider font-semibold ${colorClass}`}>
          {label}
        </span>
        <span className="text-[11px] font-mono-tech text-neutral-400">{count}</span>
      </div>
      <div className="space-y-2 min-h-[44px]">{children}</div>
      <button
        type="button"
        onClick={onAdd}
        className="w-full flex items-center gap-1 px-2 py-1.5 text-[11px] text-neutral-500 hover:text-[#0F5C4D] rounded-sm hover:bg-white dark:hover:bg-[#14211E] transition"
      >
        <AppIcon name="add" size={16} />
        Añadir
      </button>
    </div>
  );
}

export default function KanbanView({
  properties,
  rows,
  profiles,
  groupByPropertyId,
  onUpdateRowValue,
  onAddRow,
  onOpenRow,
}: DatabaseViewProps) {
  const [mounted, setMounted] = useState(false);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const recentlyDraggedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const groupProp =
    properties.find((p) => p.id === groupByPropertyId) ||
    properties.find((p) => p.type === "select" || p.type === "person");

  if (!groupProp) {
    return (
      <div className="p-6 text-center text-xs text-neutral-500 border-t border-neutral-200 dark:border-[#263D37]">
        Añade una propiedad de tipo <strong>Selección</strong> o <strong>Usuario</strong> para agrupar el tablero Kanban.
      </div>
    );
  }

  const columns =
    groupProp.type === "select"
      ? [
          ...(groupProp.config?.options ?? []).map((o) => ({
            id: o.id,
            label: o.label,
            colorClass: getSelectOptionClass(o.color),
          })),
          {
            id: "__empty__",
            label: "Sin clasificar",
            colorClass: "bg-neutral-100 text-neutral-600 border-neutral-200",
          },
        ]
      : [
          ...profiles.map((u) => ({
            id: u.id,
            label: u.full_name || u.email,
            colorClass: "bg-[#0F5C4D]/10 text-[#0F5C4D] border-[#0F5C4D]/30 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700",
          })),
          {
            id: "__empty__",
            label: "Sin asignar",
            colorClass: "bg-neutral-100 text-neutral-600 border-neutral-200",
          },
        ];

  const clearRecentlyDragged = () => {
    setTimeout(() => {
      recentlyDraggedRef.current = false;
    }, 120);
  };

  const handleDragStart = (event: DragStartEvent) => {
    recentlyDraggedRef.current = true;
    setActiveRowId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveRowId(null);
    clearRecentlyDragged();
    const { active, over } = event;
    if (!over) return;
    const rowId = String(active.id);
    const colId = String(over.id);
    const nextValue = colId === "__empty__" ? null : colId;
    onUpdateRowValue(rowId, groupProp.id, nextValue);
  };

  const handleDragCancel = () => {
    setActiveRowId(null);
    clearRecentlyDragged();
  };

  const displayProps = properties.filter((p) => p.id !== groupProp.id);
  const activeRow = activeRowId ? rows.find((r) => r.id === activeRowId) ?? null : null;

  return (
    <div className="p-4 border-t border-neutral-200 dark:border-[#263D37] overflow-x-auto">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="flex gap-3 items-start min-w-max">
          {columns.map((col) => {
            const colRows = rows.filter((r) => {
              const raw = r.values?.[groupProp.id];
              if (col.id === "__empty__") return !raw;
              return raw === col.id;
            });
            return (
              <KanbanColumn
                key={col.id}
                id={col.id}
                label={col.label}
                colorClass={col.colorClass}
                count={colRows.length}
                onAdd={() =>
                  onAddRow(
                    col.id === "__empty__" ? {} : { [groupProp.id]: col.id }
                  )
                }
              >
                {colRows.map((row) => (
                  <KanbanCard
                    key={row.id}
                    row={row}
                    displayProps={displayProps}
                    profiles={profiles}
                    recentlyDraggedRef={recentlyDraggedRef}
                    onOpenRow={onOpenRow}
                  />
                ))}
              </KanbanColumn>
            );
          })}
        </div>

        {mounted
          ? createPortal(
              <DragOverlay
                zIndex={90}
                dropAnimation={{
                  duration: 180,
                  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                {activeRow ? (
                  <div className="w-full">
                    <KanbanCardBody
                      row={activeRow}
                      displayProps={displayProps}
                      profiles={profiles}
                      isOverlay
                    />
                  </div>
                ) : null}
              </DragOverlay>,
              document.body
            )
          : null}
      </DndContext>
    </div>
  );
}
