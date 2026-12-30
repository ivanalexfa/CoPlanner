"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { IMPORTANCE_META, isItemOverdue } from "@/lib/domain";
import { formatShortDate, getTodayISO } from "@/lib/utils";
import type { DailyLog, Deliverable, ImportanceLevel, Project, Task } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";

const IMPORTANCE_RANK: Record<ImportanceLevel, number> = {
  critica: 0,
  alta: 1,
  media: 2,
  baja: 3,
};

interface StripItem {
  id: string;
  kind: "task" | "deliverable";
  projectId: string;
  taskId: string;
  title: string;
  projectTitle: string;
  date: string;
  importance: ImportanceLevel;
  overdue: boolean;
}

export default function TodayTasksStrip() {
  const { profile, projects } = useWorkspace();
  const today = useMemo(() => getTodayISO(), []);

  const [deliverables, setDeliverables] = useState<Deliverable[]>([]);
  const [assignedTasks, setAssignedTasks] = useState<Task[]>([]);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [loading, setLoading] = useState(true);

  const loadToday = useCallback(async () => {
    if (!profile) return;
    try {
      const data = await apiFetch<{
        deliverables: Deliverable[];
        assignedTasks: Task[];
        logs: DailyLog[];
      }>(`/api/daily-logs?date=${encodeURIComponent(today)}`);
      setDeliverables(data.deliverables || []);
      setAssignedTasks(data.assignedTasks || []);
      setLogs(data.logs || []);
    } catch {
      // Fallo silencioso en franja resumen; la vista completa mostrará errores si aplica
    } finally {
      setLoading(false);
    }
  }, [profile, today]);

  useEffect(() => {
    loadToday();
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "project" || event.channel === "projects") {
        loadToday();
      }
    });
    return () => unsub();
  }, [loadToday]);

  const projectMap = useMemo(
    () => new Map<string, Project>(projects.map((p) => [p.id, p])),
    [projects]
  );

  const { pendingItems, overdueCount, reportedTodayCount } = useMemo(() => {
    const loggedDeliverableToday = new Set(
      logs
        .filter((l) => l.log_date === today && l.deliverable_id !== null)
        .map((l) => l.deliverable_id as string)
    );
    const loggedTaskToday = new Set(
      logs
        .filter((l) => l.log_date === today && l.deliverable_id === null)
        .map((l) => l.task_id)
    );
    const loggedDeliverableAny = new Set(
      logs.filter((l) => l.deliverable_id !== null).map((l) => l.deliverable_id as string)
    );
    const loggedTaskAny = new Set(
      logs
        .filter((l) => !l.is_extra && l.task_id !== null)
        .map((l) => l.task_id as string)
    );

    const items: StripItem[] = [];
    let reportedCount = 0;

    for (const t of assignedTasks) {
      if (!t.due_date) continue;
      if (t.due_date === today) {
        if (loggedTaskToday.has(t.id) || t.status === "completada") {
          reportedCount += 1;
        } else {
          items.push({
            id: `task-${t.id}`,
            kind: "task",
            projectId: t.project_id,
            taskId: t.id,
            title: t.title,
            projectTitle: projectMap.get(t.project_id)?.title || "Proyecto",
            date: t.due_date,
            importance: t.importance,
            overdue: false,
          });
        }
      } else if (
        isItemOverdue(t.due_date, today, t.status === "completada", loggedTaskAny.has(t.id))
      ) {
        items.push({
          id: `task-${t.id}`,
          kind: "task",
          projectId: t.project_id,
          taskId: t.id,
          title: t.title,
          projectTitle: projectMap.get(t.project_id)?.title || "Proyecto",
          date: t.due_date,
          importance: t.importance,
          overdue: true,
        });
      }
    }

    for (const d of deliverables) {
      if (d.target_date === today) {
        if (loggedDeliverableToday.has(d.id) || d.status === "cumplido") {
          reportedCount += 1;
        } else {
          items.push({
            id: `deliv-${d.id}`,
            kind: "deliverable",
            projectId: d.project_id,
            taskId: d.task_id,
            title: d.title,
            projectTitle: projectMap.get(d.project_id)?.title || "Proyecto",
            date: d.target_date,
            importance: d.importance,
            overdue: false,
          });
        }
      } else if (
        isItemOverdue(
          d.target_date,
          today,
          d.status === "cumplido",
          loggedDeliverableAny.has(d.id)
        )
      ) {
        items.push({
          id: `deliv-${d.id}`,
          kind: "deliverable",
          projectId: d.project_id,
          taskId: d.task_id,
          title: d.title,
          projectTitle: projectMap.get(d.project_id)?.title || "Proyecto",
          date: d.target_date,
          importance: d.importance,
          overdue: true,
        });
      }
    }

    items.sort((a, b) => {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      const impDiff = IMPORTANCE_RANK[a.importance] - IMPORTANCE_RANK[b.importance];
      if (impDiff !== 0) return impDiff;
      return a.date.localeCompare(b.date);
    });

    return {
      pendingItems: items,
      overdueCount: items.filter((i) => i.overdue).length,
      reportedTodayCount: reportedCount,
    };
  }, [assignedTasks, deliverables, logs, projectMap, today]);

  if (loading) return null;

  const visibleItems = pendingItems.slice(0, 4);
  const remaining = pendingItems.length - visibleItems.length;

  return (
    <section className="card-flat overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 border-b border-neutral-200 dark:border-[#263D37] flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-neutral-50/70 dark:bg-[#0E1715]/40">
        <div className="space-y-0.5">
          <div className="kicker-line text-[10px]">
            <span className="w-1.5 h-[2px] bg-[#0F5C4D]" />
            Hoy · {formatShortDate(today)}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-sm font-bold text-neutral-950 dark:text-white">
              Tus tareas y entregables del día
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tech">
              <span className="text-neutral-600 dark:text-neutral-300">
                {pendingItems.length} {pendingItems.length === 1 ? "pendiente" : "pendientes"}
              </span>
              {overdueCount > 0 && (
                <span className="text-[#B91C1C] dark:text-red-400 font-semibold">
                  · {overdueCount} {overdueCount === 1 ? "atrasada" : "atrasadas"}
                </span>
              )}
              <span
                className={
                  reportedTodayCount > 0
                    ? "text-[#0F5C4D] dark:text-emerald-400"
                    : "text-neutral-400 dark:text-neutral-500"
                }
              >
                · {reportedTodayCount} {reportedTodayCount === 1 ? "reportada" : "reportadas"}
              </span>
            </div>
          </div>
        </div>

        <Link href="/mi-dia" className="btn-secondary py-1.5 px-3 text-[11px] shrink-0 self-start sm:self-center">
          <AppIcon name="today" size={16} />
          Abrir Mi Día
        </Link>
      </div>

      {pendingItems.length === 0 ? (
        <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          {reportedTodayCount > 0 ? (
            <>
              <span className="inline-flex items-center gap-2 text-[#0F5C4D] dark:text-emerald-400 font-medium">
                <AppIcon name="check_circle" size={16} />
                Al día: ya reportaste tus {reportedTodayCount} pendientes de hoy.
              </span>
              <Link
                href="/mi-dia?tab=bitacoras"
                className="inline-flex items-center gap-1 text-[11px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
              >
                Ver bitácoras
                <AppIcon name="arrow_forward" size={14} />
              </Link>
            </>
          ) : (
            <span className="text-neutral-500 dark:text-neutral-400">
              No tienes tareas ni entregables programados para hoy.
            </span>
          )}
        </div>
      ) : (
        <div className="divide-y divide-neutral-100 dark:divide-[#263D37]">
          {visibleItems.map((item) => {
            const imp = IMPORTANCE_META[item.importance];
            return (
              <div
                key={item.id}
                className="px-4 sm:px-5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 hover:bg-neutral-50/70 dark:hover:bg-[#1C2E29]/30 transition"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold shrink-0 ${imp.badgeClass}`}
                  >
                    {imp.label}
                  </span>
                  <span className="hidden sm:inline-flex px-1.5 py-0.5 border border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase text-neutral-500 dark:text-neutral-400 shrink-0">
                    {item.kind === "task" ? "Tarea" : "Entregable"}
                  </span>
                  <Link
                    href={`/proyectos/${item.projectId}/tareas/${item.taskId}`}
                    className="text-xs font-semibold text-neutral-900 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400 truncate"
                  >
                    {item.title}
                  </Link>
                  <span className="hidden md:inline text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400 truncate shrink-0 max-w-[160px]">
                    · {item.projectTitle}
                  </span>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-[11px] font-mono-tech ${
                      item.overdue
                        ? "text-[#B91C1C] dark:text-red-400 font-semibold"
                        : "text-neutral-500 dark:text-neutral-400"
                    }`}
                  >
                    {item.overdue ? `Atrasada · ${formatShortDate(item.date)}` : formatShortDate(item.date)}
                  </span>
                  <Link
                    href="/mi-dia"
                    className="text-[11px] font-semibold uppercase tracking-wider text-[#0F5C4D] dark:text-emerald-400 hover:underline font-mono-tech"
                  >
                    Reportar
                  </Link>
                </div>
              </div>
            );
          })}

          {remaining > 0 && (
            <div className="px-4 sm:px-5 py-2 bg-neutral-50/50 dark:bg-[#0E1715]/30 text-right">
              <Link
                href="/mi-dia"
                className="inline-flex items-center gap-1 text-[11px] font-mono-tech font-medium text-[#0F5C4D] dark:text-emerald-400 hover:underline"
              >
                +{remaining} {remaining === 1 ? "pendiente más" : "pendientes más"} en Mi Día
                <AppIcon name="arrow_forward" size={14} />
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
