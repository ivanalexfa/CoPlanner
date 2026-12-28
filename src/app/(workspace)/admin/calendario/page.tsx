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
import CalendarEventModal from "@/components/calendar/CalendarEventModal";
import CreateCalendarTaskModal from "@/components/calendar/CreateCalendarTaskModal";
import {
  CALENDAR_EVENT_META,
  DEPARTMENT_PRESETS,
  IMPORTANCE_META,
  PROJECT_PHASE_META,
  PROJECT_PLATFORM_META,
  PROJECT_STATUS_META,
  TASK_STATUS_META,
} from "@/lib/domain";
import { formatShortDate, getInitials, getTodayISO } from "@/lib/utils";
import type {
  CalendarEvent,
  DeliverableStatus,
  ImportanceLevel,
  Profile,
  ProjectPhase,
  ProjectPlatform,
  ProjectStatus,
  TaskStatus,
} from "@/types/database";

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
  const { profiles, projects: workspaceProjects } = useWorkspace();
  const toast = useToast();
  const todayISO = useMemo(() => getTodayISO(), []);
  const in14DaysISO = useMemo(() => format(addDays(new Date(), 14), "yyyy-MM-dd"), []);

  const [mode, setMode] = useState<CalendarMode>("monthly");
  const [cursor, setCursor] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(todayISO);

  const [projects, setProjects] = useState<CalendarProject[]>([]);
  const [projectMembers, setProjectMembers] = useState<{ project_id: string; user_id: string }[]>([]);
  const [tasks, setTasks] = useState<CalendarTask[]>([]);
  const [taskAssignees, setTaskAssignees] = useState<{ task_id: string; user_id: string }[]>([]);
  const [deliverables, setDeliverables] = useState<CalendarDeliverable[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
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

  const loadCalendar = useCallback(async () => {
    try {
      const data = await apiFetch<{
        projects: CalendarProject[];
        projectMembers: { project_id: string; user_id: string }[];
        tasks: CalendarTask[];
        taskAssignees: { task_id: string; user_id: string }[];
        deliverables: CalendarDeliverable[];
        events: CalendarEvent[];
      }>("/api/admin/calendar");
      setProjects(data.projects || []);
      setProjectMembers(data.projectMembers || []);
      setTasks(data.tasks || []);
      setTaskAssignees(data.taskAssignees || []);
      setDeliverables(data.deliverables || []);
      setEvents(data.events || []);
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
    if (!confirm(`¿Eliminar el evento "${ev.title}"?`)) return;
    try {
      await apiFetch(`/api/admin/calendar/events/${ev.id}`, { method: "DELETE" });
      setEvents((prev) => prev.filter((item) => item.id !== ev.id));
      toast.success("Evento eliminado", ev.title);
    } catch (err) {
      toast.error("No se pudo eliminar", (err as Error).message);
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
          title: t.title,
          projectId: t.project_id,
          projectTitle: t.project_title,
          clientName: t.project_client || "",
          date: t.due_date,
          importance: t.importance,
          statusLabel: st.label,
          statusClass: st.badgeClass,
          completed: t.status === "completada",
          href: `/proyectos/${t.project_id}/tareas/${t.id}`,
          assignees: assigneesByTask.get(t.id) || [],
          reviewer: t.reviewer_id ? profMap.get(t.reviewer_id) ?? null : null,
          observations: t.observations || "",
        });
      }
    }

    return out;
  }, [typeFilter, filteredProjects, filteredTasks, assigneesByTask, profMap]);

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
    const overdue =
      projects.filter(
        (p) =>
          p.due_date &&
          p.due_date < todayISO &&
          p.status !== "completado" &&
          p.status !== "cancelado"
      ).length +
      tasks.filter(
        (t) => t.due_date && t.due_date < todayISO && t.status !== "completada"
      ).length;

    return { projCount, tasksInPeriod, eventsCount, overdue };
  }, [mode, weekStartISO, weekEndISO, monthPrefix, cursor, projects, tasks, events, todayISO]);

  const selectedDayEntries = entriesByDate.get(selectedDate) || [];

  const upcomingPriority = useMemo(() => {
    const list: {
      id: string;
      kind: "project" | "task";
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
      if (t.importance !== "alta" && t.importance !== "critica") return;
      if (t.due_date <= in14DaysISO) {
        list.push({
          id: `up-t-${t.id}`,
          kind: "task",
          title: t.title,
          subtitle: t.project_title,
          dueDate: t.due_date,
          importance: t.importance,
          href: `/proyectos/${t.project_id}/tareas/${t.id}`,
        });
      }
    });

    return list.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 10);
  }, [projects, tasks, in14DaysISO]);

  const pillClass = (entry: MonthlyEntry) => {
    if (entry.completed) {
      return "bg-neutral-100 dark:bg-[#1C2E29] text-neutral-400 dark:text-neutral-500 border-neutral-200 dark:border-[#263D37] line-through";
    }
    if (entry.kind === "project") {
      return "bg-[#0F5C4D] text-white border-[#0F5C4D] hover:bg-[#0F5C4D]/90";
    }
    if (entry.importance === "critica") {
      return "bg-[#B91C1C] text-white border-[#B91C1C] hover:bg-[#B91C1C]/90";
    }
    if (entry.importance === "alta") {
      return "bg-amber-50 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700";
    }
    return "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600";
  };

  const jumpToDate = (iso: string) => {
    setSelectedDate(iso);
    setCursor(new Date(`${iso}T00:00:00`));
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-neutral-200 dark:border-[#263D37] pb-6">
        <div className="space-y-2">
          <div className="kicker-line">
            <span className="w-2 h-[2px] bg-[#0F5C4D]" />
            Panel de Administración
          </div>
          <h1 className="text-3xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white leading-tight">
            {mode === "monthly" ? "Tareas y Entregas" : "Calendario de Colaboradores"}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {mode === "monthly"
              ? "Vista mensual enfocada en fechas límite de proyectos y tareas. Selecciona cualquier día para inspeccionarlo o crear tareas."
              : "Programación semanal por área y colaborador, entregas de proyectos, reuniones, visitas técnicas y ausencias."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#14211E] p-0.5">
            <button
              type="button"
              onClick={() => setMode("monthly")}
              className={`px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition ${
                mode === "monthly"
                  ? "bg-neutral-900/[0.09] dark:bg-white/[0.12] text-neutral-950 dark:text-white font-semibold"
                  : "text-neutral-500 hover:bg-neutral-900/[0.04] dark:hover:bg-white/[0.05] hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">calendar_month</span>
              Tareas y Entregas
            </button>
            <button
              type="button"
              onClick={() => setMode("weekly")}
              className={`px-3 py-1.5 text-xs font-medium inline-flex items-center gap-1.5 transition ${
                mode === "weekly"
                  ? "bg-neutral-900/[0.09] dark:bg-white/[0.12] text-neutral-950 dark:text-white font-semibold"
                  : "text-neutral-500 hover:bg-neutral-900/[0.04] dark:hover:bg-white/[0.05] hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              <span className="material-symbols-outlined text-[15px]">view_week</span>
              Colaboradores
            </button>
          </div>

          {mode === "monthly" ? (
            <button
              type="button"
              onClick={() => openNewTask(selectedDate)}
              className="btn-primary"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              Nueva tarea
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openNewTask(selectedDate)}
                className="btn-secondary"
              >
                <span className="material-symbols-outlined text-[16px]">task_alt</span>
                Nueva tarea
              </button>
              <button
                type="button"
                onClick={() => openQuickEvent("", selectedDate)}
                className="btn-primary"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
                Evento / Ausencia
              </button>
            </>
          )}
        </div>
      </header>

      {/* KPIs del periodo activo */}
      <section className="border-y border-neutral-200/80 dark:border-[#263D37] bg-white dark:bg-[#14211E] py-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200/80 dark:divide-[#263D37] gap-y-4 lg:gap-y-0">
          {(mode === "monthly"
            ? [
                {
                  label: "Proyectos este mes",
                  value: kpis.projCount,
                  accent: "text-[#0F5C4D] dark:text-emerald-400",
                },
                {
                  label: "Tareas este mes",
                  value: kpis.tasksInPeriod,
                  accent: "text-amber-700 dark:text-amber-400",
                },
                {
                  label: "Total entregas del mes",
                  value: kpis.projCount + kpis.tasksInPeriod,
                  accent: "text-neutral-950 dark:text-white",
                },
                {
                  label: "Vencidas sin completar",
                  value: kpis.overdue,
                  accent: "text-[#B91C1C]",
                },
              ]
            : [
                {
                  label: "Proyectos en semana",
                  value: kpis.projCount,
                  accent: "text-[#0F5C4D] dark:text-emerald-400",
                },
                {
                  label: "Tareas en semana",
                  value: kpis.tasksInPeriod,
                  accent: "text-amber-700 dark:text-amber-400",
                },
                {
                  label: "Eventos / Ausencias",
                  value: kpis.eventsCount,
                  accent: "text-neutral-950 dark:text-white",
                },
                {
                  label: "Vencidas sin completar",
                  value: kpis.overdue,
                  accent: "text-[#B91C1C]",
                },
              ]
          ).map((k, idx) => (
            <div key={k.label} className={`px-4 sm:px-6 ${idx >= 2 ? "pt-3 lg:pt-0" : ""}`}>
              <span
                className={`block text-3xl font-light tracking-tight font-mono-tech tabular-nums ${k.accent}`}
              >
                {k.value}
              </span>
              <p className="text-xs uppercase tracking-wider text-neutral-400 font-medium mt-1 font-mono-tech">
                {k.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Barra editorial de filtros */}
      <section className="bg-white dark:bg-[#14211E] p-3 border border-neutral-200 dark:border-[#263D37] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        {mode === "monthly" ? (
          <div>
            <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-400 mb-1">
              Tipo
            </label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "all" | "project" | "task")}
              className="w-full bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-1.5 px-2 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
            >
              <option value="all">Todos (Proyectos y Tareas)</option>
              <option value="project">Solo proyectos</option>
              <option value="task">Solo tareas</option>
            </select>
          </div>
        ) : (
          <div>
            <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-400 mb-1">
              Área
            </label>
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="w-full bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-1.5 px-2 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
            >
              <option value="">Todas las áreas</option>
              {departmentList.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-400 mb-1">
            Importancia (tareas)
          </label>
          <select
            value={importanceFilter}
            onChange={(e) =>
              setImportanceFilter(e.target.value as "all" | "high_critical" | "critical")
            }
            className="w-full bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-1.5 px-2 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
          >
            <option value="all">Todas</option>
            <option value="high_critical">Alta y Crítica</option>
            <option value="critical">Solo Crítica</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-400 mb-1">
            Proyecto
          </label>
          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="w-full bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-1.5 px-2 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
          >
            <option value="">Todos los proyectos</option>
            {projectOptions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-200 py-1.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={hideCompleted}
            onChange={(e) => setHideCompleted(e.target.checked)}
            className="rounded-none border-neutral-300 text-[#0F5C4D] focus:ring-[#0F5C4D]"
          />
          Ocultar completados
        </label>

        <div className="flex justify-start lg:justify-end">
          <Link href="/admin/dashboard" className="btn-ghost text-xs py-1.5">
            <span className="material-symbols-outlined text-[15px]">arrow_back</span>
            Dashboard
          </Link>
        </div>
      </section>

      {loading ? (
        <div className="card-flat p-12 text-center text-xs font-mono-tech uppercase tracking-widest text-neutral-400">
          Cargando calendario…
        </div>
      ) : mode === "monthly" ? (
        /* =================== VISTA 1: TAREAS Y ENTREGAS (MENSUAL) =================== */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 card-flat overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-neutral-50 dark:bg-[#1C2E29]/40 border-b border-neutral-200 dark:border-[#263D37]">
              <span className="text-sm font-bold uppercase tracking-wider font-mono-tech text-neutral-900 dark:text-white capitalize">
                {format(cursor, "MMMM yyyy", { locale: es })}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCursor((d) => subMonths(d, 1))}
                  className="btn-ghost p-1"
                  aria-label="Mes anterior"
                >
                  <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCursor(now);
                    setSelectedDate(todayISO);
                  }}
                  className="btn-secondary py-1 px-2.5 text-[10px] font-mono-tech uppercase"
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => setCursor((d) => addMonths(d, 1))}
                  className="btn-ghost p-1"
                  aria-label="Mes siguiente"
                >
                  <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/60 dark:bg-[#0E1715]/40">
              {WEEKDAYS.map((wd) => (
                <div
                  key={wd}
                  className="px-2 py-2 text-[10px] font-mono-tech uppercase tracking-wider text-neutral-400 text-center"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-neutral-200/70 dark:divide-[#263D37]">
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
                    onClick={() => setSelectedDate(iso)}
                    className={`group/day min-h-[100px] p-1.5 flex flex-col gap-1 cursor-pointer transition ${
                      isSelected
                        ? "bg-[#0F5C4D]/[0.07] dark:bg-[#0F5C4D]/20 ring-1 ring-inset ring-[#0F5C4D]"
                        : inMonth
                          ? "bg-white dark:bg-[#14211E] hover:bg-neutral-50 dark:hover:bg-[#1C2E29]/40"
                          : "bg-neutral-50/60 dark:bg-[#0E1715]/40 hover:bg-neutral-100/70 dark:hover:bg-[#1C2E29]/25"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-[10px] font-mono-tech px-1.5 py-0.5 tabular-nums ${
                          isDayToday
                            ? "bg-[#0F5C4D] text-white font-semibold"
                            : inMonth
                              ? "text-neutral-700 dark:text-neutral-200"
                              : "text-neutral-400"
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
                        className="opacity-0 group-hover/day:opacity-100 w-5 h-5 flex items-center justify-center text-neutral-400 hover:text-[#0F5C4D] hover:bg-[#0F5C4D]/10 transition"
                        title={`Nueva tarea para ${formatShortDate(iso)}`}
                        aria-label={`Nueva tarea para ${iso}`}
                      >
                        <span className="material-symbols-outlined text-[14px]">add</span>
                      </button>
                    </div>

                    <div className="space-y-1 w-full">
                      {shown.map((entry) => (
                        <div
                          key={entry.id}
                          className={`w-full px-1 py-0.5 border text-[10px] font-medium truncate ${pillClass(entry)}`}
                          title={`${entry.kind === "project" ? "Proyecto" : "Tarea"}: ${entry.title}`}
                        >
                          {entry.kind === "project" ? `■ ${entry.title}` : entry.title}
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
            </div>

            <div className="px-4 py-2.5 border-t border-neutral-200 dark:border-[#263D37] bg-neutral-50/60 dark:bg-[#0E1715]/30 flex flex-wrap items-center gap-4 text-[10px] font-mono-tech text-neutral-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#0F5C4D]" />
                Proyecto
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-[#B91C1C]" />
                Tarea crítica
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-amber-200 border border-amber-400" />
                Tarea alta
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-slate-200 border border-slate-400" />
                Media / Baja
              </span>
              <span className="text-neutral-400">
                Pasa el cursor por cualquier día y pulsa + para crear una tarea.
              </span>
            </div>
          </div>

          <aside className="xl:col-span-4 space-y-5">
            {/* Agenda del día seleccionado */}
            <section className="card-flat overflow-hidden">
              <div className="px-4 py-3 border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/70 dark:bg-[#0E1715]/40 flex items-center justify-between gap-2">
                <div>
                  <span className="block text-[10px] font-mono-tech uppercase tracking-widest text-neutral-400">
                    Agenda del día
                  </span>
                  <h2 className="text-sm font-bold text-neutral-950 dark:text-white mt-0.5">
                    {formatShortDate(selectedDate)}
                    {selectedDate === todayISO && (
                      <span className="ml-2 text-[10px] font-mono-tech uppercase text-[#0F5C4D] dark:text-emerald-400">
                        Hoy
                      </span>
                    )}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => openNewTask(selectedDate)}
                  className="btn-secondary py-1 px-2 text-[10px]"
                >
                  + Nueva tarea
                </button>
              </div>

              {selectedDayEntries.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-neutral-500">
                    Sin proyectos ni tareas con entrega para esta fecha.
                  </p>
                  <button
                    type="button"
                    onClick={() => openNewTask(selectedDate)}
                    className="text-[11px] font-mono-tech uppercase tracking-wider text-[#0F5C4D] dark:text-emerald-400 hover:underline font-semibold"
                  >
                    + Definir tarea para este día
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-neutral-100 dark:divide-[#263D37]">
                  {selectedDayEntries.map((entry) => {
                    const imp = IMPORTANCE_META[entry.importance];
                    const isOverdue = entry.date < todayISO && !entry.completed;
                    return (
                      <div key={entry.id} className="p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${
                              entry.kind === "project"
                                ? "bg-[#0F5C4D]/10 text-[#0F5C4D] border-[#0F5C4D]/30 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700"
                                : "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600"
                            }`}
                          >
                            {entry.kind === "project" ? "Proyecto" : "Tarea"}
                          </span>
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${imp.badgeClass}`}
                          >
                            {imp.label}
                          </span>
                          <span
                            className={`inline-flex px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase ${entry.statusClass}`}
                          >
                            {entry.statusLabel}
                          </span>
                          {entry.phase && (
                            <span
                              className={`inline-flex px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase ${PROJECT_PHASE_META[entry.phase].badgeClass}`}
                            >
                              {PROJECT_PHASE_META[entry.phase].label}
                            </span>
                          )}
                          {entry.platform && (
                            <span
                              className={`inline-flex px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase ${PROJECT_PLATFORM_META[entry.platform].badgeClass}`}
                            >
                              {PROJECT_PLATFORM_META[entry.platform].label}
                            </span>
                          )}
                          {isOverdue && (
                            <span className="inline-flex px-1.5 py-0.5 border border-[#B91C1C] bg-[#B91C1C]/10 text-[#B91C1C] text-[10px] font-mono-tech uppercase font-semibold">
                              Vencida
                            </span>
                          )}
                        </div>

                        <div>
                          <Link
                            href={entry.href}
                            className="text-xs font-bold text-neutral-950 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400"
                          >
                            {entry.title}
                          </Link>
                          <p className="text-[11px] font-mono-tech text-neutral-400">
                            {entry.clientName
                              ? `${entry.clientName} · ${entry.projectTitle}`
                              : entry.kind === "project"
                                ? "Entrega de proyecto"
                                : entry.projectTitle}
                          </p>
                          {entry.reviewer && (
                            <p className="text-[10px] font-mono-tech text-[#0F5C4D] dark:text-emerald-400">
                              Revisa: {entry.reviewer.full_name || entry.reviewer.email}
                            </p>
                          )}
                          {entry.observations && (
                            <p className="text-[11px] text-neutral-500 italic mt-0.5">
                              {entry.observations}
                            </p>
                          )}
                        </div>

                        {entry.assignees.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {entry.assignees.map((u) => (
                              <span
                                key={u.id}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-neutral-100 dark:bg-[#1C2E29] text-[10px] font-mono-tech text-neutral-700 dark:text-neutral-200"
                              >
                                <span className="font-semibold text-[#0F5C4D] dark:text-emerald-400">
                                  {getInitials(u.full_name, u.email)}
                                </span>
                                <span className="truncate max-w-[110px]">
                                  {u.full_name || u.email}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Entregas prioritarias */}
            <section className="card-flat overflow-hidden">
              <div className="px-4 py-3 border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/70 dark:bg-[#0E1715]/40">
                <span className="block text-[10px] font-mono-tech uppercase tracking-widest text-neutral-400">
                  Próximos 14 días + vencidas
                </span>
                <h2 className="text-sm font-bold text-neutral-950 dark:text-white mt-0.5">
                  Entregas prioritarias
                </h2>
              </div>

              {upcomingPriority.length === 0 ? (
                <div className="p-6 text-center text-xs text-neutral-500">
                  No hay proyectos ni tareas críticas/altas pendientes en los próximos 14 días.
                </div>
              ) : (
                <div className="divide-y divide-neutral-100 dark:divide-[#263D37]">
                  {upcomingPriority.map((ev) => {
                    const isOverdue = ev.dueDate < todayISO;
                    const imp = IMPORTANCE_META[ev.importance];
                    return (
                      <div
                        key={ev.id}
                        className="px-4 py-2.5 flex items-start justify-between gap-2 hover:bg-neutral-50 dark:hover:bg-[#1C2E29]/30 transition"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex px-1 py-0.5 border text-[9px] font-mono-tech uppercase font-semibold ${imp.badgeClass}`}
                            >
                              {imp.label}
                            </span>
                            <button
                              type="button"
                              onClick={() => jumpToDate(ev.dueDate)}
                              className={`text-[10px] font-mono-tech hover:underline ${
                                isOverdue ? "text-[#B91C1C] font-semibold" : "text-neutral-500"
                              }`}
                            >
                              {isOverdue
                                ? `Vencida · ${formatShortDate(ev.dueDate)}`
                                : formatShortDate(ev.dueDate)}
                            </button>
                          </div>
                          <Link
                            href={ev.href}
                            className="block text-xs font-semibold text-neutral-900 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400 truncate"
                          >
                            {ev.title}
                          </Link>
                          <p className="text-[10px] font-mono-tech text-neutral-400 truncate">
                            {ev.subtitle}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </aside>
        </div>
      ) : (
        /* =================== VISTA 2: CALENDARIO DE COLABORADORES (SEMANAL) =================== */
        <section className="card-flat overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-neutral-50 dark:bg-[#1C2E29]/40 border-b border-neutral-200 dark:border-[#263D37]">
            <span className="text-xs sm:text-sm font-bold uppercase tracking-wider font-mono-tech text-neutral-900 dark:text-white">
              Semana del {format(weekDays[0], "d MMM", { locale: es })} al{" "}
              {format(weekDays[6], "d MMM yyyy", { locale: es })}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCursor((d) => subWeeks(d, 1))}
                className="btn-ghost p-1"
                aria-label="Semana anterior"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_left</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCursor(new Date());
                  setSelectedDate(todayISO);
                }}
                className="btn-secondary py-1 px-2.5 text-[10px] font-mono-tech uppercase"
              >
                Esta semana
              </button>
              <button
                type="button"
                onClick={() => setCursor((d) => addWeeks(d, 1))}
                className="btn-ghost p-1"
                aria-label="Semana siguiente"
              >
                <span className="material-symbols-outlined text-[18px]">chevron_right</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-[#263D37] bg-neutral-50/80 dark:bg-[#0E1715]/60">
                  <th className="sticky left-0 z-20 w-28 min-w-[112px] bg-neutral-50 dark:bg-[#14211E] px-3 py-2.5 border-r border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase tracking-widest text-neutral-500">
                    Área
                  </th>
                  <th className="sticky left-28 z-20 w-44 min-w-[176px] bg-neutral-50 dark:bg-[#14211E] px-3 py-2.5 border-r border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase tracking-widest text-neutral-500">
                    Colaborador
                  </th>
                  {weekDays.map((day) => {
                    const iso = format(day, "yyyy-MM-dd");
                    const isDayToday = iso === todayISO;
                    return (
                      <th
                        key={iso}
                        className={`px-2 py-2 border-r last:border-r-0 border-neutral-200 dark:border-[#263D37] text-center align-middle w-[132px] min-w-[132px] ${
                          isDayToday ? "bg-[#0F5C4D]/10 dark:bg-[#0F5C4D]/25" : ""
                        }`}
                      >
                        <span
                          className={`block text-[10px] font-mono-tech uppercase tracking-wider ${
                            isDayToday
                              ? "text-[#0F5C4D] dark:text-emerald-300 font-bold"
                              : "text-neutral-400"
                          }`}
                        >
                          {format(day, "EEEE", { locale: es })}
                        </span>
                        <span
                          className={`inline-block mt-0.5 text-xs font-mono-tech font-semibold tabular-nums px-1.5 py-0.5 ${
                            isDayToday
                              ? "bg-[#0F5C4D] text-white"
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
                  <tr className="bg-[#0F5C4D]/[0.05] dark:bg-[#0F5C4D]/15">
                    <td className="sticky left-0 z-10 bg-[#eef5f3] dark:bg-[#14211E] px-3 py-2 border-r border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase font-bold text-[#0F5C4D] dark:text-emerald-400">
                      Proyectos
                    </td>
                    <td className="sticky left-28 z-10 bg-[#eef5f3] dark:bg-[#14211E] px-3 py-2 border-r border-neutral-200 dark:border-[#263D37] text-xs font-semibold text-neutral-900 dark:text-white">
                      Entregas de la semana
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
                                className={`block px-1.5 py-1 border text-[10px] leading-tight transition ${
                                  completed
                                    ? "bg-neutral-100 dark:bg-[#1C2E29] border-neutral-200 dark:border-[#263D37] text-neutral-400 line-through"
                                    : "bg-[#0F5C4D] border-[#0F5C4D] text-white hover:bg-[#0F5C4D]/90"
                                }`}
                              >
                                <span className="inline-block text-[8px] font-mono-tech uppercase tracking-wider font-bold opacity-90">
                                  Entrega proyecto
                                </span>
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
                    <td className="sticky left-0 z-10 bg-emerald-50/95 dark:bg-[#14211E] px-3 py-2 border-r border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase font-semibold text-[#0F5C4D] dark:text-emerald-400">
                      General
                    </td>
                    <td className="sticky left-28 z-10 bg-emerald-50/95 dark:bg-[#14211E] px-3 py-2 border-r border-neutral-200 dark:border-[#263D37] text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      Todo el equipo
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
                                className={`group/ev px-1.5 py-1 border text-[10px] flex items-start justify-between gap-1 ${meta.cellClass}`}
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold block leading-tight">
                                    {ev.event_time ? `${ev.event_time} · ` : ""}
                                    {ev.title}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEvent(ev)}
                                  className="opacity-0 group-hover/ev:opacity-100 hover:text-[#B91C1C] shrink-0"
                                  title="Eliminar evento"
                                >
                                  <span className="material-symbols-outlined text-[12px]">close</span>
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
                    <td colSpan={9} className="p-10 text-center text-xs text-neutral-500">
                      No hay colaboradores activos para el área seleccionada.
                    </td>
                  </tr>
                ) : (
                  groupedUsers.map(([dept, deptUsers]) =>
                    deptUsers.map((user, uIdx) => (
                      <tr
                        key={user.id}
                        className="hover:bg-neutral-50/40 dark:hover:bg-[#1C2E29]/20"
                      >
                        {uIdx === 0 && (
                          <td
                            rowSpan={deptUsers.length}
                            className="sticky left-0 z-10 bg-white dark:bg-[#14211E] px-3 py-2.5 border-r border-neutral-200 dark:border-[#263D37] align-top"
                          >
                            <span className="text-[10px] font-mono-tech uppercase tracking-wider font-bold text-[#0F5C4D] dark:text-emerald-400">
                              {dept}
                            </span>
                            <span className="block text-[10px] font-mono-tech text-neutral-400 mt-0.5">
                              {deptUsers.length}{" "}
                              {deptUsers.length === 1 ? "persona" : "personas"}
                            </span>
                          </td>
                        )}

                        <td className="sticky left-28 z-10 bg-white dark:bg-[#14211E] px-3 py-2.5 border-r border-neutral-200 dark:border-[#263D37] align-top">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 bg-[#0F5C4D] text-white text-[10px] font-mono-tech font-semibold flex items-center justify-center shrink-0">
                              {getInitials(user.full_name, user.email)}
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                                {user.full_name || user.email}
                              </p>
                              <p className="text-[10px] font-mono-tech text-neutral-400 truncate">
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
                          const hasAbsence = cellEvents.some(
                            (ev) => CALENDAR_EVENT_META[ev.event_type].isAbsence
                          );

                          return (
                            <td
                              key={`${user.id}-${iso}`}
                              className={`group/cell p-1.5 border-r last:border-r-0 border-neutral-200/70 dark:border-[#263D37] align-top relative min-h-[76px] ${
                                hasAbsence
                                  ? "bg-amber-50/35 dark:bg-amber-950/10"
                                  : isDayToday
                                    ? "bg-[#0F5C4D]/[0.04] dark:bg-[#0F5C4D]/10"
                                    : ""
                              }`}
                            >
                              <div className="space-y-1 min-h-[58px]">
                                {/* Entregas de proyecto asignadas al colaborador */}
                                {cellProjects.map((p) => (
                                  <Link
                                    key={`cp-${p.id}`}
                                    href={`/proyectos/${p.id}`}
                                    className="block px-1.5 py-1 border border-[#0F5C4D] bg-[#0F5C4D]/10 text-neutral-950 dark:text-white text-[10px] leading-tight hover:bg-[#0F5C4D]/20 transition"
                                  >
                                    <span className="inline-block mb-0.5 px-1 bg-[#0F5C4D] text-white text-[8px] font-mono-tech uppercase font-bold">
                                      Proyecto · Entrega
                                    </span>
                                    <span className="font-semibold block break-words">
                                      {p.title}
                                    </span>
                                  </Link>
                                ))}

                                {/* Eventos / Ausencias */}
                                {cellEvents.map((ev) => {
                                  const meta = CALENDAR_EVENT_META[ev.event_type];
                                  return (
                                    <div
                                      key={ev.id}
                                      className={`group/ev px-1.5 py-1 border text-[10px] flex items-start justify-between gap-1 ${meta.cellClass}`}
                                      title={ev.notes || meta.label}
                                    >
                                      <div className="min-w-0">
                                        <span className="font-semibold block leading-tight break-words">
                                          {ev.event_time ? `${ev.event_time} · ` : ""}
                                          {ev.title}
                                        </span>
                                        <span className="text-[9px] uppercase font-mono-tech opacity-80">
                                          {meta.label}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteEvent(ev)}
                                        className="opacity-0 group-hover/ev:opacity-100 hover:text-[#B91C1C] shrink-0"
                                        title="Eliminar evento"
                                      >
                                        <span className="material-symbols-outlined text-[12px]">
                                          close
                                        </span>
                                      </button>
                                    </div>
                                  );
                                })}

                                {/* Tareas asignadas */}
                                {cellTasks.map((t) => {
                                  const isDue = t.due_date === iso;
                                  const isCompleted = t.status === "completada";
                                  const reviewer = t.reviewer_id
                                    ? profMap.get(t.reviewer_id)
                                    : null;
                                  return (
                                    <Link
                                      key={`t-${t.id}`}
                                      href={`/proyectos/${t.project_id}/tareas/${t.id}`}
                                      className={`block px-1.5 py-1 border text-[10px] leading-tight transition hover:border-[#0F5C4D] ${
                                        isCompleted
                                          ? "bg-neutral-100 dark:bg-[#1C2E29] border-neutral-200 dark:border-[#263D37] text-neutral-400 line-through"
                                          : isDue
                                            ? t.importance === "critica"
                                              ? "bg-[#B91C1C]/10 border-[#B91C1C] text-neutral-900 dark:text-white"
                                              : "bg-[#0F5C4D]/10 border-[#0F5C4D] text-neutral-900 dark:text-white"
                                            : "bg-white dark:bg-[#1C2E29]/60 border-neutral-200 dark:border-[#263D37] text-neutral-800 dark:text-neutral-200"
                                      }`}
                                      title={t.observations || t.title}
                                    >
                                      {isDue && !isCompleted && (
                                        <span
                                          className={`inline-block mb-0.5 px-1 py-0 text-[9px] font-mono-tech uppercase font-bold ${
                                            t.importance === "critica"
                                              ? "bg-[#B91C1C] text-white"
                                              : "bg-[#0F5C4D] text-white"
                                          }`}
                                        >
                                          Entrega
                                        </span>
                                      )}
                                      <span className="font-semibold block break-words">
                                        {t.title}
                                      </span>
                                      <span className="text-[9px] font-mono-tech text-neutral-500 dark:text-neutral-400 block truncate">
                                        {t.project_title}
                                      </span>
                                      {reviewer && (
                                        <span className="text-[9px] font-mono-tech text-[#0F5C4D] dark:text-emerald-400 block truncate">
                                          &lt;{reviewer.full_name || reviewer.email}&gt;
                                        </span>
                                      )}
                                    </Link>
                                  );
                                })}

                                {/* Entregables diarios */}
                                {cellDelivs.map((d) => (
                                  <Link
                                    key={`d-${d.id}`}
                                    href={`/proyectos/${d.project_id}/tareas/${d.task_id}`}
                                    className={`block px-1.5 py-0.5 border text-[10px] truncate transition hover:border-[#10B981] ${
                                      d.status === "cumplido"
                                        ? "bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 line-through"
                                        : "bg-slate-50 dark:bg-[#0E1715]/60 border-slate-300 dark:border-slate-700 text-neutral-700 dark:text-neutral-200"
                                    }`}
                                    title={`Entregable: ${d.title}`}
                                  >
                                    • {d.title}
                                  </Link>
                                ))}
                              </div>

                              <div className="opacity-0 group-hover/cell:opacity-100 mt-1 grid grid-cols-2 gap-1 transition">
                                <button
                                  type="button"
                                  onClick={() => openNewTask(iso, user.id)}
                                  className="py-0.5 border border-dashed border-neutral-300 dark:border-[#263D37] text-[9px] font-mono-tech text-neutral-500 hover:text-[#0F5C4D] hover:border-[#0F5C4D]"
                                  title="Asignar nueva tarea"
                                >
                                  + Tarea
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openQuickEvent(user.id, iso)}
                                  className="py-0.5 border border-dashed border-neutral-300 dark:border-[#263D37] text-[9px] font-mono-tech text-neutral-500 hover:text-[#0F5C4D] hover:border-[#0F5C4D]"
                                  title="Agendar evento o ausencia"
                                >
                                  + Evento
                                </button>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-neutral-200 dark:border-[#263D37] bg-neutral-50/60 dark:bg-[#0E1715]/30 flex flex-wrap items-center gap-4 text-[10px] font-mono-tech text-neutral-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1 bg-[#0F5C4D] text-white text-[9px] uppercase">Proyecto</span>
              Entrega de proyecto
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1 bg-[#0F5C4D] text-white text-[9px] uppercase">Entrega</span>
              Día límite de tarea
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-violet-100 border border-violet-300" />
              Reunión
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-sky-100 border border-sky-300" />
              Visita técnica
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-amber-100 border border-amber-300" />
              Vacaciones / Ausencia
            </span>
          </div>
        </section>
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
    </div>
  );
}
