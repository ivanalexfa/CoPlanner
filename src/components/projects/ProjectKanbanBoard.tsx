"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  computeTaskMovePosition,
  getVisibleKanbanColumns,
  IMPORTANCE_META,
  isItemOverdue,
  mapTaskStatusToKanbanColumn,
  TASK_STATUS_META,
} from "@/lib/domain";
import { formatShortDate, getInitials, getTodayISO } from "@/lib/utils";
import type {
  DailyLog,
  Deliverable,
  Profile,
  Task,
  TaskAssignee,
  TaskStatus,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";

interface ProjectKanbanBoardProps {
  projectId: string;
  tasks: Task[];
  deliverables: Deliverable[];
  taskAssignees: TaskAssignee[];
  profiles: Profile[];
  logs?: DailyLog[];
  reportedTaskIds?: string[];
  isAdmin: boolean;
  onMoveTask: (taskId: string, nextStatus: TaskStatus, nextPosition: number) => void;
  onCompleteTask?: (taskId: string) => void;
  onAddTaskInColumn?: (status: TaskStatus) => void;
}

const COLUMN_PREFIX = "col:";

function isColumnId(id: string): boolean {
  return id.startsWith(COLUMN_PREFIX);
}

function toColumnId(status: TaskStatus): string {
  return `${COLUMN_PREFIX}${status}`;
}

function fromColumnId(id: string, allowed: TaskStatus[]): TaskStatus | null {
  if (!isColumnId(id)) return null;
  const raw = id.slice(COLUMN_PREFIX.length);
  return (allowed as string[]).includes(raw)
    ? (raw as TaskStatus)
    : null;
}

function TaskCardBody({
  projectId,
  task,
  delivDone,
  delivTotal,
  reportCount,
  assignees,
  isOverdue,
  isAdmin,
  onCompleteTask,
  isOverlay = false,
  onLinkClick,
}: {
  projectId: string;
  task: Task;
  delivDone: number;
  delivTotal: number;
  reportCount: number;
  assignees: Profile[];
  isOverdue: boolean;
  isAdmin: boolean;
  onCompleteTask?: (taskId: string) => void;
  isOverlay?: boolean;
  onLinkClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}) {
  const imp = IMPORTANCE_META[task.importance];
  const visibleAssignees = assignees.slice(0, 3);
  const extraCount = assignees.length - visibleAssignees.length;

  return (
    <div
      className={`card-flat p-3 space-y-2.5 transition ${
        isOverlay
          ? "shadow-xl border-[#0F5C4D] dark:border-emerald-400 cursor-grabbing"
          : "cursor-grab active:cursor-grabbing hover:border-neutral-400 dark:hover:border-emerald-400/70"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span
            className={`px-1.5 py-0.5 rounded-none border text-[10px] font-mono-tech uppercase font-semibold ${imp.badgeClass}`}
          >
            {imp.label}
          </span>
          {isOverdue && (
            <span className="px-1.5 py-0.5 rounded-none border border-red-200/75 border-l-2 border-l-[#B91C1C] dark:border-red-900/60 dark:border-l-red-500 bg-red-50/45 dark:bg-red-950/25 text-[#991B1B] dark:text-red-300 text-[10px] font-mono-tech uppercase font-medium">
              Vencida
            </span>
          )}
        </div>
        <div className="flex items-center gap-0.5 -mr-1 -mt-0.5 shrink-0">
          {!isOverlay && isAdmin && task.status !== "completada" && onCompleteTask && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onCompleteTask(task.id);
              }}
              title="Marcar como realizada"
              aria-label="Marcar como realizada"
              className="p-0.5 text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 transition-colors cursor-pointer"
            >
              <AppIcon name="check_circle" size={15} />
            </button>
          )}
          <span aria-hidden="true" className="text-neutral-400 p-0.5">
            <AppIcon name="drag_indicator" size={14} />
          </span>
        </div>
      </div>

      {isOverlay ? (
        <p className="text-xs font-semibold text-neutral-950 dark:text-white leading-snug line-clamp-2">
          {task.title}
        </p>
      ) : (
        <Link
          href={`/proyectos/${projectId}/tareas/${task.id}`}
          draggable={false}
          onClick={onLinkClick}
          className="block text-xs font-semibold text-neutral-950 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400 leading-snug line-clamp-2"
        >
          {task.title}
        </Link>
      )}

      {delivTotal > 0 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
            <span>Entregables</span>
            <span>
              {delivDone}/{delivTotal}
            </span>
          </div>
          <div className="h-1 w-full bg-neutral-100 dark:bg-[#1C2E29] overflow-hidden">
            <div
              className="h-full bg-[#0F5C4D] dark:bg-emerald-500 transition-[width] duration-200"
              style={{ width: `${Math.round((delivDone / delivTotal) * 100)}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-neutral-100 dark:border-[#263D37]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-mono-tech ${
              isOverdue
                ? "text-[#B91C1C] dark:text-red-400 font-semibold"
                : "text-neutral-500 dark:text-neutral-400"
            }`}
          >
            <AppIcon name="event" size={12} />
            {task.due_date ? formatShortDate(task.due_date) : "Sin fecha"}
          </span>
          {reportCount > 0 && (
            <span
              title={`${reportCount} ${reportCount === 1 ? "reporte recibido" : "reportes recibidos"}`}
              className="inline-flex items-center gap-0.5 text-[10px] font-mono-tech text-[#0F5C4D] dark:text-emerald-400 shrink-0"
            >
              <AppIcon name="assignment_turned_in" size={12} />
              {reportCount}
            </span>
          )}
        </div>

        {visibleAssignees.length > 0 && (
          <div className="flex items-center -space-x-1">
            {visibleAssignees.map((u) => (
              <span
                key={u.id}
                title={u.full_name || u.email}
                className="w-5 h-5 rounded-none bg-[#0F5C4D] dark:bg-[#12705E] text-white border border-white dark:border-[#14211E] text-[9px] font-mono-tech font-semibold flex items-center justify-center"
              >
                {getInitials(u.full_name, u.email)}
              </span>
            ))}
            {extraCount > 0 && (
              <span className="w-5 h-5 rounded-none bg-neutral-200 dark:bg-[#1C2E29] text-neutral-700 dark:text-neutral-200 border border-white dark:border-[#14211E] text-[9px] font-mono-tech font-semibold flex items-center justify-center">
                +{extraCount}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SortableTaskCard({
  projectId,
  task,
  delivDone,
  delivTotal,
  reportCount,
  assignees,
  isOverdue,
  isAdmin,
  onCompleteTask,
  recentlyDraggedRef,
  onOpenTask,
}: {
  projectId: string;
  task: Task;
  delivDone: number;
  delivTotal: number;
  reportCount: number;
  assignees: Profile[];
  isOverdue: boolean;
  isAdmin: boolean;
  onCompleteTask?: (taskId: string) => void;
  recentlyDraggedRef: React.MutableRefObject<boolean>;
  onOpenTask: (taskId: string) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.35 : 1,
  };

  const handleCardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (recentlyDraggedRef.current) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("a, button")) return;
    onOpenTask(task.id);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      data-no-press
      data-dnd-sortable
      {...attributes}
      {...listeners}
      onClick={handleCardClick}
      className="cursor-grab active:cursor-grabbing select-none touch-none"
    >
      <TaskCardBody
        projectId={projectId}
        task={task}
        delivDone={delivDone}
        delivTotal={delivTotal}
        reportCount={reportCount}
        assignees={assignees}
        isOverdue={isOverdue}
        isAdmin={isAdmin}
        onCompleteTask={onCompleteTask}
        onLinkClick={(e) => {
          if (recentlyDraggedRef.current) e.preventDefault();
        }}
      />
    </div>
  );
}

function KanbanColumn({
  status,
  count,
  isAdmin,
  onAddTaskInColumn,
  children,
}: {
  status: TaskStatus;
  count: number;
  isAdmin: boolean;
  onAddTaskInColumn?: (status: TaskStatus) => void;
  children: React.ReactNode;
}) {
  const meta = TASK_STATUS_META[status];
  const { setNodeRef, isOver } = useDroppable({ id: toColumnId(status) });

  return (
    <div
      ref={setNodeRef}
      className={`w-full min-w-0 flex flex-col p-2.5 space-y-2 border transition ${
        isOver
          ? "bg-[#0F5C4D]/5 dark:bg-emerald-950/30 border-[#0F5C4D] dark:border-emerald-400"
          : "bg-neutral-50/80 dark:bg-[#0E1715]/60 border-neutral-200 dark:border-[#263D37]"
      }`}
    >
      <div className="flex items-center justify-between gap-2 px-1 pb-1">
        <span
          className={`px-2 py-0.5 rounded-none border text-[10px] font-mono-tech uppercase tracking-wider font-semibold ${meta.badgeClass}`}
        >
          {meta.label}
        </span>
        <span className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
          {count}
        </span>
      </div>

      <div className="space-y-2 min-h-[64px]">{children}</div>

      {isAdmin && onAddTaskInColumn && (
        <button
          type="button"
          onClick={() => onAddTaskInColumn(status)}
          className="w-full flex items-center gap-1 px-2 py-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 hover:bg-white dark:hover:bg-[#14211E] border border-transparent hover:border-neutral-200 dark:hover:border-[#263D37] transition"
        >
          <AppIcon name="add" size={14} />
          Añadir
        </button>
      )}
    </div>
  );
}

export default function ProjectKanbanBoard({
  projectId,
  tasks,
  deliverables,
  taskAssignees,
  profiles,
  logs = [],
  reportedTaskIds = [],
  isAdmin,
  onMoveTask,
  onCompleteTask,
  onAddTaskInColumn,
}: ProjectKanbanBoardProps) {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [manualShowBlocked, setManualShowBlocked] = useState(false);
  const recentlyDraggedRef = useRef(false);
  const todayISO = getTodayISO();

  const blockedCount = useMemo(
    () => tasks.filter((t) => t.status === "bloqueada").length,
    [tasks]
  );
  const showBlocked = manualShowBlocked || blockedCount > 0;
  const visibleColumns = useMemo(
    () => getVisibleKanbanColumns(showBlocked),
    [showBlocked]
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const profMap = useMemo(
    () => new Map(profiles.map((u) => [u.id, u])),
    [profiles]
  );

  const delivStatsByTask = useMemo(() => {
    const map = new Map<string, { done: number; total: number }>();
    for (const d of deliverables) {
      const cur = map.get(d.task_id) ?? { done: 0, total: 0 };
      cur.total += 1;
      if (d.status === "cumplido") cur.done += 1;
      map.set(d.task_id, cur);
    }
    return map;
  }, [deliverables]);

  const assigneesByTask = useMemo(() => {
    const map = new Map<string, Profile[]>();
    for (const a of taskAssignees) {
      const prof = a.profile ?? profMap.get(a.user_id);
      if (!prof) continue;
      const list = map.get(a.task_id) ?? [];
      list.push(prof);
      map.set(a.task_id, list);
    }
    return map;
  }, [taskAssignees, profMap]);

  const { reportedTaskSet, reportCountByTask } = useMemo(() => {
    const set = new Set<string>(reportedTaskIds);
    const counts = new Map<string, number>();
    for (const l of logs) {
      if (l.is_extra || !l.task_id) continue;
      set.add(l.task_id);
      counts.set(l.task_id, (counts.get(l.task_id) ?? 0) + 1);
    }
    return { reportedTaskSet: set, reportCountByTask: counts };
  }, [reportedTaskIds, logs]);

  const tasksByColumn = useMemo(() => {
    const map = new Map<TaskStatus, Task[]>();
    for (const status of visibleColumns) {
      map.set(status, []);
    }
    const sorted = [...tasks].sort((a, b) => a.position - b.position);
    for (const t of sorted) {
      const col = mapTaskStatusToKanbanColumn(t.status, showBlocked);
      const list = map.get(col) ?? map.get("por_hacer")!;
      list.push(t);
    }
    return map;
  }, [tasks, visibleColumns, showBlocked]);

  const activeTask = activeTaskId
    ? tasks.find((t) => t.id === activeTaskId) ?? null
    : null;

  const clearRecentlyDragged = () => {
    setTimeout(() => {
      recentlyDraggedRef.current = false;
    }, 120);
  };

  const handleDragStart = (event: DragStartEvent) => {
    recentlyDraggedRef.current = true;
    setActiveTaskId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveTaskId(null);
    clearRecentlyDragged();
    const { active, over } = event;
    if (!over) return;

    const draggedId = String(active.id);
    const overId = String(over.id);
    if (draggedId === overId) return;

    const draggedTask = tasks.find((t) => t.id === draggedId);
    if (!draggedTask) return;

    const sourceCol = mapTaskStatusToKanbanColumn(draggedTask.status, showBlocked);
    const directCol = fromColumnId(overId, visibleColumns);
    let targetCol: TaskStatus;
    let targetIndex: number;

    if (directCol) {
      targetCol = directCol;
      const colWithoutDragged = (tasksByColumn.get(targetCol) ?? []).filter(
        (t) => t.id !== draggedId
      );
      targetIndex = colWithoutDragged.length;
    } else {
      const overTask = tasks.find((t) => t.id === overId);
      if (!overTask) return;
      targetCol = mapTaskStatusToKanbanColumn(overTask.status, showBlocked);
      const colWithoutDragged = (tasksByColumn.get(targetCol) ?? []).filter(
        (t) => t.id !== draggedId
      );
      const foundIdx = colWithoutDragged.findIndex((t) => t.id === overId);
      targetIndex = foundIdx === -1 ? colWithoutDragged.length : foundIdx;
    }

    const colWithoutDragged = (tasksByColumn.get(targetCol) ?? []).filter(
      (t) => t.id !== draggedId
    );
    const currentInCol = (tasksByColumn.get(sourceCol) ?? []).findIndex(
      (t) => t.id === draggedId
    );
    if (sourceCol === targetCol && currentInCol === targetIndex) {
      return;
    }

    const nextStatus = sourceCol === targetCol ? draggedTask.status : targetCol;
    const orderedPositions = colWithoutDragged.map((t) => t.position);
    const nextPosition = computeTaskMovePosition(orderedPositions, targetIndex);
    onMoveTask(draggedId, nextStatus, nextPosition);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end">
        {blockedCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tech text-[#991B1B] dark:text-red-300">
            <AppIcon name="block" size={13} />
            Bloqueada visible ({blockedCount})
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setManualShowBlocked((v) => !v)}
            className="btn-secondary py-1 px-2.5 text-[11px]"
          >
            <AppIcon name="block" size={13} />
            {manualShowBlocked ? "Ocultar Bloqueada" : "Mostrar Bloqueada"}
          </button>
        )}
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setActiveTaskId(null);
          clearRecentlyDragged();
        }}
      >
        <div
          className={`grid gap-3 items-start ${
            showBlocked
              ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
              : "grid-cols-1 md:grid-cols-3"
          }`}
        >
          {visibleColumns.map((status) => {
            const colTasks = tasksByColumn.get(status) ?? [];
            return (
              <KanbanColumn
                key={status}
                status={status}
                count={colTasks.length}
                isAdmin={isAdmin}
                onAddTaskInColumn={onAddTaskInColumn}
              >
                <SortableContext
                  items={colTasks.map((t) => t.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {colTasks.length === 0 ? (
                    <div className="py-5 px-2 text-center text-[11px] text-neutral-400 border border-dashed border-neutral-200 dark:border-[#263D37]">
                      Arrastra tareas aquí
                    </div>
                  ) : (
                    colTasks.map((t) => {
                      const stats = delivStatsByTask.get(t.id) ?? { done: 0, total: 0 };
                      const overdue = isItemOverdue(
                        t.due_date,
                        todayISO,
                        t.status === "completada",
                        reportedTaskSet.has(t.id)
                      );
                      return (
                        <SortableTaskCard
                          key={t.id}
                          projectId={projectId}
                          task={t}
                          delivDone={stats.done}
                          delivTotal={stats.total}
                          reportCount={reportCountByTask.get(t.id) ?? 0}
                          assignees={assigneesByTask.get(t.id) ?? []}
                          isOverdue={overdue}
                          isAdmin={isAdmin}
                          onCompleteTask={onCompleteTask}
                          recentlyDraggedRef={recentlyDraggedRef}
                          onOpenTask={(id) =>
                            router.push(`/proyectos/${projectId}/tareas/${id}`)
                          }
                        />
                      );
                    })
                  )}
                </SortableContext>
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
                {activeTask ? (
                  <div className="w-full">
                    <TaskCardBody
                      projectId={projectId}
                      task={activeTask}
                      delivDone={delivStatsByTask.get(activeTask.id)?.done ?? 0}
                      delivTotal={delivStatsByTask.get(activeTask.id)?.total ?? 0}
                      reportCount={reportCountByTask.get(activeTask.id) ?? 0}
                      assignees={assigneesByTask.get(activeTask.id) ?? []}
                      isOverdue={isItemOverdue(
                        activeTask.due_date,
                        todayISO,
                        activeTask.status === "completada",
                        reportedTaskSet.has(activeTask.id)
                      )}
                      isAdmin={isAdmin}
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
