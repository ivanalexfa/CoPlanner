"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { addDays, format, subDays } from "date-fns";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import DailyLogCard, { type DailyWorkItem } from "@/components/daily-log/DailyLogCard";
import ExtraDailyLogModal from "@/components/daily-log/ExtraDailyLogModal";
import { isItemOverdue } from "@/lib/domain";
import { formatShortDate, getTodayISO } from "@/lib/utils";
import type {
  DailyLog,
  DailyLogComment,
  DailyLogOutcome,
  Deliverable,
  Profile,
  Project,
  Task,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import {
  ActiveIndicator,
  CollapseSection,
  RollingNumber,
  TabPanelSlide,
} from "@/lib/motion/primitives";

type MiDiaTab = "tareas" | "bitacoras";
type LogScope = "day" | "recent";

function MiDiaContent() {
  const searchParams = useSearchParams();
  const { profile, projects, profiles, replaceCurrentRoute } = useWorkspace();

  const todayISO = useMemo(() => getTodayISO(), []);
  const initialTab: MiDiaTab =
    searchParams.get("tab") === "bitacoras" ? "bitacoras" : "tareas";
  const initialScope: LogScope =
    searchParams.get("scope") === "recent" ? "recent" : "day";
  const paramDate = searchParams.get("date");
  const initialDate =
    paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate) ? paramDate : todayISO;

  const [activeTab, setActiveTab] = useState<MiDiaTab>(initialTab);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const isFutureDate = selectedDate > todayISO;
  const isToday = selectedDate === todayISO;
  const [showReportedCompact, setShowReportedCompact] = useState(true);
  const [logScope, setLogScope] = useState<LogScope>(initialScope);
  const [outcomeFilter, setOutcomeFilter] = useState<"" | DailyLogOutcome>("");
  const [extraModalOpen, setExtraModalOpen] = useState(false);

  const syncUrl = useCallback(
    (nextTab: MiDiaTab, nextScope: LogScope, nextDate: string) => {
      const params = new URLSearchParams();
      if (nextTab === "bitacoras") params.set("tab", "bitacoras");
      if (nextTab === "bitacoras" && nextScope === "recent") {
        params.set("scope", "recent");
      }
      if (nextDate !== todayISO) params.set("date", nextDate);
      const qs = params.toString();
      replaceCurrentRoute(qs ? `/mi-dia?${qs}` : "/mi-dia");
    },
    [todayISO, replaceCurrentRoute]
  );

  const changeTab = useCallback(
    (nextTab: MiDiaTab) => {
      setActiveTab(nextTab);
      syncUrl(nextTab, logScope, selectedDate);
    },
    [logScope, selectedDate, syncUrl]
  );

  const changeLogScope = useCallback(
    (nextScope: LogScope) => {
      setLogScope(nextScope);
      syncUrl(activeTab, nextScope, selectedDate);
    },
    [activeTab, selectedDate, syncUrl]
  );

  const changeSelectedDate = useCallback(
    (nextDate: string) => {
      setSelectedDate(nextDate);
      syncUrl(activeTab, logScope, nextDate);
    },
    [activeTab, logScope, syncUrl]
  );

  const shiftDate = (delta: number) => {
    const base = new Date(`${selectedDate}T12:00:00`);
    const next = delta > 0 ? addDays(base, delta) : subDays(base, Math.abs(delta));
    changeSelectedDate(format(next, "yyyy-MM-dd"));
  };

  const [deliverables, setDeliverables] = useState<Deliverable[]>([]);
  const [assignedTasks, setAssignedTasks] = useState<Task[]>([]);
  const [allTasks, setAllTasks] = useState<Pick<Task, "id" | "project_id" | "title">[]>([]);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "bitacoras" || t === "tareas") {
      setActiveTab(t);
    }
    const sc = searchParams.get("scope");
    if (sc === "recent" || sc === "day") {
      setLogScope(sc);
    }
    const d = searchParams.get("date");
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      setSelectedDate(d);
    }
  }, [searchParams]);

  const loadData = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const data = await apiFetch<{
        deliverables: Deliverable[];
        assignedTasks: Task[];
        allTasks: Pick<Task, "id" | "project_id" | "title">[];
        logs: DailyLog[];
        comments: DailyLogComment[];
      }>(`/api/daily-logs?date=${encodeURIComponent(selectedDate)}`);

      const profMap = new Map(profiles.map((p) => [p.id, p as Profile]));
      const commByLog = new Map<string, DailyLogComment[]>();
      (data.comments || []).forEach((c) => {
        const list = commByLog.get(c.daily_log_id) || [];
        list.push({ ...c, author: profMap.get(c.author_id) });
        commByLog.set(c.daily_log_id, list);
      });

      setDeliverables(data.deliverables || []);
      setAssignedTasks(data.assignedTasks || []);
      setAllTasks(data.allTasks || []);
      setLogs(
        (data.logs || []).map((l) => ({
          ...l,
          comments: commByLog.get(l.id) || [],
        }))
      );
    } finally {
      setLoading(false);
    }
  }, [profile, profiles, selectedDate]);

  useEffect(() => {
    loadData();
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "project" || event.channel === "projects") {
        loadData();
      }
    });
    return () => unsub();
  }, [loadData]);

  const projectMap = useMemo(
    () => new Map<string, Project>(projects.map((p) => [p.id, p])),
    [projects]
  );
  const taskMap = useMemo(
    () => new Map(allTasks.map((t) => [t.id, t])),
    [allTasks]
  );
  const assignedTaskMap = useMemo(
    () => new Map(assignedTasks.map((t) => [t.id, t])),
    [assignedTasks]
  );
  const deliverableMap = useMemo(
    () => new Map(deliverables.map((d) => [d.id, d])),
    [deliverables]
  );

  const getLogForItem = useCallback(
    (item: DailyWorkItem) =>
      logs.find((l) =>
        item.kind === "deliverable"
          ? l.deliverable_id === item.deliverableId && l.log_date === selectedDate
          : l.deliverable_id === null &&
            l.task_id === item.taskId &&
            l.log_date === selectedDate
      ) || null,
    [logs, selectedDate]
  );

  const deliverableToItem = useCallback(
    (d: Deliverable): DailyWorkItem => ({
      kind: "deliverable",
      id: `deliv-${d.id}`,
      projectId: d.project_id,
      taskId: d.task_id,
      deliverableId: d.id,
      title: d.title,
      description: d.description,
      date: d.target_date,
      importance: d.importance,
      isLocked: d.is_deadline_locked,
      taskTitle: taskMap.get(d.task_id)?.title || "Tarea",
      projectTitle: projectMap.get(d.project_id)?.title || "Proyecto",
    }),
    [taskMap, projectMap]
  );

  const taskToItem = useCallback(
    (t: Task): DailyWorkItem => ({
      kind: "task",
      id: `task-${t.id}`,
      projectId: t.project_id,
      taskId: t.id,
      deliverableId: null,
      title: t.title,
      description: t.description,
      date: t.due_date,
      importance: t.importance,
      isLocked: true,
      taskTitle: t.title,
      projectTitle: projectMap.get(t.project_id)?.title || "Proyecto",
    }),
    [projectMap]
  );

  const logToItem = useCallback(
    (log: DailyLog): DailyWorkItem => {
      if (log.is_extra || !log.task_id) {
        return {
          kind: "extra",
          id: `log-extra-${log.id}`,
          projectId: log.project_id,
          taskId: null,
          deliverableId: null,
          title: log.extra_task_title || "Bitácora extra",
          description: "",
          date: log.log_date,
          importance: "media",
          isLocked: true,
          taskTitle: log.extra_task_title || "Bitácora extra",
          projectTitle: log.project_id
            ? projectMap.get(log.project_id)?.title || "Proyecto"
            : "Trabajo general",
          affectedFile: log.affected_file || "",
        };
      }

      if (log.deliverable_id) {
        const deliv = deliverableMap.get(log.deliverable_id);
        if (deliv) return deliverableToItem(deliv);
        return {
          kind: "deliverable",
          id: `log-deliv-${log.id}`,
          projectId: log.project_id,
          taskId: log.task_id,
          deliverableId: log.deliverable_id,
          title: taskMap.get(log.task_id)?.title || "Entregable",
          description: "",
          date: log.log_date,
          importance: "media",
          isLocked: true,
          taskTitle: taskMap.get(log.task_id)?.title || "Tarea",
          projectTitle: log.project_id
            ? projectMap.get(log.project_id)?.title || "Proyecto"
            : "Proyecto",
        };
      }

      const task = assignedTaskMap.get(log.task_id);
      if (task) return taskToItem(task);
      const basicTask = taskMap.get(log.task_id);
      return {
        kind: "task",
        id: `log-task-${log.id}`,
        projectId: log.project_id,
        taskId: log.task_id,
        deliverableId: null,
        title: basicTask?.title || "Tarea",
        description: "",
        date: log.log_date,
        importance: "media",
        isLocked: true,
        taskTitle: basicTask?.title || "Tarea",
        projectTitle: log.project_id
          ? projectMap.get(log.project_id)?.title || "Proyecto"
          : "Proyecto",
      };
    },
    [deliverableMap, deliverableToItem, assignedTaskMap, taskToItem, taskMap, projectMap]
  );

  const dayItems = useMemo<DailyWorkItem[]>(() => {
    const taskItems = assignedTasks
      .filter((t) => t.due_date === selectedDate)
      .map(taskToItem);
    const delivItems = deliverables
      .filter((d) => d.target_date === selectedDate)
      .map(deliverableToItem);
    return [...taskItems, ...delivItems];
  }, [assignedTasks, deliverables, selectedDate, taskToItem, deliverableToItem]);

  const overdueItems = useMemo<DailyWorkItem[]>(() => {
    const loggedDeliverableIds = new Set(
      logs.filter((l) => l.deliverable_id !== null).map((l) => l.deliverable_id as string)
    );
    const loggedTaskIds = new Set(
      logs
        .filter((l) => !l.is_extra && l.deliverable_id === null && l.task_id !== null)
        .map((l) => l.task_id as string)
    );

    const overdueTasks = assignedTasks
      .filter((t) =>
        isItemOverdue(
          t.due_date,
          todayISO,
          t.status === "completada",
          loggedTaskIds.has(t.id)
        )
      )
      .map(taskToItem);

    const overdueDelivs = deliverables
      .filter((d) =>
        isItemOverdue(
          d.target_date,
          todayISO,
          d.status === "cumplido",
          loggedDeliverableIds.has(d.id)
        )
      )
      .map(deliverableToItem);

    return [...overdueTasks, ...overdueDelivs];
  }, [assignedTasks, deliverables, logs, todayISO, taskToItem, deliverableToItem]);

  const undatedTasks = useMemo<DailyWorkItem[]>(() => {
    return assignedTasks
      .filter((t) => !t.due_date && t.status !== "completada")
      .map(taskToItem);
  }, [assignedTasks, taskToItem]);

  const dayLogs = useMemo(
    () => logs.filter((l) => l.log_date === selectedDate),
    [logs, selectedDate]
  );

  const pendingDayItems = useMemo(
    () => dayItems.filter((item) => !getLogForItem(item)),
    [dayItems, getLogForItem]
  );

  const pendingUndatedTasks = useMemo(
    () => undatedTasks.filter((item) => !getLogForItem(item)),
    [undatedTasks, getLogForItem]
  );

  const reportedTodayEntries = useMemo(() => {
    const seen = new Set<string>();
    const entries: { item: DailyWorkItem; log: DailyLog }[] = [];

    for (const item of [...dayItems, ...undatedTasks]) {
      const log = getLogForItem(item);
      if (log) {
        seen.add(log.id);
        entries.push({ item, log });
      }
    }

    for (const log of dayLogs) {
      if (!seen.has(log.id)) {
        seen.add(log.id);
        entries.push({ item: logToItem(log), log });
      }
    }

    return entries;
  }, [dayItems, undatedTasks, dayLogs, getLogForItem, logToItem]);

  const reportedToday = dayItems.filter((item) => Boolean(getLogForItem(item))).length;
  const totalPendingBadge = pendingDayItems.length + overdueItems.length;

  const visibleLogs = useMemo(() => {
    const base = logScope === "day" ? dayLogs : logs;
    if (!outcomeFilter) return base;
    return base.filter((l) => l.outcome === outcomeFilter);
  }, [logScope, dayLogs, logs, outcomeFilter]);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-neutral-200 dark:border-[#263D37] pb-6">
        <div className="space-y-2">
          <div className="kicker-line">
            <span className="w-2 h-[2px] bg-[#0F5C4D]" />
            Seguimiento diario
          </div>
          <h1 className="text-3xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white">
            Mi Día · Bitácora
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Revisa tus tareas pendientes del día y consulta o edita tus bitácoras en pestañas separadas.
          </p>
        </div>

        <div className="shrink-0 space-y-1">
          <label htmlFor="log-date" className="label-tech mb-1">
            {isFutureDate ? "Fecha a planear" : "Fecha de reporte"}
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftDate(-1)}
              className="btn-secondary w-[38px] h-[38px] p-0"
              aria-label="Día anterior"
              title="Día anterior"
            >
              <AppIcon name="chevron_left" size={16} />
            </button>
            <input
              id="log-date"
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) changeSelectedDate(e.target.value);
              }}
              className="input-field h-[38px] py-0 font-mono-tech text-xs w-auto"
            />
            <button
              type="button"
              onClick={() => shiftDate(1)}
              className="btn-secondary w-[38px] h-[38px] p-0"
              aria-label="Día siguiente"
              title="Día siguiente"
            >
              <AppIcon name="chevron_right" size={16} />
            </button>
            <button
              type="button"
              onClick={() => changeSelectedDate(todayISO)}
              disabled={isToday}
              className="btn-secondary h-[38px] py-0 px-3 text-[11px] font-mono-tech uppercase"
            >
              Hoy
            </button>
          </div>
        </div>
      </header>

      {isFutureDate && (
        <div className="border border-[#0F5C4D]/30 dark:border-emerald-700/60 bg-[#0F5C4D]/[0.04] dark:bg-emerald-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-200">
          <AppIcon name="event_upcoming" size={18} className="text-[#0F5C4D] dark:text-emerald-400 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-neutral-950 dark:text-white">Planeación futura</strong>
            {" · "}
            Si ya completaste una entrega programada para esta fecha, puedes reportarla anticipadamente como cumplida.
          </p>
        </div>
      )}

      {/* Resumen — tira continua compacta */}
      <section className="border-y border-neutral-200/80 dark:border-[#263D37] bg-white dark:bg-[#14211E] py-3.5">
        <div className="grid grid-cols-3 divide-x divide-neutral-200/80 dark:divide-[#263D37]">
          <div className="px-4 sm:px-6">
            <span
              className={`block text-2xl font-light font-mono-tech tabular-nums ${
                pendingDayItems.length > 0
                  ? "text-neutral-950 dark:text-white"
                  : "text-neutral-400 dark:text-neutral-500"
              }`}
            >
              <RollingNumber value={pendingDayItems.length} from={0} />
            </span>
            <p className="text-[11px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400 font-medium mt-0.5 font-mono-tech">
              {isFutureDate ? "Programadas" : isToday ? "Pendientes hoy" : "Pendientes del día"}
            </p>
          </div>
          <div className="px-4 sm:px-6">
            <span
              className={`block text-2xl font-light font-mono-tech tabular-nums ${
                reportedToday > 0
                  ? "text-[#0F5C4D] dark:text-emerald-400"
                  : "text-neutral-400 dark:text-neutral-500"
              }`}
            >
              <RollingNumber value={reportedToday} from={0} />/{dayItems.length}
            </span>
            <p className="text-[11px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400 font-medium mt-0.5 font-mono-tech">
              {isFutureDate ? "Adelantadas" : "Reportadas"}
            </p>
          </div>
          <div className="px-4 sm:px-6">
            <span
              className={`block text-2xl font-light font-mono-tech tabular-nums ${
                overdueItems.length > 0
                  ? "text-[#B91C1C] dark:text-red-400"
                  : "text-neutral-400 dark:text-neutral-500"
              }`}
            >
              <RollingNumber value={overdueItems.length} from={0} />
            </span>
            <p className="text-[11px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400 font-medium mt-0.5 font-mono-tech">
              Atrasadas
            </p>
          </div>
        </div>
      </section>

      {/* Selector de pestañas: Tareas vs Bitácoras */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-grid grid-cols-2 border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#14211E] p-0.5 h-[38px]">
          <button
            type="button"
            onClick={() => changeTab("tareas")}
            className={`relative isolate h-full px-4 text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-[color] duration-150 ${
              activeTab === "tareas"
                ? "text-neutral-950 dark:text-white font-semibold"
                : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            }`}
          >
            {activeTab === "tareas" && (
              <ActiveIndicator id="mi-dia-tab" variant="fill" />
            )}
            <AppIcon name="task_alt" size={16} />
            <span>Tareas</span>
            <span className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-neutral-200/70 dark:bg-[#263D37] text-neutral-700 dark:text-neutral-200 tabular-nums">
              {totalPendingBadge}
            </span>
          </button>
          <button
            type="button"
            onClick={() => changeTab("bitacoras")}
            className={`relative isolate h-full px-4 text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap transition-[color] duration-150 ${
              activeTab === "bitacoras"
                ? "text-neutral-950 dark:text-white font-semibold"
                : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            }`}
          >
            {activeTab === "bitacoras" && (
              <ActiveIndicator id="mi-dia-tab" variant="fill" />
            )}
            <AppIcon name="history_edu" size={16} />
            <span>Bitácoras</span>
            <span className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-neutral-200/70 dark:bg-[#263D37] text-neutral-700 dark:text-neutral-200 tabular-nums">
              {dayLogs.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeTab === "bitacoras" && (
            <>
              <div className="inline-grid grid-cols-2 border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#14211E] p-0.5 h-[38px]">
                <button
                  type="button"
                  onClick={() => changeLogScope("day")}
                  className={`relative isolate h-full px-3 text-[11px] font-medium inline-flex items-center justify-center whitespace-nowrap transition-[color] duration-150 ${
                    logScope === "day"
                      ? "text-neutral-950 dark:text-white font-semibold"
                      : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                  }`}
                >
                  {logScope === "day" && (
                    <ActiveIndicator id="mi-dia-log-scope" variant="fill" />
                  )}
                  Del día ({dayLogs.length})
                </button>
                <button
                  type="button"
                  onClick={() => changeLogScope("recent")}
                  className={`relative isolate h-full px-3 text-[11px] font-medium inline-flex items-center justify-center whitespace-nowrap transition-[color] duration-150 ${
                    logScope === "recent"
                      ? "text-neutral-950 dark:text-white font-semibold"
                      : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                  }`}
                >
                  {logScope === "recent" && (
                    <ActiveIndicator id="mi-dia-log-scope" variant="fill" />
                  )}
                  Historial ({logs.length})
                </button>
              </div>

              <select
                value={outcomeFilter}
                onChange={(e) => setOutcomeFilter(e.target.value as "" | DailyLogOutcome)}
                className="input-field h-[38px] py-0 pl-2.5 pr-8 text-xs w-auto min-w-[165px]"
                aria-label="Filtrar por resultado"
              >
                <option value="">Todos los resultados</option>
                <option value="cumplido">Cumplido</option>
                <option value="parcial">Parcial</option>
                <option value="no_cumplido">No cumplido</option>
              </select>
            </>
          )}

          <button
            type="button"
            onClick={() => setExtraModalOpen(true)}
            className="btn-primary h-[38px] py-0 px-3 text-xs"
          >
            <AppIcon name="add" size={16} />
            Bitácora extra
          </button>
        </div>
      </div>

      {loading ? (
        <div className="card-flat p-10 text-center text-xs font-mono-tech uppercase text-neutral-500 dark:text-neutral-400">
          Cargando bitácora…
        </div>
      ) : (
        <TabPanelSlide
          panelKey={activeTab}
          direction={activeTab === "tareas" ? -1 : 1}
        >
          {activeTab === "tareas" ? (
        <div className="space-y-8">
          {/* Atrasadas sin reportar */}
          {overdueItems.length > 0 &&
            (isFutureDate ? (
              <div className="border border-red-200 dark:border-red-900/70 bg-red-50/60 dark:bg-red-950/25 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 text-[#B91C1C] dark:text-red-300 font-medium">
                  <AppIcon name="warning" size={18} />
                  Tienes {overdueItems.length}{" "}
                  {overdueItems.length === 1 ? "entrega atrasada" : "entregas atrasadas"} sin reportar.
                </span>
                <button
                  type="button"
                  onClick={() => changeSelectedDate(todayISO)}
                  className="btn-secondary py-1 px-2.5 text-[11px]"
                >
                  Ir a hoy
                </button>
              </div>
            ) : (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <AppIcon name="warning" size={18} className="text-[#B91C1C] dark:text-red-400" />
                  <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-[#B91C1C] dark:text-red-400">
                    Atrasadas sin reportar ({overdueItems.length})
                  </h2>
                </div>
                <div className="space-y-3">
                  {overdueItems.map((item) => (
                    <DailyLogCard
                      key={item.id}
                      item={item}
                      logDate={selectedDate}
                      userId={profile!.id}
                      existingLog={getLogForItem(item)}
                      projects={projects}
                      defaultExpanded={false}
                      isFutureDate={false}
                      onSaved={loadData}
                    />
                  ))}
                </div>
              </section>
            ))}

          {/* Pendientes del día */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-700 dark:text-neutral-200">
              {isFutureDate ? "Programadas para" : "Pendientes para"}{" "}
              {formatShortDate(selectedDate)} ({pendingDayItems.length})
            </h2>
            {dayItems.length === 0 ? (
              <div className="card-flat p-10 text-center space-y-2">
                <AppIcon name="event_available" size={36} className="text-neutral-300 dark:text-neutral-600" />
                <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                  No tienes tareas ni entregables programados para esta fecha.
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Cuando te asignen tareas o desgloses entregables diarios para esta fecha, aparecerán aquí.
                </p>
              </div>
            ) : pendingDayItems.length === 0 ? (
              <div className="card-flat px-5 py-4 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0F5C4D] dark:text-emerald-400">
                  <AppIcon name="check_circle" size={18} />
                  Todas tus tareas de {isToday ? "hoy" : formatShortDate(selectedDate)} ya tienen bitácora registrada.
                </span>
                <button
                  type="button"
                  onClick={() => changeTab("bitacoras")}
                  className="inline-flex items-center gap-1 text-[11px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
                >
                  Ver en Bitácoras
                  <AppIcon name="arrow_forward" size={14} />
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {pendingDayItems.map((item) => (
                  <DailyLogCard
                    key={item.id}
                    item={item}
                    logDate={selectedDate}
                    userId={profile!.id}
                    existingLog={null}
                    projects={projects}
                    defaultExpanded={false}
                    isFutureDate={isFutureDate}
                    onSaved={loadData}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Sin fecha límite */}
          {pendingUndatedTasks.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400">
                Sin fecha límite (pendientes) ({pendingUndatedTasks.length})
              </h2>
              <div className="space-y-3">
                {pendingUndatedTasks.map((item) => (
                  <DailyLogCard
                    key={item.id}
                    item={item}
                    logDate={selectedDate}
                    userId={profile!.id}
                    existingLog={null}
                    projects={projects}
                    defaultExpanded={false}
                    isFutureDate={isFutureDate}
                    onSaved={loadData}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Ya reportadas en la fecha (vista compacta colapsable) */}
          {reportedTodayEntries.length > 0 && (
            <section className="space-y-2.5 pt-2 border-t border-neutral-200 dark:border-[#263D37]">
              <button
                type="button"
                onClick={() => setShowReportedCompact((v) => !v)}
                className="w-full flex items-center justify-between text-left py-1 group"
              >
                <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-white transition">
                  <AppIcon
                    name="chevron_right"
                    size={16}
                    className={`text-[#0F5C4D] dark:text-emerald-400 transition-transform duration-150 ${showReportedCompact ? "rotate-90" : ""}`}
                  />
                  {isFutureDate
                    ? `Adelantadas para ${formatShortDate(selectedDate)}`
                    : isToday
                      ? "Ya reportadas hoy"
                      : `Ya reportadas (${formatShortDate(selectedDate)})`}{" "}
                  ({reportedTodayEntries.length})
                </span>
                <span className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                  {showReportedCompact ? "Contraer" : "Mostrar"}
                </span>
              </button>

              <CollapseSection open={showReportedCompact}>
                <div className="space-y-1.5">
                  {reportedTodayEntries.map(({ item, log }) => (
                    <DailyLogCard
                      key={`reported-${log.id}`}
                      item={item}
                      logDate={log.log_date}
                      userId={profile!.id}
                      existingLog={log}
                      projects={projects}
                      compact
                      defaultExpanded={false}
                      isFutureDate={log.log_date > todayISO}
                      onSaved={loadData}
                    />
                  ))}
                </div>
              </CollapseSection>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleLogs.length === 0 ? (
            <div className="card-flat p-10 text-center space-y-2">
              <AppIcon name="history_edu" size={36} className="text-neutral-300" />
              <p className="text-sm font-semibold text-neutral-900 dark:text-white">
                {logScope === "day"
                  ? "No hay bitácoras registradas para esta fecha."
                  : "No se encontraron bitácoras con este filtro."}
              </p>
              <p className="text-xs text-neutral-500">
                Reporta tus tareas pendientes desde la pestaña Tareas para verlas aquí.
              </p>
            </div>
          ) : (
            visibleLogs.map((log) => (
              <DailyLogCard
                key={log.id}
                item={logToItem(log)}
                logDate={log.log_date}
                userId={profile!.id}
                existingLog={log}
                projects={projects}
                mode="log"
                defaultExpanded={false}
                isFutureDate={log.log_date > todayISO}
                onSaved={loadData}
              />
            ))
          )}
        </div>
          )}
        </TabPanelSlide>
      )}
      {profile && (
        <ExtraDailyLogModal
          open={extraModalOpen}
          onClose={() => setExtraModalOpen(false)}
          onSaved={loadData}
          defaultDate={selectedDate}
          userId={profile.id}
          projects={projects}
        />
      )}
    </div>
  );
}

export default function MiDiaPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="card-flat p-10 text-center text-xs font-mono-tech uppercase text-neutral-500 dark:text-neutral-400">
            Cargando bitácora…
          </div>
        </div>
      }
    >
      <MiDiaContent />
    </Suspense>
  );
}
