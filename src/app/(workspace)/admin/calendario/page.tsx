"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from "date-fns";
import { es } from "date-fns/locale";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import CalendarEventModal from "@/components/calendar/CalendarEventModal";
import CreateCalendarTaskModal from "@/components/calendar/CreateCalendarTaskModal";
import CalendarDailyLogModal, {
  type CalendarDailyLog,
} from "@/components/calendar/CalendarDailyLogModal";
import ExportCalendarModal from "@/components/calendar/ExportCalendarModal";
import {
  CALENDAR_EVENT_META,
  DEPARTMENT_PRESETS,
  IMPORTANCE_META,
  isItemOverdue,
  PROJECT_STATUS_META,
  TASK_STATUS_META,
} from "@/lib/domain";
import { formatShortDate, getInitials, getTodayISO } from "@/lib/utils";
import type {
  CalendarEvent,
  DailyLogComment,
  DeliverableStatus,
  ImportanceLevel,
  Profile,
  ProjectPhase,
  ProjectPlatform,
  ProjectStatus,
  TaskStatus,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { ActiveIndicator, TabPanelSlide, TactilePop } from "@/lib/motion/primitives";
import { EASE_OUT, REDUCED_FADE, SPRING_LAYOUT } from "@/lib/motion/transitions";

const WEEKDAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

type CalendarMode = "monthly" | "weekly";

interface CalendarProject {
  id: string;
  title: string;
  description: string;
  client_name: string;
  phase: ProjectPhase;
  platform: ProjectPlatform;
  activity: string;
  status_note: string;
  status: ProjectStatus;
  importance: ImportanceLevel;
  start_date: string | null;
  due_date: string | null;
}

interface CalendarTask {
  id: string;
  project_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  importance: ImportanceLevel;
  start_date: string | null;
  due_date: string | null;
  reviewer_id: string | null;
  observations: string;
  project_title: string;
  project_client: string;
}

interface CalendarDeliverable {
  id: string;
  task_id: string;
  project_id: string;
  title: string;
  target_date: string;
  importance: ImportanceLevel;
  assignee_id: string | null;
  status: DeliverableStatus;
}

interface MonthlyEntry {
  id: string;
  kind: "project" | "task";
  taskId?: string;
  title: string;
  projectId: string;
  projectTitle: string;
  clientName: string;
  phase?: ProjectPhase;
  platform?: ProjectPlatform;
  date: string;
  importance: ImportanceLevel;
  statusLabel: string;
  statusClass: string;
  completed: boolean;
  hasLog?: boolean;
  href: string;
  assignees: Profile[];
  reviewer?: Profile | null;
  observations?: string;
}

function taskActiveOnDay(t: CalendarTask, iso: string): boolean {
  if (t.start_date && t.due_date) {
    return t.start_date <= iso && iso <= t.due_date;
  }
  if (t.due_date) return t.due_date === iso;
  if (t.start_date) return t.start_date === iso;
  return false;
}

function eventActiveOnDay(ev: CalendarEvent, iso: string): boolean {
  return ev.start_date <= iso && iso <= ev.end_date;
}

export default function AdminCalendarioPage() {
  const { profiles, projects: workspaceProjects, replaceCurrentRoute } = useWorkspace();
  const reduced = useReducedMotion();
  const toast = useToast();
  const confirm = useConfirm();
  const todayISO = useMemo(() => getTodayISO(), []);
  const in14DaysISO = useMemo(() => format(addDays(new Date(), 14), "yyyy-MM-dd"), []);

  const [mode, setMode] = useState<CalendarMode>("monthly");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "weekly") {
      setMode("weekly");
    }
  }, []);

  const changeMode = useCallback(
    (nextMode: CalendarMode) => {
      setMode(nextMode);
      replaceCurrentRoute(
        nextMode === "weekly" ? "/admin/calendario?mode=weekly" : "/admin/calendario"
      );
    },
    [replaceCurrentRoute]
  );
  const [cursor, setCursor] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [inspectorTab, setInspectorTab] = useState<"day" | "priority">("day");

  const [projects, setProjects] = useState<CalendarProject[]>([]);
  const [projectMembers, setProjectMembers] = useState<{ project_id: string; user_id: string }[]>([]);
  const [tasks, setTasks] = useState<CalendarTask[]>([]);
  const [taskAssignees, setTaskAssignees] = useState<{ task_id: string; user_id: string }[]>([]);
  const [deliverables, setDeliverables] = useState<CalendarDeliverable[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [dailyLogs, setDailyLogs] = useState<CalendarDailyLog[]>([]);
  const [dailyLogComments, setDailyLogComments] = useState<DailyLogComment[]>([]);
  const [selectedLog, setSelectedLog] = useState<CalendarDailyLog | null>(null);
  const [loading, setLoading] = useState(true);

  // Filtros
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "project" | "task">("all");
  const [importanceFilter, setImportanceFilter] = useState<"all" | "high_critical" | "critical">(
    "all"
  );
  const [projectFilter, setProjectFilter] = useState("");
  const [hideCompleted, setHideCompleted] = useState(false);

  // Modal de evento / ausencia (Colaboradores)
  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [eventDefaultUser, setEventDefaultUser] = useState("");
  const [eventDefaultDate, setEventDefaultDate] = useState(todayISO);

  // Modal de nueva tarea (Tareas y Entregas + Colaboradores)
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskDefaultDate, setTaskDefaultDate] = useState(todayISO);
  const [taskDefaultAssignee, setTaskDefaultAssignee] = useState("");

  // Modal de exportación corporativa a Excel
  const [exportModalOpen, setExportModalOpen] = useState(false);

  const loadCalendar = useCallback(async () => {
    try {
      const data = await apiFetch<{
        projects: CalendarProject[];
        projectMembers: { project_id: string; user_id: string }[];
        tasks: CalendarTask[];
        taskAssignees: { task_id: string; user_id: string }[];
        deliverables: CalendarDeliverable[];
        events: CalendarEvent[];
        dailyLogs: CalendarDailyLog[];
        dailyLogComments: DailyLogComment[];
      }>("/api/admin/calendar");
      setProjects(data.projects || []);
      setProjectMembers(data.projectMembers || []);
      setTasks(data.tasks || []);
      setTaskAssignees(data.taskAssignees || []);
      setDeliverables(data.deliverables || []);
      setEvents(data.events || []);
      setDailyLogs(data.dailyLogs || []);
      setDailyLogComments(data.dailyLogComments || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCalendar();
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "projects" || event.channel === "project") {
        loadCalendar();
      }
    });
    return () => unsub();
  }, [loadCalendar]);

  const profMap = useMemo(
    () => new Map(profiles.map((p) => [p.id, p as Profile])),
    [profiles]
  );

  const assigneesByTask = useMemo(() => {
    const map = new Map<string, Profile[]>();
    for (const row of taskAssignees) {
      const prof = profMap.get(row.user_id);
      if (!prof) continue;
      const list = map.get(row.task_id) || [];
      list.push(prof);
      map.set(row.task_id, list);
    }
    return map;
  }, [taskAssignees, profMap]);

  const assigneeIdsByTask = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const row of taskAssignees) {
      const set = map.get(row.task_id) || new Set<string>();
      set.add(row.user_id);
      map.set(row.task_id, set);
    }
    return map;
  }, [taskAssignees]);

  const memberIdsByProject = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const row of projectMembers) {
      const set = map.get(row.project_id) || new Set<string>();
      set.add(row.user_id);
      map.set(row.project_id, set);
    }
    return map;
  }, [projectMembers]);

  const projectOptions = useMemo(() => {
    const map = new Map<string, { id: string; title: string; client_name?: string }>();
    workspaceProjects.forEach((p) =>
      map.set(p.id, { id: p.id, title: p.title, client_name: p.client_name })
    );
    projects.forEach((p) =>
      map.set(p.id, { id: p.id, title: p.title, client_name: p.client_name })
    );
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title, "es"));
  }, [workspaceProjects, projects]);

  const activeUsers = useMemo(
    () => profiles.filter((u) => u.is_active) as Profile[],
    [profiles]
  );

  const departmentList = useMemo(() => {
    const found = new Set<string>();
    activeUsers.forEach((u) => {
      found.add((u.department || "").trim() || "Sin área asignada");
    });
    const order = [...DEPARTMENT_PRESETS] as string[];
    return Array.from(found).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (a === "Sin área asignada") return 1;
      if (b === "Sin área asignada") return -1;
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, "es");
    });
  }, [activeUsers]);

  const groupedUsers = useMemo(() => {
    const filteredUsers = activeUsers.filter((u) => {
      if (!departmentFilter) return true;
      const dept = (u.department || "").trim() || "Sin área asignada";
      return dept === departmentFilter;
    });
    const map = new Map<string, Profile[]>();
    for (const dept of departmentList) {
      if (departmentFilter && dept !== departmentFilter) continue;
      map.set(dept, []);
    }
    for (const u of filteredUsers) {
      const dept = (u.department || "").trim() || "Sin área asignada";
      const list = map.get(dept) || [];
      list.push(u);
      map.set(dept, list);
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [activeUsers, departmentFilter, departmentList]);

  // Semana actual (Lun–Dom)
  const weekDays = useMemo(() => {
    const start = startOfWeek(cursor, { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end: addDays(start, 6) });
  }, [cursor]);

  const weekStartISO = format(weekDays[0], "yyyy-MM-dd");
  const weekEndISO = format(weekDays[6], "yyyy-MM-dd");

  // Proyectos filtrados
  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (projectFilter && p.id !== projectFilter) return false;
      const completed = p.status === "completado" || p.status === "cancelado";
      if (hideCompleted && completed) return false;
      return true;
    });
  }, [projects, projectFilter, hideCompleted]);

  // Proyectos con entrega en la semana visible
  const weekProjects = useMemo(
    () =>
      filteredProjects.filter(
        (p) => p.due_date && p.due_date >= weekStartISO && p.due_date <= weekEndISO
      ),
    [filteredProjects, weekStartISO, weekEndISO]
  );

  // Eventos globales de la semana (user_id === null)
  const globalWeekEvents = useMemo(
    () =>
      events.filter(
        (ev) => !ev.user_id && ev.start_date <= weekEndISO && ev.end_date >= weekStartISO
      ),
    [events, weekStartISO, weekEndISO]
  );

  // Tareas filtradas
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (projectFilter && t.project_id !== projectFilter) return false;
      if (hideCompleted && t.status === "completada") return false;
      if (importanceFilter === "critical" && t.importance !== "critica") return false;
      if (
        importanceFilter === "high_critical" &&
        t.importance !== "alta" &&
        t.importance !== "critica"
      ) {
        return false;
      }
      return true;
    });
  }, [tasks, projectFilter, hideCompleted, importanceFilter]);

  const filteredDeliverables = useMemo(() => {
    return deliverables.filter((d) => {
      if (projectFilter && d.project_id !== projectFilter) return false;
      if (hideCompleted && d.status === "cumplido") return false;
      if (importanceFilter === "critical" && d.importance !== "critica") return false;
      if (
        importanceFilter === "high_critical" &&
        d.importance !== "alta" &&
        d.importance !== "critica"
      ) {
        return false;
      }
      return true;
    });
  }, [deliverables, projectFilter, hideCompleted, importanceFilter]);

  const openQuickEvent = (userId = "", dateISO = todayISO) => {
    setEventDefaultUser(userId);
    setEventDefaultDate(dateISO);
    setEventModalOpen(true);
  };

  const openNewTask = (dateISO = selectedDate, assigneeId = "") => {
    setTaskDefaultDate(dateISO);
    setTaskDefaultAssignee(assigneeId);
    setTaskModalOpen(true);
  };

  const handleDeleteEvent = async (ev: CalendarEvent) => {
    const ok = await confirm({
      title: "Eliminar evento",
      description: `Se eliminará "${ev.title}" del calendario.`,
      confirmLabel: "Eliminar evento",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/admin/calendar/events/${ev.id}`, { method: "DELETE" });
      setEvents((prev) => prev.filter((item) => item.id !== ev.id));
      toast.success("Evento eliminado", ev.title);
    } catch (err) {
      toast.error("No se pudo eliminar", (err as Error).message);
    }
  };

  const loggedTaskIds = useMemo(
    () =>
      new Set(
        dailyLogs
          .filter((l) => !l.is_extra && Boolean(l.task_id))
          .map((l) => l.task_id as string)
      ),
    [dailyLogs]
  );

  const handleMarkTaskCompleted = async (taskId: string) => {
    const previous = tasks;
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, status: "completada" } : t))
    );
    try {
      await apiFetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completada" }),
      });
      toast.success("Tarea marcada como realizada");
    } catch (err) {
      setTasks(previous);
      toast.error("No se pudo actualizar la tarea", (err as Error).message);
    }
  };

  // --- Entradas exclusivas de Tareas y Entregas (vista mensual) ---
  const monthlyEntries = useMemo<MonthlyEntry[]>(() => {
    const out: MonthlyEntry[] = [];

    if (typeFilter === "all" || typeFilter === "project") {
      for (const p of filteredProjects) {
        if (!p.due_date) continue;
        const completed = p.status === "completado" || p.status === "cancelado";
        const st = PROJECT_STATUS_META[p.status];
        out.push({
          id: `proj-${p.id}`,
          kind: "project",
          title: p.title,
          projectId: p.id,
          projectTitle: p.title,
          clientName: p.client_name || "",
          phase: p.phase,
          platform: p.platform,
          date: p.due_date,
          importance: p.importance,
          statusLabel: st.label,
          statusClass: st.badgeClass,
          completed,
          href: `/proyectos/${p.id}`,
          assignees: [],
        });
      }
    }

    if (typeFilter === "all" || typeFilter === "task") {
      for (const t of filteredTasks) {
        if (!t.due_date) continue;
        const st = TASK_STATUS_META[t.status];
        out.push({
          id: `task-${t.id}`,
          kind: "task",
          taskId: t.id,
          title: t.title,
          projectId: t.project_id,
          projectTitle: t.project_title,
          clientName: t.project_client || "",
          date: t.due_date,
          importance: t.importance,
          statusLabel: st.label,
          statusClass: st.badgeClass,
          completed: t.status === "completada",
          hasLog: loggedTaskIds.has(t.id),
          href: `/proyectos/${t.project_id}/tareas/${t.id}`,
          assignees: assigneesByTask.get(t.id) || [],
          reviewer: t.reviewer_id ? profMap.get(t.reviewer_id) ?? null : null,
          observations: t.observations || "",
        });
      }
    }

    return out;
  }, [typeFilter, filteredProjects, filteredTasks, assigneesByTask, profMap, loggedTaskIds]);

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [cursor]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, MonthlyEntry[]>();
    for (const entry of monthlyEntries) {
      const list = map.get(entry.date) || [];
      list.push(entry);
      map.set(entry.date, list);
    }
    const impRank: Record<ImportanceLevel, number> = {
      critica: 0,
      alta: 1,
      media: 2,
      baja: 3,
    };
    map.forEach((list) => {
      list.sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === "project" ? -1 : 1;
        return impRank[a.importance] - impRank[b.importance];
      });
    });
    return map;
  }, [monthlyEntries]);

  const commentsByLog = useMemo(() => {
    const map = new Map<string, DailyLogComment[]>();
    for (const c of dailyLogComments) {
      const list = map.get(c.daily_log_id) || [];
      list.push(c);
      map.set(c.daily_log_id, list);
    }
    return map;
  }, [dailyLogComments]);

  const monthPrefix = format(cursor, "yyyy-MM");
  const kpis = useMemo(() => {
    const periodStart = mode === "weekly" ? weekStartISO : `${monthPrefix}-01`;
    const periodEnd =
      mode === "weekly" ? weekEndISO : format(endOfMonth(cursor), "yyyy-MM-dd");

    const projCount = projects.filter(
      (p) => p.due_date && p.due_date >= periodStart && p.due_date <= periodEnd
    ).length;
    const tasksInPeriod = tasks.filter(
      (t) => t.due_date && t.due_date >= periodStart && t.due_date <= periodEnd
    ).length;
    const eventsCount = events.filter(
      (ev) => ev.start_date <= periodEnd && ev.end_date >= periodStart
    ).length;
    const periodLogs = dailyLogs.filter(
      (l) => l.log_date >= periodStart && l.log_date <= periodEnd
    );
    const extraLogsCount = periodLogs.filter((l) => l.is_extra || !l.task_id).length;
    const notDoneLogsCount = periodLogs.filter(
      (l) => l.outcome === "no_cumplido" || l.outcome === "parcial"
    ).length;
    const overdue =
      projects.filter(
        (p) =>
          p.due_date &&
          p.due_date < todayISO &&
          p.status !== "completado" &&
          p.status !== "cancelado"
      ).length +
      tasks.filter((t) =>
        isItemOverdue(
          t.due_date,
          todayISO,
          t.status === "completada",
          loggedTaskIds.has(t.id)
        )
      ).length;

    return {
      projCount,
      tasksInPeriod,
      eventsCount,
      extraLogsCount,
      notDoneLogsCount,
      overdue,
    };
  }, [
    mode,
    weekStartISO,
    weekEndISO,
    monthPrefix,
    cursor,
    projects,
    tasks,
    events,
    dailyLogs,
    todayISO,
    loggedTaskIds,
  ]);

  const selectedDayEntries = entriesByDate.get(selectedDate) || [];

  const upcomingPriority = useMemo(() => {
    const list: {
      id: string;
      kind: "project" | "task";
      taskId?: string;
      title: string;
      subtitle: string;
      dueDate: string;
      importance: ImportanceLevel;
      href: string;
    }[] = [];

    projects.forEach((p) => {
      if (!p.due_date) return;
      if (p.status === "completado" || p.status === "cancelado") return;
      if (p.due_date <= in14DaysISO) {
        list.push({
          id: `up-p-${p.id}`,
          kind: "project",
          title: p.title,
          subtitle: p.client_name ? `Proyecto · ${p.client_name}` : "Proyecto",
          dueDate: p.due_date,
          importance: p.importance,
          href: `/proyectos/${p.id}`,
        });
      }
    });

    tasks.forEach((t) => {
      if (!t.due_date || t.status === "completada") return;
      if (t.due_date < todayISO && loggedTaskIds.has(t.id)) return;
      if (t.importance !== "alta" && t.importance !== "critica") return;
      if (t.due_date <= in14DaysISO) {
        list.push({
          id: `up-t-${t.id}`,
          kind: "task",
          taskId: t.id,
          title: t.title,
          subtitle: t.project_title,
          dueDate: t.due_date,
          importance: t.importance,
          href: `/proyectos/${t.project_id}/tareas/${t.id}`,
        });
      }
    });

    return list.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 10);
  }, [projects, tasks, in14DaysISO, todayISO, loggedTaskIds]);

  const hasActiveFilters =
    Boolean(projectFilter) ||
    hideCompleted ||
    importanceFilter !== "all" ||
    (mode === "monthly" ? typeFilter !== "all" : Boolean(departmentFilter));

  const completedInPeriod = useMemo(() => {
    const periodStart = mode === "weekly" ? weekStartISO : `${monthPrefix}-01`;
    const periodEnd =
      mode === "weekly" ? weekEndISO : format(endOfMonth(cursor), "yyyy-MM-dd");
    const doneProjects = projects.filter(
      (p) =>
        p.due_date &&
        p.due_date >= periodStart &&
        p.due_date <= periodEnd &&
        (p.status === "completado" || p.status === "cancelado")
    ).length;
    const doneTasks = tasks.filter(
      (t) =>
        t.due_date &&
        t.due_date >= periodStart &&
        t.due_date <= periodEnd &&
        t.status === "completada"
    ).length;
    const doneDeliverables =
      mode === "weekly"
        ? deliverables.filter(
            (d) =>
              d.target_date >= periodStart &&
              d.target_date <= periodEnd &&
              d.status === "cumplido"
          ).length
        : 0;
    return doneProjects + doneTasks + doneDeliverables;
  }, [mode, weekStartISO, weekEndISO, monthPrefix, cursor, projects, tasks, deliverables]);

  const clearFilters = () => {
    setTypeFilter("all");
    setDepartmentFilter("");
    setImportanceFilter("all");
    setProjectFilter("");
    setHideCompleted(false);
  };

  const pillClass = (entry: MonthlyEntry) => {
    if (entry.completed) {
      return "bg-neutral-100/80 dark:bg-[#1C2E29]/60 text-neutral-400 dark:text-neutral-500 border-l-neutral-300 dark:border-l-[#263D37] line-through";
    }
    if (entry.kind === "project") {
      return "bg-[#0F5C4D] text-white border-l-[#0A4338] dark:bg-[#12705E] dark:border-l-[#34D399] hover:bg-[#0F5C4D]/90 dark:hover:bg-[#15836E]";
    }
    if (entry.importance === "critica") {
      return "bg-red-50 text-[#991B1B] border-l-[#B91C1C] dark:bg-red-950/50 dark:text-red-200 dark:border-l-red-500";
    }
    if (entry.importance === "alta") {
      return "bg-amber-50 text-amber-900 border-l-amber-500 dark:bg-amber-950/45 dark:text-amber-200 dark:border-l-amber-400";
    }
    return "bg-slate-100/90 text-[#334155] border-l-slate-400 dark:bg-slate-800/80 dark:text-slate-200 dark:border-l-slate-500";
  };

  const jumpToDate = (iso: string) => {
    setSelectedDate(iso);
    setCursor(new Date(`${iso}T00:00:00`));
    setInspectorTab("day");
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
      {/* Cabecera compacta en 1 fila */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-neutral-200 dark:border-[#263D37] pb-4">
        <div className="min-w-0">
          <div className="kicker-line text-[10px]">
            <span className="w-2 h-[2px] bg-[#0F5C4D]" />
            Calendario
          </div>
          <h1 className="text-2xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white leading-tight mt-0.5">
            {mode === "monthly" ? "Tareas y Entregas" : "Colaboradores"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-grid grid-cols-2 border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#14211E] p-0.5 h-[34px]">
            <button
              type="button"
              onClick={() => changeMode("monthly")}
              className={`relative isolate h-full px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-[color] duration-150 ${
                mode === "monthly"
                  ? "text-neutral-950 dark:text-white font-semibold"
                  : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              {mode === "monthly" && (
                <ActiveIndicator id="calendar-mode-tab" variant="fill" />
              )}
              <AppIcon name="calendar_month" size={16} />
              Mensual
            </button>
            <button
              type="button"
              onClick={() => changeMode("weekly")}
              className={`relative isolate h-full px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-[color] duration-150 ${
                mode === "weekly"
                  ? "text-neutral-950 dark:text-white font-semibold"
                  : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              {mode === "weekly" && (
                <ActiveIndicator id="calendar-mode-tab" variant="fill" />
              )}
              <AppIcon name="view_week" size={16} />
              Colaboradores
            </button>
          </div>

          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="btn-secondary h-[34px] w-[156px] py-0 px-3 whitespace-nowrap"
          >
            <AppIcon name="download" size={16} />
            Exportar Excel
          </button>

          {mode === "monthly" ? (
            <button
              type="button"
              onClick={() => openNewTask(selectedDate)}
              className="btn-primary h-[34px] w-[156px] py-0 px-3 whitespace-nowrap"
            >
              <AppIcon name="add" size={16} />
              Nueva tarea
            </button>
          ) : (
            <button
              type="button"
              onClick={() => openQuickEvent("", selectedDate)}
              className="btn-primary h-[34px] w-[156px] py-0 px-3 whitespace-nowrap"
            >
              <AppIcon name="add" size={16} />
              Nuevo evento
            </button>
          )}
        </div>
      </header>

      {/* Cinta compacta: métricas inline + filtros en una sola zona sin saltos */}
      <section className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 bg-white dark:bg-[#14211E] border border-neutral-200 dark:border-[#263D37] px-3 py-2">
        {/* Métricas inline */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-tech shrink-0">
          <span className="inline-flex items-baseline gap-1.5">
            <strong
              className={`text-base font-semibold tabular-nums ${
                kpis.projCount > 0
                  ? "text-[#0F5C4D] dark:text-emerald-400"
                  : "text-neutral-400 dark:text-neutral-500"
              }`}
            >
              {kpis.projCount}
            </strong>
            <span className="text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Proyectos
            </span>
          </span>
          <span className="text-neutral-200 dark:text-[#263D37]" aria-hidden="true">|</span>
          <span className="inline-flex items-baseline gap-1.5">
            <strong
              className={`text-base font-semibold tabular-nums ${
                kpis.tasksInPeriod > 0
                  ? "text-neutral-900 dark:text-white"
                  : "text-neutral-400 dark:text-neutral-500"
              }`}
            >
              {kpis.tasksInPeriod}
            </strong>
            <span className="text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Tareas
            </span>
          </span>
          {mode === "weekly" && (
            <>
              <span className="text-neutral-200 dark:text-[#263D37]" aria-hidden="true">|</span>
              <span className="inline-flex items-baseline gap-1.5">
                <strong
                  className={`text-base font-semibold tabular-nums ${
                    kpis.eventsCount > 0
                      ? "text-neutral-900 dark:text-white"
                      : "text-neutral-400 dark:text-neutral-500"
                  }`}
                >
                  {kpis.eventsCount}
                </strong>
                <span className="text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Eventos
                </span>
              </span>
              <span className="text-neutral-200 dark:text-[#263D37]" aria-hidden="true">|</span>
              <span className="inline-flex items-baseline gap-1.5">
                <strong
                  className={`text-base font-semibold tabular-nums ${
                    kpis.extraLogsCount > 0
                      ? "text-[#334155] dark:text-slate-200"
                      : "text-neutral-400 dark:text-neutral-500"
                  }`}
                >
                  {kpis.extraLogsCount}
                </strong>
                <span className="text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                  Extras
                </span>
              </span>
              {kpis.notDoneLogsCount > 0 && (
                <>
                  <span className="text-neutral-200 dark:text-[#263D37]" aria-hidden="true">|</span>
                  <span className="inline-flex items-baseline gap-1.5">
                    <strong className="text-base font-semibold tabular-nums text-[#B91C1C] dark:text-red-400">
                      {kpis.notDoneLogsCount}
                    </strong>
                    <span className="text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Con causa
                    </span>
                  </span>
                </>
              )}
            </>
          )}
          <span className="text-neutral-200 dark:text-[#263D37]" aria-hidden="true">|</span>
          {mode === "monthly" && kpis.overdue > 0 ? (
            <button
              type="button"
              onClick={() => setInspectorTab("priority")}
              className="inline-flex items-baseline gap-1.5 hover:underline"
              title="Ver entregas prioritarias y vencidas"
            >
              <strong className="text-base font-semibold tabular-nums text-[#B91C1C] dark:text-red-400">
                {kpis.overdue}
              </strong>
              <span className="text-[10px] uppercase tracking-wider text-[#B91C1C] dark:text-red-400">
                Vencidas
              </span>
            </button>
          ) : (
            <span className="inline-flex items-baseline gap-1.5">
              <strong
                className={`text-base font-semibold tabular-nums ${
                  kpis.overdue > 0
                    ? "text-[#B91C1C] dark:text-red-400"
                    : "text-neutral-400 dark:text-neutral-500"
                }`}
              >
                {kpis.overdue}
              </strong>
              <span className="text-[10px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Vencidas
              </span>
            </span>
          )}
        </div>

        {/* Filtros en 1 fila estable (sin reflow al activar/limpiar) */}
        <div className="flex flex-wrap md:flex-nowrap items-center gap-1.5 min-w-0">
          {mode === "monthly" ? (
            <select
              aria-label="Filtrar por tipo"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "all" | "project" | "task")}
              className="h-[30px] bg-neutral-50 dark:bg-[#0E1715] border border-neutral-200 dark:border-[#263D37] text-xs font-medium leading-tight text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:border-[#0F5C4D] focus:ring-1 focus:ring-[#0F5C4D] dark:focus:border-emerald-400 dark:focus:ring-emerald-400 cursor-pointer shrink-0"
            >
              <option value="all">Tipo: Todos</option>
              <option value="project">Solo proyectos</option>
              <option value="task">Solo tareas</option>
            </select>
          ) : (
            <select
              aria-label="Filtrar por área"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="h-[30px] bg-neutral-50 dark:bg-[#0E1715] border border-neutral-200 dark:border-[#263D37] text-xs font-medium leading-tight text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:border-[#0F5C4D] focus:ring-1 focus:ring-[#0F5C4D] dark:focus:border-emerald-400 dark:focus:ring-emerald-400 cursor-pointer shrink-0"
            >
              <option value="">Área: Todas</option>
              {departmentList.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Filtrar por importancia"
            value={importanceFilter}
            onChange={(e) =>
              setImportanceFilter(e.target.value as "all" | "high_critical" | "critical")
            }
            className="h-[30px] bg-neutral-50 dark:bg-[#0E1715] border border-neutral-200 dark:border-[#263D37] text-xs font-medium leading-tight text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:border-[#0F5C4D] focus:ring-1 focus:ring-[#0F5C4D] dark:focus:border-emerald-400 dark:focus:ring-emerald-400 cursor-pointer shrink-0"
          >
            <option value="all">Importancia: Todas</option>
            <option value="high_critical">Alta y Crítica</option>
            <option value="critical">Solo Crítica</option>
          </select>

          <select
            aria-label="Filtrar por proyecto"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="h-[30px] bg-neutral-50 dark:bg-[#0E1715] border border-neutral-200 dark:border-[#263D37] text-xs font-medium leading-tight text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:border-[#0F5C4D] focus:ring-1 focus:ring-[#0F5C4D] dark:focus:border-emerald-400 dark:focus:ring-emerald-400 cursor-pointer max-w-[170px] truncate"
          >
            <option value="">Proyecto: Todos</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>

          <label
            className="inline-flex items-center gap-1.5 h-[30px] text-xs font-medium text-neutral-700 dark:text-neutral-200 px-1.5 cursor-pointer select-none whitespace-nowrap shrink-0"
            title={
              completedInPeriod > 0
                ? `Ocultar ${completedInPeriod} ${completedInPeriod === 1 ? "elemento completado" : "elementos completados"} en este período`
                : "No hay elementos completados en este período"
            }
          >
            <input
              type="checkbox"
              checked={hideCompleted}
              onChange={(e) => setHideCompleted(e.target.checked)}
              className="rounded-none border-neutral-300 dark:border-[#263D37] text-[#0F5C4D] dark:text-emerald-500 focus:ring-[#0F5C4D] dark:focus:ring-emerald-400"
            />
            Ocultar completados
          </label>

          <button
            type="button"
            onClick={clearFilters}
            disabled={!hasActiveFilters}
            title={hasActiveFilters ? "Limpiar filtros" : "Sin filtros activos"}
            aria-label="Limpiar filtros"
            className={`w-[30px] h-[30px] inline-flex items-center justify-center shrink-0 border transition ${
              hasActiveFilters
                ? "border-[#0F5C4D]/35 dark:border-emerald-400/40 bg-[#0F5C4D]/[0.06] dark:bg-emerald-500/10 text-[#0F5C4D] dark:text-emerald-400 hover:bg-[#0F5C4D]/15 dark:hover:bg-emerald-500/20 cursor-pointer"
                : "border-transparent text-neutral-300 dark:text-neutral-600 cursor-default"
            }`}
          >
            <TactilePop active={Boolean(hasActiveFilters)}>
              <AppIcon name="filter_alt_off" size={16} />
            </TactilePop>
          </button>
        </div>
      </section>

      {loading ? (
        <div className="card-flat p-12 text-center text-xs font-mono-tech uppercase tracking-widest text-neutral-400">
          Cargando calendario…
        </div>
      ) : (
        <TabPanelSlide
          panelKey={mode}
          direction={mode === "monthly" ? -1 : 1}
        >
          {mode === "monthly" ? (
        /* =================== VISTA 1: TAREAS Y ENTREGAS (MENSUAL) =================== */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-9 card-flat overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-neutral-50 dark:bg-[#1C2E29]/40 border-b border-neutral-200 dark:border-[#263D37]">
              <span className="text-sm font-bold uppercase tracking-wider font-mono-tech text-neutral-900 dark:text-white capitalize">
                {format(cursor, "MMMM yyyy", { locale: es })}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCursor((d) => subMonths(d, 1))}
                  className="btn-ghost w-7 h-7 p-0"
                  aria-label="Mes anterior"
                >
                  <AppIcon name="chevron_left" size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCursor(now);
                    setSelectedDate(todayISO);
                    setInspectorTab("day");
                  }}
                  className="btn-secondary h-7 py-0 px-2.5 text-[10px] font-mono-tech uppercase"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => setCursor((d) => addMonths(d, 1))}
                  className="btn-ghost w-7 h-7 p-0"
                  aria-label="Mes siguiente"
                >
                  <AppIcon name="chevron_right" size={18} />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/60 dark:bg-[#0E1715]/40">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="px-2 py-2 text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400 text-center"
                >
                  {wd}
                </div>
              ))}
            </div>

            <m.div
              key={format(cursor, "yyyy-MM")}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: reduced ? REDUCED_FADE : { duration: 0.18, ease: EASE_OUT } }}
              className="grid grid-cols-7 divide-x divide-y divide-neutral-200/70 dark:divide-[#263D37]"
            >
              {monthDays.map((day) => {
                const iso = format(day, "yyyy-MM-dd");
                const dayEntries = entriesByDate.get(iso) || [];
                const inMonth = isSameMonth(day, cursor);
                const isDayToday = iso === todayISO;
                const isSelected = iso === selectedDate;
                const shown = dayEntries.slice(0, 3);
                const extra = dayEntries.length - shown.length;

                return (
                  <div
                    key={iso}
                    onClick={() => {
                      setSelectedDate(iso);
                      setInspectorTab("day");
                    }}
                    className={`relative isolate group/day min-h-[104px] p-1.5 flex flex-col gap-1 cursor-pointer transition ${
                      inMonth
                        ? "bg-white dark:bg-[#14211E] hover:bg-neutral-50 dark:hover:bg-[#1C2E29]/40"
                        : "bg-neutral-50/60 dark:bg-[#0E1715]/40 hover:bg-neutral-100/70 dark:hover:bg-[#1C2E29]/25"
                    }`}
                  >
                    {isSelected && (
                      <m.span
                        layoutId="calendar-selected-day"
                        aria-hidden="true"
                        transition={reduced ? REDUCED_FADE : SPRING_LAYOUT}
                        className="pointer-events-none absolute inset-0 z-0 bg-[#0F5C4D]/[0.07] dark:bg-[#0F5C4D]/22 ring-1 ring-inset ring-[#0F5C4D] dark:ring-emerald-400"
                      />
                    )}
                    <div className="relative z-10 flex items-center justify-between w-full">
                      <span
                        className={`text-[11px] font-mono-tech px-1.5 py-0.5 tabular-nums ${
                          isDayToday
                            ? "bg-[#0F5C4D] dark:bg-emerald-500 text-white dark:text-neutral-950 font-semibold"
                            : inMonth
                              ? "text-neutral-700 dark:text-neutral-200"
                              : "text-neutral-400 dark:text-neutral-500"
                        }`}
                      >
                        {format(day, "d")}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedDate(iso);
                          openNewTask(iso);
                        }}
                        className="opacity-0 group-hover/day:opacity-100 focus:opacity-100 w-5 h-5 flex items-center justify-center text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 hover:bg-[#0F5C4D]/10 dark:hover:bg-emerald-500/15 transition"
                        title={`Nueva tarea para ${formatShortDate(iso)}`}
                        aria-label={`Nueva tarea para ${iso}`}
                      >
                        <AppIcon name="add" size={14} />
                      </button>
                    </div>

                    <div className="relative z-10 space-y-1 w-full">
                      {shown.map((entry) => (
                        <div
                          key={entry.id}
                          className={`w-full px-1.5 py-0.5 border-l-2 text-[10px] font-medium truncate ${pillClass(entry)}`}
                          title={`${entry.kind === "project" ? "Proyecto" : "Tarea"}: ${entry.title}`}
                        >
                          {entry.title}
                        </div>
                      ))}
                      {extra > 0 && (
                        <div className="text-[10px] font-mono-tech text-[#0F5C4D] dark:text-emerald-400 px-1">
                          +{extra} más
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </m.div>

            <div className="px-4 py-2 border-t border-neutral-200 dark:border-[#263D37] bg-neutral-50/60 dark:bg-[#0E1715]/30 flex flex-wrap items-center gap-4 text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#0F5C4D] dark:bg-[#12705E]" />
                Proyecto
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-3 bg-[#B91C1C] dark:bg-red-500" />
                Crítica
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-3 bg-amber-500 dark:bg-amber-400" />
                Alta
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-3 bg-slate-400 dark:bg-slate-500" />
                Media / Baja
              </span>
            </div>
          </div>

          {/* Inspector derecho unificado con 2 pestañas */}
          <aside className="xl:col-span-3 card-flat overflow-hidden">
            <div className="grid grid-cols-2 border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/70 dark:bg-[#0E1715]/40">
              <button
                type="button"
                onClick={() => setInspectorTab("day")}
                className={`relative px-3 py-2.5 text-[11px] font-semibold transition-[background-color,color] duration-150 truncate ${
                  inspectorTab === "day"
                    ? "text-neutral-950 dark:text-white bg-white dark:bg-[#14211E]"
                    : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                }`}
              >
                Día ({selectedDayEntries.length})
                {inspectorTab === "day" && (
                  <ActiveIndicator id="calendar-inspector-tab" variant="underline" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("priority")}
                className={`relative px-3 py-2.5 text-[11px] font-semibold transition-[background-color,color] duration-150 truncate ${
                  inspectorTab === "priority"
                    ? "text-neutral-950 dark:text-white bg-white dark:bg-[#14211E]"
                    : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                }`}
              >
                Prioritarias ({upcomingPriority.length})
                {inspectorTab === "priority" && (
                  <ActiveIndicator id="calendar-inspector-tab" variant="underline" />
                )}
              </button>
            </div>

            <TabPanelSlide
              panelKey={inspectorTab}
              direction={inspectorTab === "day" ? -1 : 1}
            >
            {inspectorTab === "day" ? (
              <AnimatePresence mode="wait" initial={false}>
              <m.div
                key={selectedDate}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 5 }}
                animate={
                  reduced
                    ? { opacity: 1, transition: REDUCED_FADE }
                    : { opacity: 1, y: 0, transition: { duration: 0.16, ease: EASE_OUT } }
                }
                exit={
                  reduced
                    ? { opacity: 0, transition: REDUCED_FADE }
                    : { opacity: 0, y: -3, transition: { duration: 0.1, ease: "easeIn" } }
                }
              >
                <div className="px-4 py-3 border-b border-neutral-100 dark:border-[#263D37] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-neutral-950 dark:text-white truncate">
                      {formatShortDate(selectedDate)}
                    </h2>
                    {selectedDate === todayISO && (
                      <span className="text-[10px] font-mono-tech uppercase text-[#0F5C4D] dark:text-emerald-400 font-semibold">
                        Hoy
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => openNewTask(selectedDate)}
                    className="btn-secondary py-1 px-2 text-[10px] shrink-0"
                  >
                    + Tarea
                  </button>
                </div>

                {selectedDayEntries.length === 0 ? (
                  <div className="p-6 text-center space-y-2">
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      Sin entregas programadas para esta fecha.
                    </p>
                    <button
                      type="button"
                      onClick={() => openNewTask(selectedDate)}
                      className="text-[11px] font-mono-tech uppercase tracking-wider text-[#0F5C4D] dark:text-emerald-400 hover:underline font-semibold"
                    >
                      Crear tarea para este día
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-100 dark:divide-[#263D37] max-h-[540px] overflow-y-auto">
                    {selectedDayEntries.map((entry) => {
                      const imp = IMPORTANCE_META[entry.importance];
                      const isOverdue = isItemOverdue(
                        entry.date,
                        todayISO,
                        entry.completed,
                        Boolean(entry.hasLog)
                      );
                      return (
                        <div key={entry.id} className="p-3.5 space-y-1.5">
                          <Link
                            href={entry.href}
                            className="block text-xs font-bold text-neutral-950 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400 leading-snug"
                          >
                            {entry.title}
                          </Link>
                          <p className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400 truncate">
                            {entry.clientName
                              ? `${entry.clientName} · ${entry.projectTitle}`
                              : entry.kind === "project"
                                ? "Entrega de proyecto"
                                : entry.projectTitle}
                          </p>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span
                              className={`inline-flex px-1.5 py-0.5 border text-[9px] font-mono-tech uppercase font-medium ${
                                entry.kind === "project"
                                  ? "bg-neutral-50/75 text-[#0F5C4D] border-neutral-200/90 border-l-2 border-l-[#0F5C4D] dark:bg-[#162420] dark:text-emerald-300 dark:border-[#263D37] dark:border-l-emerald-400"
                                  : imp.badgeClass
                              }`}
                            >
                              {entry.kind === "project" ? "Proyecto" : imp.label}
                            </span>
                            {isOverdue ? (
                              <span className="inline-flex px-1.5 py-0.5 border border-red-200/75 border-l-2 border-l-[#B91C1C] dark:border-red-900/60 dark:border-l-red-500 bg-red-50/45 dark:bg-red-950/25 text-[#991B1B] dark:text-red-300 text-[9px] font-mono-tech uppercase font-medium">
                                Vencida
                              </span>
                            ) : (
                              <span
                                className={`inline-flex px-1.5 py-0.5 border text-[9px] font-mono-tech uppercase ${entry.statusClass}`}
                              >
                                {entry.statusLabel}
                              </span>
                            )}
                            {entry.kind === "task" && entry.taskId && !entry.completed && (
                              <button
                                type="button"
                                onClick={() => handleMarkTaskCompleted(entry.taskId!)}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 border border-neutral-200 dark:border-[#263D37] hover:border-[#0F5C4D] dark:hover:border-emerald-400 text-[9px] font-mono-tech uppercase text-[#0F5C4D] dark:text-emerald-400 transition-colors"
                              >
                                <AppIcon name="check_circle" size={11} />
                                Marcar realizada
                              </button>
                            )}
                          </div>

                          {entry.observations && (
                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 italic line-clamp-2">
                              {entry.observations}
                            </p>
                          )}

                          {entry.assignees.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              {entry.assignees.slice(0, 4).map((u) => (
                                <span
                                  key={u.id}
                                  title={u.full_name || u.email}
                                  className="inline-flex items-center px-1.5 py-0.5 bg-neutral-100 dark:bg-[#1C2E29] text-[10px] font-mono-tech font-semibold text-[#0F5C4D] dark:text-emerald-400"
                                >
                                  {getInitials(u.full_name, u.email)}
                                </span>
                              ))}
                              {entry.assignees.length > 4 && (
                                <span className="text-[10px] font-mono-tech text-neutral-400">
                                  +{entry.assignees.length - 4}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </m.div>
              </AnimatePresence>
            ) : (
              <div>
                <div className="px-4 py-2.5 border-b border-neutral-100 dark:border-[#263D37]">
                  <p className="text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Próximos 14 días y vencidas
                  </p>
                </div>

                {upcomingPriority.length === 0 ? (
                  <div className="p-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                    No hay entregas críticas o altas pendientes en los próximos 14 días.
                  </div>
                ) : (
                  <div className="divide-y divide-neutral-100 dark:divide-[#263D37] max-h-[540px] overflow-y-auto">
                    {upcomingPriority.map((ev) => {
                      const isOverdue = ev.dueDate < todayISO;
                      const imp = IMPORTANCE_META[ev.importance];
                      return (
                        <div
                          key={ev.id}
                          className="px-4 py-3 space-y-1 hover:bg-neutral-50 dark:hover:bg-[#1C2E29]/30 transition"
                        >
                          <Link
                            href={ev.href}
                            className="block text-xs font-semibold text-neutral-900 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400 leading-snug"
                          >
                            {ev.title}
                          </Link>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex px-1 py-0.5 border text-[9px] font-mono-tech uppercase font-semibold ${imp.badgeClass}`}
                            >
                              {imp.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => jumpToDate(ev.dueDate)}
                              className={`text-[10px] font-mono-tech hover:underline ${
                                isOverdue
                                  ? "text-[#B91C1C] dark:text-red-400 font-semibold"
                                  : "text-neutral-500 dark:text-neutral-400"
                              }`}
                            >
                              {isOverdue
                                ? `Vencida · ${formatShortDate(ev.dueDate)}`
                                : formatShortDate(ev.dueDate)}
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400 truncate">
                              {ev.subtitle}
                            </p>
                            {ev.kind === "task" && ev.taskId && (
                              <button
                                type="button"
                                onClick={() => handleMarkTaskCompleted(ev.taskId!)}
                                className="inline-flex items-center gap-0.5 text-[10px] font-mono-tech uppercase text-[#0F5C4D] dark:text-emerald-400 hover:underline shrink-0"
                              >
                                <AppIcon name="check_circle" size={11} />
                                Marcar realizada
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            </TabPanelSlide>
          </aside>
        </div>
      ) : (
        /* =================== VISTA 2: CALENDARIO DE COLABORADORES (SEMANAL) =================== */
        <section className="card-flat overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-neutral-50 dark:bg-[#1C2E29]/40 border-b border-neutral-200 dark:border-[#263D37]">
            <span className="text-xs sm:text-sm font-bold uppercase tracking-wider font-mono-tech text-neutral-900 dark:text-white">
              Semana del {format(weekDays[0], "d MMM", { locale: es })} al{" "}
              {format(weekDays[6], "d MMM yyyy", { locale: es })}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCursor((d) => subWeeks(d, 1))}
                className="btn-ghost w-7 h-7 p-0"
                aria-label="Semana anterior"
              >
                <AppIcon name="chevron_left" size={18} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCursor(new Date());
                  setSelectedDate(todayISO);
                }}
                className="btn-secondary h-7 py-0 px-2.5 text-[10px] font-mono-tech uppercase"
              >
                Esta semana
              </button>
              <button
                type="button"
                onClick={() => setCursor((d) => addWeeks(d, 1))}
                className="btn-ghost w-7 h-7 p-0"
                aria-label="Semana siguiente"
              >
                <AppIcon name="chevron_right" size={18} />
              </button>
            </div>
          </div>

          <m.div
            key={weekStartISO}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: reduced ? REDUCED_FADE : { duration: 0.18, ease: EASE_OUT } }}
            className="overflow-x-auto"
          >
            <table className="w-full min-w-[980px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/80 dark:bg-[#0E1715]/60">
                  <th className="sticky left-0 z-20 w-48 min-w-[192px] bg-neutral-50 dark:bg-[#14211E] px-3 py-2.5 border-r border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                    Colaborador
                  </th>
                  {weekDays.map((day) => {
                    const iso = format(day, "yyyy-MM-dd");
                    const isDayToday = iso === todayISO;
                    return (
                      <th
                        key={iso}
                        className={`px-2 py-2 border-r last:border-r-0 border-neutral-200 dark:border-[#263D37] text-center align-middle min-w-[120px] ${
                          isDayToday ? "bg-[#0F5C4D]/10 dark:bg-[#0F5C4D]/25" : ""
                        }`}
                      >
                        <span
                          className={`block text-[10px] font-mono-tech uppercase tracking-wider ${
                            isDayToday
                              ? "text-[#0F5C4D] dark:text-emerald-300 font-bold"
                              : "text-neutral-500 dark:text-neutral-400"
                          }`}
                        >
                          {format(day, "EEE", { locale: es })}
                        </span>
                        <span
                          className={`inline-block mt-0.5 text-xs font-mono-tech font-semibold tabular-nums px-1.5 py-0.5 ${
                            isDayToday
                              ? "bg-[#0F5C4D] dark:bg-emerald-500 text-white dark:text-neutral-950"
                              : "text-neutral-800 dark:text-neutral-100"
                          }`}
                        >
                          {format(day, "d MMM", { locale: es })}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-neutral-200/80 dark:divide-[#263D37]">
                {/* Fila dedicada: Entregas de Proyectos en la semana */}
                {weekProjects.length > 0 && (
                  <tr className="bg-[#0F5C4D]/[0.04] dark:bg-[#0F5C4D]/15">
                    <td className="sticky left-0 z-10 bg-[#eef5f3] dark:bg-[#14211E] px-3 py-2 border-r border-neutral-200 dark:border-[#263D37]">
                      <span className="block text-[9px] font-mono-tech uppercase tracking-wider font-bold text-[#0F5C4D] dark:text-emerald-400">
                        Proyectos
                      </span>
                      <span className="text-xs font-semibold text-neutral-900 dark:text-white">
                        Entregas semanales
                      </span>
                    </td>
                    {weekDays.map((day) => {
                      const iso = format(day, "yyyy-MM-dd");
                      const dueProjects = weekProjects.filter((p) => p.due_date === iso);
                      return (
                        <td
                          key={`wp-${iso}`}
                          className="p-1.5 border-r last:border-r-0 border-neutral-200/70 dark:border-[#263D37] align-top space-y-1"
                        >
                          {dueProjects.map((p) => {
                            const completed =
                              p.status === "completado" || p.status === "cancelado";
                            return (
                              <Link
                                key={p.id}
                                href={`/proyectos/${p.id}`}
                                className={`block px-1.5 py-1 border-l-2 text-[10px] leading-tight transition ${
                                  completed
                                    ? "bg-neutral-100 dark:bg-[#1C2E29] border-l-neutral-400 text-neutral-400 line-through"
                                    : "bg-[#0F5C4D] dark:bg-[#12705E] border-l-[#0A4338] dark:border-l-[#34D399] text-white hover:bg-[#0F5C4D]/90 dark:hover:bg-[#15836E]"
                                }`}
                              >
                                <span className="font-semibold block break-words">
                                  {p.title}
                                </span>
                                {p.client_name && (
                                  <span className="text-[9px] font-mono-tech opacity-80 block truncate">
                                    {p.client_name}
                                  </span>
                                )}
                              </Link>
                            );
                          })}
                        </td>
                      );
                    })}
                  </tr>
                )}

                {/* Fila de eventos globales de equipo */}
                {globalWeekEvents.length > 0 && (
                  <tr className="bg-emerald-50/40 dark:bg-[#0F5C4D]/10">
                    <td className="sticky left-0 z-10 bg-emerald-50/95 dark:bg-[#14211E] px-3 py-2 border-r border-neutral-200 dark:border-[#263D37]">
                      <span className="block text-[9px] font-mono-tech uppercase tracking-wider font-semibold text-[#0F5C4D] dark:text-emerald-400">
                        General
                      </span>
                      <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                        Todo el equipo
                      </span>
                    </td>
                    {weekDays.map((day) => {
                      const iso = format(day, "yyyy-MM-dd");
                      const dayGlobals = globalWeekEvents.filter((ev) => eventActiveOnDay(ev, iso));
                      return (
                        <td
                          key={`glob-${iso}`}
                          className="p-1.5 border-r last:border-r-0 border-neutral-200/70 dark:border-[#263D37] align-top space-y-1"
                        >
                          {dayGlobals.map((ev) => {
                            const meta = CALENDAR_EVENT_META[ev.event_type];
                            return (
                              <div
                                key={ev.id}
                                className={`group/ev px-1.5 py-1 border-l-2 text-[10px] flex items-start justify-between gap-1 ${meta.cellClass}`}
                              >
                                <span className="font-semibold block leading-tight min-w-0">
                                  {ev.event_time ? `${ev.event_time} · ` : ""}
                                  {ev.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEvent(ev)}
                                  className="opacity-0 group-hover/ev:opacity-100 focus:opacity-100 hover:text-[#B91C1C] dark:hover:text-red-400 shrink-0"
                                  title="Eliminar evento"
                                  aria-label={`Eliminar ${ev.title}`}
                                >
                                  <AppIcon name="close" size={12} />
                                </button>
                              </div>
                            );
                          })}
                        </td>
                      );
                    })}
                  </tr>
                )}

                {groupedUsers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-10 text-center text-xs text-neutral-500 dark:text-neutral-400">
                      No hay colaboradores activos para el área seleccionada.
                    </td>
                  </tr>
                ) : (
                  groupedUsers.map(([dept, deptUsers]) => (
                    <React.Fragment key={dept}>
                      {/* Separador de grupo por área (libera 112px de columna sticky) */}
                      <tr className="bg-neutral-100/80 dark:bg-[#1C2E29]/70">
                        <td
                          colSpan={8}
                          className="px-3 py-1.5 border-y border-neutral-200 dark:border-[#263D37]"
                        >
                          <div className="sticky left-3 inline-flex items-center gap-2">
                            <span className="text-[10px] font-mono-tech uppercase tracking-widest font-bold text-[#0F5C4D] dark:text-emerald-400">
                              {dept}
                            </span>
                            <span className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                              · {deptUsers.length}{" "}
                              {deptUsers.length === 1 ? "persona" : "personas"}
                            </span>
                          </div>
                        </td>
                      </tr>

                      {deptUsers.map((user) => (
                        <tr
                          key={user.id}
                          className="hover:bg-neutral-50/40 dark:hover:bg-[#1C2E29]/20"
                        >
                          <td className="sticky left-0 z-10 bg-white dark:bg-[#14211E] px-3 py-2.5 border-r border-neutral-200 dark:border-[#263D37] align-top">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-6 h-6 bg-[#0F5C4D] dark:bg-[#12705E] text-white text-[10px] font-mono-tech font-semibold flex items-center justify-center shrink-0">
                                {getInitials(user.full_name, user.email)}
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                                  {user.full_name || user.email}
                                </p>
                                <p className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400 truncate">
                                  {user.system_role === "admin" ? "Admin" : "Miembro"}
                                </p>
                              </div>
                            </div>
                          </td>

                          {weekDays.map((day) => {
                            const iso = format(day, "yyyy-MM-dd");
                            const isDayToday = iso === todayISO;
                            const cellEvents = events.filter(
                              (ev) => ev.user_id === user.id && eventActiveOnDay(ev, iso)
                            );
                            const cellProjects = weekProjects.filter((p) => {
                              if (p.due_date !== iso) return false;
                              const members = memberIdsByProject.get(p.id);
                              return Boolean(members && members.has(user.id));
                            });
                            const cellTasks = filteredTasks.filter((t) => {
                              const assignees = assigneeIdsByTask.get(t.id);
                              if (!assignees || !assignees.has(user.id)) return false;
                              return taskActiveOnDay(t, iso);
                            });
                            const cellDelivs = filteredDeliverables.filter(
                              (d) => d.assignee_id === user.id && d.target_date === iso
                            );
                            const cellLogs = dailyLogs.filter((l) => {
                              if (l.user_id !== user.id || l.log_date !== iso) return false;
                              if (projectFilter && l.project_id !== projectFilter) return false;
                              return true;
                            });
                            const hasAbsence = cellEvents.some(
                              (ev) => CALENDAR_EVENT_META[ev.event_type].isAbsence
                            );

                            return (
                              <td
                                key={`${user.id}-${iso}`}
                                className={`group/cell p-1.5 border-r last:border-r-0 border-neutral-200/70 dark:border-[#263D37] align-top relative min-h-[72px] ${
                                  hasAbsence
                                    ? "bg-amber-50/35 dark:bg-amber-950/15"
                                    : isDayToday
                                      ? "bg-[#0F5C4D]/[0.04] dark:bg-[#0F5C4D]/10"
                                      : ""
                                }`}
                              >
                                <div className="space-y-1 min-h-[52px]">
                                  {cellProjects.map((p) => (
                                    <Link
                                      key={`cp-${p.id}`}
                                      href={`/proyectos/${p.id}`}
                                      className="block px-1.5 py-1 border-l-2 border-l-[#0F5C4D] dark:border-l-emerald-400 bg-[#0F5C4D]/10 dark:bg-emerald-950/40 text-neutral-950 dark:text-white text-[10px] leading-tight hover:bg-[#0F5C4D]/15 dark:hover:bg-emerald-950/60 transition"
                                      title={`Entrega de proyecto: ${p.title}`}
                                    >
                                      <span className="font-semibold block break-words">
                                        {p.title}
                                      </span>
                                    </Link>
                                  ))}

                                  {cellEvents.map((ev) => {
                                    const meta = CALENDAR_EVENT_META[ev.event_type];
                                    return (
                                      <div
                                        key={ev.id}
                                        className={`group/ev px-1.5 py-1 border-l-2 text-[10px] flex items-start justify-between gap-1 ${meta.cellClass}`}
                                        title={ev.notes || meta.label}
                                      >
                                        <span className="font-semibold block leading-tight break-words min-w-0">
                                          {ev.event_time ? `${ev.event_time} · ` : ""}
                                          {ev.title}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteEvent(ev)}
                                          className="opacity-0 group-hover/ev:opacity-100 focus:opacity-100 hover:text-[#B91C1C] dark:hover:text-red-400 shrink-0"
                                          title="Eliminar evento"
                                          aria-label={`Eliminar ${ev.title}`}
                                        >
                                          <AppIcon name="close" size={12} />
                                        </button>
                                      </div>
                                    );
                                  })}

                                  {cellTasks.map((t) => {
                                    const isDue = t.due_date === iso;
                                    const isCompleted = t.status === "completada";
                                    return (
                                      <Link
                                        key={`t-${t.id}`}
                                        href={`/proyectos/${t.project_id}/tareas/${t.id}`}
                                        className={`block px-1.5 py-1 border-l-2 text-[10px] leading-tight transition ${
                                          isCompleted
                                            ? "bg-neutral-100 dark:bg-[#1C2E29] border-l-neutral-400 text-neutral-400 line-through"
                                            : isDue
                                              ? t.importance === "critica"
                                                ? "bg-red-50/90 dark:bg-red-950/40 border-l-[#B91C1C] dark:border-l-red-500 text-neutral-900 dark:text-white"
                                                : "bg-[#0F5C4D]/[0.08] dark:bg-emerald-950/40 border-l-[#0F5C4D] dark:border-l-emerald-400 text-neutral-900 dark:text-white"
                                              : "bg-slate-50 dark:bg-[#1C2E29]/60 border-l-slate-300 dark:border-l-slate-600 text-neutral-800 dark:text-neutral-200"
                                        }`}
                                        title={`${t.project_title}${t.observations ? ` · ${t.observations}` : ""}`}
                                      >
                                        <span className="font-semibold block break-words">
                                          {t.title}
                                        </span>
                                        <span className="text-[9px] font-mono-tech text-neutral-500 dark:text-neutral-400 block truncate">
                                          {isDue && !isCompleted ? `Entrega · ${t.project_title}` : t.project_title}
                                        </span>
                                      </Link>
                                    );
                                  })}

                                  {cellDelivs.map((d) => (
                                    <Link
                                      key={`d-${d.id}`}
                                      href={`/proyectos/${d.project_id}/tareas/${d.task_id}`}
                                      className={`block px-1.5 py-0.5 border-l-2 text-[10px] truncate transition ${
                                        d.status === "cumplido"
                                          ? "bg-emerald-50/60 dark:bg-emerald-950/30 border-l-emerald-400 text-emerald-700 dark:text-emerald-300 line-through"
                                          : "bg-slate-50 dark:bg-[#0E1715]/60 border-l-slate-300 dark:border-l-slate-600 text-neutral-700 dark:text-neutral-200"
                                      }`}
                                      title={`Entregable: ${d.title}`}
                                    >
                                      {d.title}
                                    </Link>
                                  ))}

                                  {cellLogs.map((l) => {
                                    const isExtra = Boolean(l.is_extra || !l.task_id);
                                    const logTitle = isExtra
                                      ? l.extra_task_title || "Bitácora extra"
                                      : l.deliverable_title || l.task_title || "Reporte";
                                    const logCls = isExtra
                                      ? "bg-cyan-50/90 dark:bg-cyan-950/45 border-l-cyan-600 dark:border-l-cyan-400 text-cyan-950 dark:text-cyan-100 hover:bg-cyan-100/80 dark:hover:bg-cyan-950/70"
                                      : l.outcome === "no_cumplido"
                                        ? "bg-red-50/90 dark:bg-red-950/45 border-l-[#B91C1C] dark:border-l-red-500 text-red-950 dark:text-red-100 hover:bg-red-100/80 dark:hover:bg-red-950/70"
                                        : l.outcome === "parcial"
                                          ? "bg-amber-50/90 dark:bg-amber-950/45 border-l-amber-500 dark:border-l-amber-400 text-amber-950 dark:text-amber-100 hover:bg-amber-100/80 dark:hover:bg-amber-950/70"
                                          : "bg-emerald-50/80 dark:bg-emerald-950/35 border-l-[#0F5C4D] dark:border-l-emerald-400 text-emerald-950 dark:text-emerald-100 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60";
                                    const shortTag = isExtra
                                      ? "Extra"
                                      : l.outcome === "no_cumplido"
                                        ? "No cumplido"
                                        : l.outcome === "parcial"
                                          ? "Parcial"
                                          : "Reportado";
                                    return (
                                      <button
                                        key={`log-${l.id}`}
                                        type="button"
                                        onClick={() => setSelectedLog(l)}
                                        className={`w-full text-left px-1.5 py-1 border-l-2 text-[10px] leading-tight transition ${logCls}`}
                                        title={`${shortTag}: ${logTitle}${l.reason ? ` — ${l.reason}` : ""}${l.affected_file ? ` [${l.affected_file}]` : ""}`}
                                      >
                                        <span className="font-mono-tech text-[8px] uppercase font-bold block opacity-80">
                                          {shortTag}
                                        </span>
                                        <span className="font-semibold block break-words line-clamp-2">
                                          {logTitle}
                                        </span>
                                        {isExtra && l.affected_file && (
                                          <span className="text-[9px] font-mono-tech opacity-80 block truncate">
                                            {l.affected_file}
                                          </span>
                                        )}
                                        {!isExtra && l.reason && (
                                          <span className="text-[9px] opacity-85 block truncate">
                                            {l.reason}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="opacity-0 group-hover/cell:opacity-100 focus-within:opacity-100 mt-1 grid grid-cols-2 gap-1 transition">
                                  <button
                                    type="button"
                                    onClick={() => openNewTask(iso, user.id)}
                                    className="py-0.5 border border-dashed border-neutral-300 dark:border-[#263D37] text-[9px] font-mono-tech text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 hover:border-[#0F5C4D] dark:hover:border-emerald-400"
                                    title="Asignar nueva tarea"
                                  >
                                    + Tarea
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openQuickEvent(user.id, iso)}
                                    className="py-0.5 border border-dashed border-neutral-300 dark:border-[#263D37] text-[9px] font-mono-tech text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 hover:border-[#0F5C4D] dark:hover:border-emerald-400"
                                    title="Agendar evento o ausencia"
                                  >
                                    + Evento
                                  </button>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </m.div>

          <div className="px-4 py-2 border-t border-neutral-200 dark:border-[#263D37] bg-neutral-50/60 dark:bg-[#0E1715]/30 flex flex-wrap items-center gap-4 text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#0F5C4D] dark:bg-[#12705E]" />
              Proyecto
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-3 bg-[#B91C1C] dark:bg-red-500" />
              Tarea crítica
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-violet-100 dark:bg-violet-950/60 border border-violet-300 dark:border-violet-700" />
              Reunión
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-sky-100 dark:bg-sky-950/60 border border-sky-300 dark:border-sky-700" />
              Visita
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-amber-100 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700" />
              Ausencia
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-3 bg-cyan-600 dark:bg-cyan-400" />
              Bitácora extra
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-3 bg-[#B91C1C] dark:bg-red-500" />
              No cumplido / Parcial
            </span>
          </div>
        </section>
          )}
        </TabPanelSlide>
      )}

      <CalendarEventModal
        open={eventModalOpen}
        onClose={() => setEventModalOpen(false)}
        onCreated={() => loadCalendar()}
        profiles={activeUsers}
        projects={projectOptions}
        defaultUserId={eventDefaultUser}
        defaultDate={eventDefaultDate}
      />

      <CreateCalendarTaskModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        onCreated={(created) => {
          loadCalendar();
          if (created.due_date) {
            setSelectedDate(created.due_date);
          }
        }}
        projects={projectOptions}
        profiles={activeUsers}
        defaultDate={taskDefaultDate}
        defaultProjectId={projectFilter}
        defaultAssigneeId={taskDefaultAssignee}
      />

      <CalendarDailyLogModal
        log={selectedLog}
        author={selectedLog ? profMap.get(selectedLog.user_id) ?? null : null}
        comments={selectedLog ? commentsByLog.get(selectedLog.id) || [] : []}
        profilesMap={profMap}
        onClose={() => setSelectedLog(null)}
        onCommentAdded={() => loadCalendar()}
      />

      <ExportCalendarModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        calendarMode={mode}
        cursor={cursor}
        departments={departmentList}
        projects={projectOptions}
        defaultDepartment={departmentFilter}
        defaultProjectId={projectFilter}
        defaultIncludeCompleted={!hideCompleted}
      />
    </div>
  );
}
