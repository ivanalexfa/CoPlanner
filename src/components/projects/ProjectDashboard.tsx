"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { m, useReducedMotion } from "motion/react";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import CreateProjectModal from "./CreateProjectModal";
import TodayTasksStrip from "@/components/daily-log/TodayTasksStrip";
import {
  calculateProjectProgress,
  IMPORTANCE_META,
  PROJECT_PHASE_META,
  PROJECT_PLATFORM_META,
  PROJECT_STATUS_META,
} from "@/lib/domain";
import { formatShortDate, getInitials, getTodayISO } from "@/lib/utils";
import type {
  Deliverable,
  ImportanceLevel,
  Profile,
  Project,
  ProjectMember,
  ProjectPhase,
  ProjectPlatform,
  ProjectRole,
  ProjectStatus,
  Task,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { recordOrigin } from "@/lib/motion/origin";
import {
  ActiveIndicator,
  GpuProgressBar,
  RollingNumber,
  StaggerItem,
  StaggerList,
  TabPanelSlide,
  TactilePop,
} from "@/lib/motion/primitives";
import { EASE_OUT, REDUCED_FADE, SPRING_LAYOUT } from "@/lib/motion/transitions";

interface EnrichedProject extends Project {
  members: ProjectMember[];
  tasks: Pick<Task, "id" | "project_id" | "status">[];
  deliverables: Pick<Deliverable, "id" | "project_id" | "status" | "target_date">[];
  progress: number;
}

// Caché ligero stale-while-revalidate en memoria para evitar pantalla de carga al volver al Dashboard
let cachedProjects: EnrichedProject[] | null = null;
const VIEW_MODE_KEY = "coplanner.projects.viewMode";

export default function ProjectDashboard({ adminMode }: { adminMode: boolean }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const toast = useToast();
  const { isAdmin, profiles } = useWorkspace();
  const canManage = adminMode && isAdmin;

  const tableWrapRef = useRef<HTMLDivElement>(null);
  const [tableHighlight, setTableHighlight] = useState<{
    id: string;
    top: number;
    height: number;
    visible: boolean;
  } | null>(null);

  const updateTableHighlight = useCallback(
    (id: string, rowEl: HTMLTableRowElement | null) => {
      const wrap = tableWrapRef.current;
      if (!wrap || !rowEl) return;
      const wrapRect = wrap.getBoundingClientRect();
      const rowRect = rowEl.getBoundingClientRect();
      setTableHighlight({
        id,
        top: Math.round(rowRect.top - wrapRect.top),
        height: Math.round(rowRect.height),
        visible: true,
      });
    },
    []
  );

  const hideTableHighlight = useCallback(() => {
    setTableHighlight((prev) => (prev ? { ...prev, visible: false } : null));
  }, []);

  const [projects, setProjects] = useState<EnrichedProject[]>(() => cachedProjects ?? []);
  const [loading, setLoading] = useState(() => cachedProjects === null);
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_KEY);
      if (saved === "cards" || saved === "table") {
        setViewMode(saved);
      }
    } catch {
      /* sin localStorage se conserva la vista por defecto */
    }
  }, []);

  const changeViewMode = useCallback((next: "cards" | "table") => {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_KEY, next);
    } catch {
      /* sin localStorage no persiste */
    }
  }, []);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [phaseFilter, setPhaseFilter] = useState<string>("");
  const [platformFilter, setPlatformFilter] = useState<string>("");
  const [impFilter, setImpFilter] = useState<string>("");
  const [userFilter, setUserFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    if (!cachedProjects) setLoading(true);
    try {
      const data = await apiFetch<{
        projects: Project[];
        members: ProjectMember[];
        roles: ProjectRole[];
        tasks: Pick<Task, "id" | "project_id" | "status">[];
        deliverables: Pick<Deliverable, "id" | "project_id" | "status" | "target_date">[];
      }>("/api/projects");

      const roleMap = new Map(data.roles.map((r) => [r.id, r]));
      const profMap = new Map(profiles.map((p) => [p.id, p as Profile]));

      const enriched: EnrichedProject[] = data.projects.map((p) => {
        const members = data.members
          .filter((m) => m.project_id === p.id)
          .map((m) => ({
            ...m,
            profile: profMap.get(m.user_id),
            role: m.role_id ? roleMap.get(m.role_id) ?? null : null,
          }));
        const tasks = data.tasks.filter((t) => t.project_id === p.id);
        const deliverables = data.deliverables.filter((d) => d.project_id === p.id);
        return {
          ...p,
          members,
          tasks,
          deliverables,
          progress: calculateProjectProgress(tasks, deliverables),
        };
      });

      cachedProjects = enriched;
      setProjects(enriched);
    } catch (err) {
      toast.error("Error al cargar proyectos", (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [profiles, toast]);

  useEffect(() => {
    loadDashboard();
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "projects" || event.channel === "project") {
        loadDashboard();
      }
    });
    return () => unsub();
  }, [loadDashboard]);

  const handleStatusChange = async (projectId: string, status: ProjectStatus) => {
    try {
      await apiFetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, status } : p)));
      toast.success("Estado actualizado", PROJECT_STATUS_META[status].label);
    } catch (err) {
      toast.error("No se pudo cambiar el estado", (err as Error).message);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (phaseFilter && (p.phase || "diseno") !== phaseFilter) return false;
      if (platformFilter && (p.platform || "revit") !== platformFilter) return false;
      if (impFilter && p.importance !== impFilter) return false;
      if (userFilter && !p.members.some((m) => m.user_id === userFilter)) return false;
      if (
        q &&
        !`${p.title} ${p.description} ${p.client_name || ""} ${p.activity || ""} ${p.status_note || ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [projects, statusFilter, phaseFilter, platformFilter, impFilter, userFilter, search]);

  useEffect(() => {
    setTableHighlight(null);
  }, [viewMode, filtered.length]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      statusFilter ||
      phaseFilter ||
      platformFilter ||
      impFilter ||
      userFilter
  );

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("");
    setPhaseFilter("");
    setPlatformFilter("");
    setImpFilter("");
    setUserFilter("");
  };

  const today = getTodayISO();
  const kpis = useMemo(() => {
    const total = projects.length;
    const active = projects.filter((p) => p.status === "en_progreso").length;
    const completed = projects.filter((p) => p.status === "completado").length;
    const dueToday = projects.reduce(
      (acc, p) => acc + p.deliverables.filter((d) => d.target_date === today).length,
      0
    );
    return { total, active, completed, dueToday };
  }, [projects, today]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header ejecutivo */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-neutral-200 dark:border-[#263D37] pb-6">
        <div className="space-y-2">
          <div className="kicker-line">
            <span className="w-2 h-[2px] bg-[#0F5C4D]" />
            {canManage ? "Panel de Administración" : "Espacio de Equipo"}
          </div>
          <h1 className="text-3xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white leading-tight">
            {canManage ? "Dashboard de Proyectos" : "Mis Proyectos"}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {canManage
              ? "Visibilidad ejecutiva de todos los proyectos, equipo asignado, roles, avance y acceso a bitácoras."
              : "Proyectos en los que participas con tus tareas, entregables diarios y documentación."}
          </p>
        </div>

        {adminMode && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canManage && (
              <Link href="/admin/calendario" className="btn-secondary">
                <AppIcon name="calendar_month" size={16} />
                Calendario
              </Link>
            )}
            <Link href="/mi-dia" className="btn-secondary">
              <AppIcon name="today" size={16} />
              Ir a Mi Día
            </Link>
            {canManage && (
              <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
                <AppIcon name="add" size={16} />
                Nuevo proyecto
              </button>
            )}
          </div>
        )}
      </header>

      {!adminMode && <TodayTasksStrip />}

      {/* KPIs ejecutivos — tira continua compacta */}
      <section className="border-y border-neutral-200/80 dark:border-[#263D37] bg-white dark:bg-[#14211E] py-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200/80 dark:divide-[#263D37] gap-y-4 lg:gap-y-0">
          {[
            { label: "Total proyectos", value: kpis.total, accent: "text-neutral-950 dark:text-white" },
            {
              label: "En progreso",
              value: kpis.active,
              accent:
                kpis.active > 0
                  ? "text-[#334155] dark:text-slate-200"
                  : "text-neutral-400 dark:text-neutral-500",
            },
            {
              label: "Completados",
              value: kpis.completed,
              accent:
                kpis.completed > 0
                  ? "text-[#0F5C4D] dark:text-emerald-400"
                  : "text-neutral-400 dark:text-neutral-500",
            },
            {
              label: "Entregables hoy",
              value: kpis.dueToday,
              accent:
                kpis.dueToday > 0
                  ? "text-amber-700 dark:text-amber-400"
                  : "text-neutral-400 dark:text-neutral-500",
            },
          ].map((k, idx) => (
            <div key={k.label} className={`px-4 sm:px-6 ${idx >= 2 ? "pt-3 lg:pt-0" : ""}`}>
              <span className={`block text-2xl sm:text-3xl font-light tracking-tight font-mono-tech tabular-nums ${k.accent}`}>
                <RollingNumber value={k.value} from={0} />
              </span>
              <p className="text-[11px] uppercase tracking-wider text-neutral-500 dark:text-neutral-400 font-medium mt-0.5 font-mono-tech">
                {k.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Filtros y conmutador de vista */}
      <section className="flex flex-col lg:flex-row lg:items-end gap-3 bg-white dark:bg-[#14211E] border border-neutral-200 dark:border-[#263D37] p-3">
        <div className="flex items-end gap-2 flex-1 min-w-0">
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${canManage ? "lg:grid-cols-[minmax(195px,1.65fr)_repeat(5,minmax(0,1fr))]" : "lg:grid-cols-[minmax(195px,1.65fr)_repeat(4,minmax(0,1fr))]"} gap-3 flex-1 min-w-0`}>
          <div className="min-w-0">
            <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400 mb-1">
              Búsqueda
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Proyecto, cliente, actividad…"
              className="w-full h-8 bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-0 px-2.5 focus:ring-1 focus:ring-[#0F5C4D]"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400 mb-1">
              Fase
            </label>
            <select
              value={phaseFilter}
              onChange={(e) => setPhaseFilter(e.target.value)}
              className="w-full h-8 bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
            >
              <option value="">Todas</option>
              {Object.entries(PROJECT_PHASE_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400 mb-1">
              Plataforma
            </label>
            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="w-full h-8 bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
            >
              <option value="">Todas</option>
              {Object.entries(PROJECT_PLATFORM_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400 mb-1">
              Estado
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-8 bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
            >
              <option value="">Todos</option>
              {Object.entries(PROJECT_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400 mb-1">
              Importancia
            </label>
            <select
              value={impFilter}
              onChange={(e) => setImpFilter(e.target.value)}
              className="w-full h-8 bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
            >
              <option value="">Todas</option>
              {Object.entries(IMPORTANCE_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          {canManage && (
            <div className="min-w-0">
              <label className="block text-[10px] uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400 mb-1">
                Usuario
              </label>
              <select
                value={userFilter}
                onChange={(e) => setUserFilter(e.target.value)}
                className="w-full h-8 bg-neutral-50 dark:bg-[#0E1715] border-0 text-xs font-medium text-neutral-800 dark:text-neutral-100 py-0 pl-2.5 pr-8 focus:ring-1 focus:ring-[#0F5C4D] cursor-pointer"
              >
                <option value="">Todos</option>
                {profiles.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name || u.email}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

          <button
            type="button"
            onClick={clearFilters}
            disabled={!hasActiveFilters}
            title={hasActiveFilters ? "Limpiar filtros" : "Sin filtros activos"}
            aria-label="Limpiar filtros"
            className={`w-8 h-8 max-md:w-10 max-md:h-10 inline-flex items-center justify-center shrink-0 border transition-[background-color,border-color,color] duration-150 ${
              hasActiveFilters
                ? "border-[#0F5C4D]/35 dark:border-emerald-400/40 bg-[#0F5C4D]/[0.06] dark:bg-emerald-500/10 text-[#0F5C4D] dark:text-emerald-400 hover:bg-[#0F5C4D]/15 dark:hover:bg-emerald-500/20 cursor-pointer"
                : "border-transparent bg-neutral-50 dark:bg-[#0E1715] text-neutral-300 dark:text-neutral-600 cursor-default"
            }`}
          >
            <TactilePop active={hasActiveFilters}>
              <AppIcon name="filter_alt_off" size={16} />
            </TactilePop>
          </button>
        </div>

        <div className="hidden lg:block w-px self-stretch bg-neutral-200/80 dark:bg-[#263D37] shrink-0" aria-hidden="true" />

        <div className="shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-neutral-200/80 dark:border-[#263D37]">
          <span className="block text-left text-[10px] uppercase tracking-widest font-mono-tech text-neutral-500 dark:text-neutral-400 mb-1">
            Vista
          </span>
          <div className="inline-grid grid-cols-2 bg-neutral-50 dark:bg-[#0E1715] p-0.5 shrink-0 h-8 max-md:h-10">
            <button
              type="button"
              onClick={() => changeViewMode("cards")}
              className={`relative isolate h-full px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-[color] duration-150 ${
                viewMode === "cards"
                  ? "text-neutral-950 dark:text-white font-semibold"
                  : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              {viewMode === "cards" && (
                <ActiveIndicator id="dashboard-view-mode" variant="fill" />
              )}
              <AppIcon name="grid_view" size={15} />
              Tarjetas
            </button>
            <button
              type="button"
              onClick={() => changeViewMode("table")}
              className={`relative isolate h-full px-3 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-[color] duration-150 ${
                viewMode === "table"
                  ? "text-neutral-950 dark:text-white font-semibold"
                  : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              {viewMode === "table" && (
                <ActiveIndicator id="dashboard-view-mode" variant="fill" />
              )}
              <AppIcon name="table_rows" size={15} />
              Tabla
            </button>
          </div>
        </div>
      </section>

      {/* Contenido principal */}
      {loading ? (
        <div className="card-flat p-12 text-center text-xs font-mono-tech uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
          Cargando proyectos…
        </div>
      ) : filtered.length === 0 ? (
        projects.length > 0 && hasActiveFilters ? (
          <div className="card-flat p-12 text-center space-y-3">
            <AppIcon name="filter_list_off" size={40} className="text-neutral-300 dark:text-neutral-600" />
            <p className="text-sm font-semibold text-neutral-900 dark:text-white">
              Ningún proyecto coincide con los filtros
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Ajusta los criterios o limpia los filtros activos para ver los {projects.length}{" "}
              {projects.length === 1 ? "proyecto disponible" : "proyectos disponibles"}.
            </p>
            <button type="button" onClick={clearFilters} className="btn-secondary mt-2">
              Limpiar filtros
            </button>
          </div>
        ) : (
          <div className="card-flat p-12 text-center space-y-3">
            <AppIcon name="folder_open" size={40} className="text-neutral-300 dark:text-neutral-600" />
            <p className="text-sm font-semibold text-neutral-900 dark:text-white">
              No hay proyectos para mostrar
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {canManage
                ? "Crea tu primer proyecto para empezar a asignar tareas, roles y seguimiento diario."
                : "Cuando un administrador te asigne a un proyecto, aparecerá aquí."}
            </p>
            {canManage && (
              <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary mt-2">
                Crear primer proyecto
              </button>
            )}
          </div>
        )
      ) : (
        <TabPanelSlide
          panelKey={viewMode}
          direction={viewMode === "cards" ? -1 : 1}
        >
          {viewMode === "cards" ? (
        <StaggerList className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((p, idx) => {
            const st = PROJECT_STATUS_META[p.status];
            const imp = IMPORTANCE_META[p.importance as ImportanceLevel];
            const phaseMeta = PROJECT_PHASE_META[(p.phase || "diseno") as ProjectPhase];
            const platMeta = PROJECT_PLATFORM_META[(p.platform || "revit") as ProjectPlatform];
            return (
              <StaggerItem key={p.id} index={idx} className="flex">
              <article
                data-press="card"
                className="cp-card-lift relative w-full cursor-pointer card-flat p-5 flex flex-col justify-between gap-4 pointer-fine:hover:border-neutral-900 dark:pointer-fine:hover:border-emerald-400 focus-within:border-[#0F5C4D] dark:focus-within:border-emerald-400 transition-[border-color] duration-150 group"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 border text-[10px] font-mono-tech uppercase tracking-wider ${st.badgeClass}`}>
                      <span className={`w-1.5 h-1.5 ${st.dotClass}`} />
                      {st.label}
                    </span>
                    <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-none border text-[10px] font-mono-tech uppercase tracking-wider font-semibold ${imp.badgeClass}`}>
                      <AppIcon name={imp.icon} size={12} />
                      {imp.label}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <Link
                      href={`/proyectos/${p.id}`}
                      data-no-press
                      onClick={(e) =>
                        recordOrigin(
                          e.currentTarget.closest("article"),
                          `/proyectos/${p.id}`
                        )
                      }
                      className="block text-base font-bold text-neutral-950 dark:text-white pointer-fine:group-hover:text-[#0F5C4D] dark:pointer-fine:group-hover:text-emerald-400 transition-[color] duration-150 line-clamp-2 focus:outline-none after:content-[''] after:absolute after:inset-0 after:z-0"
                    >
                      {p.title}
                    </Link>
                    <p className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400 truncate">
                      {[p.client_name, phaseMeta.label, platMeta.label].filter(Boolean).join(" · ")}
                    </p>
                    {p.activity && (
                      <p className="text-[11px] text-neutral-600 dark:text-neutral-300 truncate">
                        {p.activity}
                      </p>
                    )}
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2 min-h-[1.75rem]">
                      {p.status_note || p.description || "Sin descripción"}
                    </p>
                  </div>

                  {/* Progreso */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono-tech">
                      <span className="text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">Progreso</span>
                      <span className="font-semibold text-neutral-900 dark:text-white tabular-nums">
                        <RollingNumber value={p.progress} from={0} />%
                      </span>
                    </div>
                    <GpuProgressBar progress={p.progress} />
                  </div>

                  {/* Equipo y roles */}
                  <div className="space-y-1.5 pt-2 border-t border-neutral-100 dark:border-[#263D37]">
                    <span className="block text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Equipo ({p.members.length})
                    </span>
                    {p.members.length === 0 ? (
                      <p className="text-[11px] text-neutral-500 dark:text-neutral-400">Sin usuarios asignados</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {p.members.slice(0, 4).map((m) => (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-none bg-neutral-50 dark:bg-[#1C2E29] border border-neutral-200 dark:border-[#263D37] text-[11px]"
                          >
                            <span
                              className="w-2 h-2 rounded-none"
                              style={{ backgroundColor: m.role?.color || "#0F5C4D" }}
                            />
                            <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate max-w-[110px]">
                              {m.profile?.full_name || m.profile?.email || "Usuario"}
                            </span>
                            <span className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                              {m.custom_role_label || m.role?.name || "Miembro"}
                            </span>
                          </span>
                        ))}
                        {p.members.length > 4 && (
                          <span className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400 self-center">
                            +{p.members.length - 4} más
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-100 dark:border-[#263D37] flex items-center justify-between gap-2 text-xs">
                  <span className="text-[11px] font-mono-tech text-neutral-500 flex items-center gap-1">
                    <AppIcon name="event" size={14} />
                    {formatShortDate(p.due_date)}
                  </span>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/proyectos/${p.id}?tab=bitacoras`}
                      className="relative z-10 text-[11px] font-medium text-neutral-500 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
                    >
                      Bitácoras
                    </Link>
                    <span
                      aria-hidden="true"
                      className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider text-[11px] text-neutral-900 dark:text-white group-hover:text-[#0F5C4D] dark:group-hover:text-emerald-400"
                    >
                      Abrir
                      <AppIcon name="arrow_forward" size={14} />
                    </span>
                  </div>
                </div>
              </article>
              </StaggerItem>
            );
          })}
        </StaggerList>
      ) : (
        <div className="card-flat overflow-x-auto">
          <div ref={tableWrapRef} className="relative isolate w-full min-w-[820px]">
            {tableHighlight && (
              <m.div
                aria-hidden="true"
                initial={false}
                animate={{
                  y: tableHighlight.top,
                  height: tableHighlight.height,
                  opacity: tableHighlight.visible ? 1 : 0,
                }}
                transition={
                  reduced
                    ? REDUCED_FADE
                    : {
                        y: SPRING_LAYOUT,
                        height: SPRING_LAYOUT,
                        opacity: { duration: 0.14, ease: "easeOut" },
                      }
                }
                className="pointer-events-none absolute inset-x-0 top-0 z-0 bg-[#0F5C4D]/[0.05] dark:bg-emerald-400/[0.07] border-l-2 border-[#0F5C4D] dark:border-emerald-400 shadow-[inset_0_1px_0_rgba(15,92,77,0.08),inset_0_-1px_0_rgba(15,92,77,0.08)] dark:shadow-[inset_0_1px_0_rgba(52,211,153,0.12),inset_0_-1px_0_rgba(52,211,153,0.12)]"
              />
            )}
            <table className="relative z-10 w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-[#1C2E29] border-b border-neutral-200 dark:border-[#263D37] text-[10px] font-mono-tech uppercase tracking-widest text-neutral-500">
                <tr>
                  <th className="pl-4 pr-3 py-2.5">Proyecto / Cliente</th>
                  <th className="px-3 py-2.5">Fase / Plat.</th>
                  <th className="px-3 py-2.5">Estado</th>
                  <th className="px-3 py-2.5">Importancia</th>
                  <th className="px-3 py-2.5">Entrega</th>
                  <th className="px-3 py-2.5">Progreso</th>
                  <th className="px-3 py-2.5">Equipo</th>
                  <th className="pl-3 pr-4 py-2.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody
                onMouseLeave={hideTableHighlight}
                className="divide-y divide-neutral-100 dark:divide-[#263D37]"
              >
                {filtered.map((p, idx) => {
                  const imp = IMPORTANCE_META[p.importance as ImportanceLevel];
                  const phaseMeta = PROJECT_PHASE_META[(p.phase || "diseno") as ProjectPhase];
                  const platMeta = PROJECT_PLATFORM_META[(p.platform || "revit") as ProjectPlatform];
                  const isHovered = Boolean(tableHighlight?.visible && tableHighlight.id === p.id);
                  return (
                    <m.tr
                      key={p.id}
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reduced
                          ? REDUCED_FADE
                          : {
                              duration: 0.2,
                              ease: EASE_OUT,
                              delay: Math.min(idx, 7) * 0.03,
                            }
                      }
                      onMouseEnter={(e) => updateTableHighlight(p.id, e.currentTarget)}
                      onFocus={(e) => updateTableHighlight(p.id, e.currentTarget)}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("a, button, select, input")) return;
                        recordOrigin(e.currentTarget, `/proyectos/${p.id}`);
                        router.push(`/proyectos/${p.id}`);
                      }}
                      className="cursor-pointer"
                    >
                      <td className="pl-4 pr-3 py-2.5 min-w-[200px] max-w-[280px]">
                        {p.client_name && (
                          <span className="text-[10px] font-mono-tech uppercase text-neutral-500 dark:text-neutral-400 block truncate">
                            {p.client_name}
                          </span>
                        )}
                        <Link
                          href={`/proyectos/${p.id}`}
                          onClick={(e) =>
                            recordOrigin(
                              e.currentTarget.closest("tr"),
                              `/proyectos/${p.id}`
                            )
                          }
                          className={`font-semibold transition-[color] duration-150 block truncate ${
                            isHovered
                              ? "text-[#0F5C4D] dark:text-emerald-400"
                              : "text-neutral-950 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400"
                          }`}
                        >
                          {p.title}
                        </Link>
                        <span className="text-[11px] text-neutral-500 block truncate">
                          {p.activity ? `${p.activity} · ` : ""}
                          {p.tasks.length} tareas · {p.deliverables.length} ent.
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-1">
                          <span className={`inline-flex px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase ${phaseMeta.badgeClass}`}>
                            {phaseMeta.label}
                          </span>
                          <span className={`inline-flex px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase ${platMeta.badgeClass}`}>
                            {platMeta.label}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 max-w-[160px]">
                        {canManage ? (
                          <select
                            value={p.status}
                            onChange={(e) =>
                              handleStatusChange(p.id, e.target.value as ProjectStatus)
                            }
                            className="input-field py-1 text-xs w-[130px]"
                          >
                            {Object.entries(PROJECT_STATUS_META).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-flex px-2 py-0.5 rounded-none border text-[10px] font-mono-tech uppercase ${PROJECT_STATUS_META[p.status].badgeClass}`}>
                            {PROJECT_STATUS_META[p.status].label}
                          </span>
                        )}
                        {p.status_note && (
                          <p className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate mt-1" title={p.status_note}>
                            {p.status_note}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-none border text-[10px] font-mono-tech uppercase ${imp.badgeClass}`}>
                          {imp.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tech text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                        {formatShortDate(p.due_date)}
                      </td>
                      <td className="px-3 py-2.5 w-28">
                        <div className="flex items-center gap-1.5">
                          <GpuProgressBar
                            progress={p.progress}
                            className="flex-1 h-1.5 bg-neutral-100 dark:bg-[#1C2E29] rounded-none overflow-hidden"
                          />
                          <span className="font-mono-tech font-semibold tabular-nums text-[11px] w-8 text-right">
                            <RollingNumber value={p.progress} from={0} />%
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {p.members.length === 0 ? (
                          <span className="text-[11px] text-neutral-400">—</span>
                        ) : (
                          <div className="flex items-center -space-x-1">
                            {p.members.slice(0, 4).map((m) => (
                              <span
                                key={m.id}
                                title={`${m.profile?.full_name || m.profile?.email || "Usuario"} · ${m.custom_role_label || m.role?.name || "Miembro"}`}
                                className="w-6 h-6 rounded-none bg-[#0F5C4D] dark:bg-[#12705E] text-white border border-white dark:border-[#14211E] text-[9px] font-mono-tech font-semibold flex items-center justify-center"
                              >
                                {getInitials(m.profile?.full_name, m.profile?.email)}
                              </span>
                            ))}
                            {p.members.length > 4 && (
                              <span
                                title={`${p.members.length - 4} miembro(s) más`}
                                className="w-6 h-6 rounded-none bg-neutral-200 dark:bg-[#1C2E29] text-neutral-700 dark:text-neutral-200 border border-white dark:border-[#14211E] text-[9px] font-mono-tech font-semibold flex items-center justify-center"
                              >
                                +{p.members.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="pl-3 pr-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/proyectos/${p.id}?tab=bitacoras`}
                            className="text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 font-medium text-[11px]"
                          >
                            Bitácoras
                          </Link>
                          <Link
                            href={`/proyectos/${p.id}`}
                            onClick={(e) =>
                              recordOrigin(
                                e.currentTarget.closest("tr"),
                                `/proyectos/${p.id}`
                              )
                            }
                            className="btn-secondary py-1 px-2 text-[11px]"
                            aria-label={`Abrir ${p.title}`}
                          >
                            Abrir
                          </Link>
                        </div>
                      </td>
                    </m.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
          )}
        </TabPanelSlide>
      )}

      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(proj) => {
          loadDashboard();
          router.push(`/proyectos/${proj.id}`);
        }}
      />
    </div>
  );
}
