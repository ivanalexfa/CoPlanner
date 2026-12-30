"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import BlockEditor from "@/components/editor/BlockEditor";
import ExtraDailyLogModal from "@/components/daily-log/ExtraDailyLogModal";
import ProjectKanbanBoard from "@/components/projects/ProjectKanbanBoard";
import {
  BLOCKER_CATEGORY_LABEL,
  calculateProjectProgress,
  computeTaskMovePosition,
  DEFAULT_NEW_TASK_STATUS,
  getMinDueDate,
  IMPORTANCE_META,
  isItemOverdue,
  OUTCOME_META,
  PROJECT_PHASE_META,
  PROJECT_PLATFORM_META,
  PROJECT_STATUS_META,
  TASK_STATUS_META,
  validateScheduleDates,
} from "@/lib/domain";
import { formatDateTime, formatShortDate, getInitials, getTodayISO, safeUrl } from "@/lib/utils";
import type {
  DailyLog,
  DailyLogComment,
  Deliverable,
  ImportanceLevel,
  PageRecord,
  Profile,
  Project,
  ProjectMember,
  ProjectPhase,
  ProjectPlatform,
  ProjectRole,
  ProjectStatus,
  Task,
  TaskAssignee,
  TaskStatus,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import {
  ActiveIndicator,
  CollapseSection,
  GpuProgressBar,
  RollingNumber,
  TabPanelSlide,
  TactilePop,
} from "@/lib/motion/primitives";

type TabKey = "documento" | "tareas" | "kanban" | "bitacoras" | "equipo";
const TAB_ORDER: readonly TabKey[] = [
  "documento",
  "tareas",
  "kanban",
  "bitacoras",
  "equipo",
];

export default function ProjectDetailPage() {
  const params = useParams<{ projectId: string }>();
  const projectId = params.projectId;
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const {
    profile,
    isAdmin,
    profiles,
    projects,
    pages,
    upsertPageLocal,
    refreshWorkspace,
    replaceCurrentRoute,
  } = useWorkspace();

  const initialTab = (searchParams.get("tab") as TabKey) || "documento";
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [tabDirection, setTabDirection] = useState(0);

  const changeTab = useCallback(
    (nextTab: TabKey) => {
      setTabDirection(TAB_ORDER.indexOf(nextTab) >= TAB_ORDER.indexOf(tab) ? 1 : -1);
      setTab(nextTab);
      const nextUrl =
        nextTab === "documento"
          ? `/proyectos/${projectId}`
          : `/proyectos/${projectId}?tab=${nextTab}`;
      replaceCurrentRoute(nextUrl);
    },
    [projectId, replaceCurrentRoute, tab]
  );

  const [project, setProject] = useState<Project | null>(null);
  const [projectPage, setProjectPage] = useState<PageRecord | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [roles, setRoles] = useState<ProjectRole[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskAssignees, setTaskAssignees] = useState<TaskAssignee[]>([]);
  const [deliverables, setDeliverables] = useState<Deliverable[]>([]);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [reportedTaskIds, setReportedTaskIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Nueva tarea (Admin)
  const [showNewTask, setShowNewTask] = useState(false);
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskImp, setTaskImp] = useState<ImportanceLevel>("media");
  const [taskStatus, setTaskStatus] = useState<TaskStatus>(DEFAULT_NEW_TASK_STATUS);
  const [taskStart, setTaskStart] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [taskReviewer, setTaskReviewer] = useState("");
  const [taskObs, setTaskObs] = useState("");
  const [taskMembers, setTaskMembers] = useState<string[]>([]);

  // Filtros de bitácoras
  const [logUserFilter, setLogUserFilter] = useState("");
  const [logOutcomeFilter, setLogOutcomeFilter] = useState("");
  const [logDateFilter, setLogDateFilter] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const evidenceUrl = (path: string) =>
    `/api/files/log-evidences/${path.split("/").map(encodeURIComponent).join("/")}`;

  // Añadir miembro al equipo
  const [addUserId, setAddUserId] = useState("");
  const [addRoleId, setAddRoleId] = useState("");
  const [addCustomLabel, setAddCustomLabel] = useState("");
  const [editingProps, setEditingProps] = useState(false);

  useEffect(() => {
    const t = searchParams.get("tab") as TabKey | null;
    if (t && ["documento", "tareas", "kanban", "bitacoras", "equipo"].includes(t)) {
      setTab(t);
    }
  }, [searchParams]);

  const loadProject = useCallback(async () => {
    try {
      const data = await apiFetch<{
        project: Project;
        page: PageRecord | null;
        members: ProjectMember[];
        roles: ProjectRole[];
        tasks: Task[];
        taskAssignees: TaskAssignee[];
        deliverables: Deliverable[];
        logs: DailyLog[];
        comments: DailyLogComment[];
        reportedTaskIds?: string[];
      }>(`/api/projects/${projectId}`);

      const profMap = new Map(profiles.map((u) => [u.id, u as Profile]));
      const roleMap = new Map((data.roles ?? []).map((r) => [r.id, r]));

      setProject(data.project);
      setProjectPage(data.page);
      setRoles(data.roles ?? []);
      setMembers(
        (data.members ?? []).map((m) => ({
          ...m,
          profile: profMap.get(m.user_id),
          role: m.role_id ? roleMap.get(m.role_id) ?? null : null,
        }))
      );
      setTasks(data.tasks ?? []);
      setTaskAssignees(
        (data.taskAssignees ?? []).map((ta) => ({
          ...ta,
          profile: profMap.get(ta.user_id),
        }))
      );
      setDeliverables(data.deliverables ?? []);

      const commByLog = new Map<string, DailyLogComment[]>();
      (data.comments ?? []).forEach((c) => {
        const list = commByLog.get(c.daily_log_id) || [];
        list.push({ ...c, author: profMap.get(c.author_id) });
        commByLog.set(c.daily_log_id, list);
      });
      setLogs(
        (data.logs ?? []).map((l) => ({
          ...l,
          user: profMap.get(l.user_id),
          comments: commByLog.get(l.id) || [],
        }))
      );
      setReportedTaskIds(data.reportedTaskIds ?? []);
    } catch {
      setProject(null);
    } finally {
      setLoading(false);
    }
  }, [projectId, profiles]);

  useEffect(() => {
    loadProject();
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "project" && event.projectId === projectId) {
        loadProject();
      }
    });
    return () => unsub();
  }, [projectId, loadProject]);

  const progress = useMemo(
    () => calculateProjectProgress(tasks, deliverables),
    [tasks, deliverables]
  );

  const reportedTaskSet = useMemo(() => {
    const set = new Set<string>(reportedTaskIds);
    for (const l of logs) {
      if (!l.is_extra && l.task_id) set.add(l.task_id);
    }
    return set;
  }, [reportedTaskIds, logs]);

  const subpages = useMemo(
    () =>
      pages.filter(
        (pg) =>
          pg.project_id === projectId &&
          pg.entity_type === "document" &&
          pg.parent_page_id === project?.page_id
      ),
    [pages, projectId, project?.page_id]
  );

  const todayISO = getTodayISO();

  const updateProject = async (patch: Partial<Project>) => {
    if (!project) return;
    if ("start_date" in patch || "due_date" in patch) {
      const nextStart = "start_date" in patch ? patch.start_date : project.start_date;
      const nextDue = "due_date" in patch ? patch.due_date : project.due_date;
      const nextStatus = patch.status ?? project.status;
      const isClosed = nextStatus === "completado" || nextStatus === "cancelado";
      const dateCheck = validateScheduleDates({
        startDate: nextStart || null,
        dueDate: nextDue || null,
        todayISO,
        forbidPastDue:
          !isClosed &&
          "due_date" in patch &&
          Boolean(nextDue && nextDue !== project.due_date),
      });
      if (!dateCheck.ok) {
        toast.error("Fechas inválidas", dateCheck.error);
        return;
      }
    }
    try {
      await apiFetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setProject({ ...project, ...patch });
      if (patch.title) refreshWorkspace();
      toast.success("Proyecto actualizado");
    } catch (err) {
      toast.error("No se pudo actualizar el proyecto", (err as Error).message);
    }
  };

  const handleCreateSubpage = async () => {
    if (!profile || !project) return;
    try {
      const { page: data } = await apiFetch<{ page: PageRecord }>("/api/pages", {
        method: "POST",
        body: JSON.stringify({
          parent_page_id: project.page_id,
          scope: "project",
          project_id: project.id,
          entity_type: "document",
          title: "Nueva subpágina",
          icon: "description",
        }),
      });
      upsertPageLocal(data);
      router.push(`/paginas/${data.id}`);
    } catch (err) {
      toast.error("No se pudo crear la subpágina", (err as Error).message);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !project || !taskTitle.trim()) return;
    const dateCheck = validateScheduleDates({
      startDate: taskStart || null,
      dueDate: taskDue || null,
      todayISO,
      forbidPastDue: true,
    });
    if (!dateCheck.ok) {
      toast.error("Fechas inválidas", dateCheck.error);
      return;
    }
    try {
      const { task: created } = await apiFetch<{ task: Task }>(
        `/api/projects/${project.id}/tasks`,
        {
          method: "POST",
          body: JSON.stringify({
            title: taskTitle.trim(),
            description: taskDesc.trim(),
            status: taskStatus,
            importance: taskImp,
            start_date: taskStart || null,
            due_date: taskDue || null,
            reviewer_id: taskReviewer || null,
            observations: taskObs.trim(),
            assignee_ids: taskMembers,
          }),
        }
      );
      setTaskTitle("");
      setTaskDesc("");
      setTaskStatus(DEFAULT_NEW_TASK_STATUS);
      setTaskStart("");
      setTaskDue("");
      setTaskReviewer("");
      setTaskObs("");
      setTaskMembers([]);
      setShowNewTask(false);
      toast.success("Tarea creada", created.title);
      loadProject();
    } catch (err) {
      toast.error("No se pudo crear la tarea", (err as Error).message);
    }
  };

  const handleTaskStatus = async (taskId: string, status: TaskStatus) => {
    try {
      await apiFetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
    } catch (err) {
      toast.error("No se pudo cambiar el estado", (err as Error).message);
    }
  };

  const handleMoveTask = async (
    taskId: string,
    nextStatus: TaskStatus,
    nextPosition?: number
  ) => {
    const previous = tasks;
    setTasks((prev) =>
      prev
        .map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: nextStatus,
                position: nextPosition ?? t.position,
              }
            : t
        )
        .sort((a, b) => a.position - b.position)
    );
    try {
      const payload: { status: TaskStatus; position?: number } = {
        status: nextStatus,
      };
      if (typeof nextPosition === "number") {
        payload.position = nextPosition;
      }
      await apiFetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    } catch (err) {
      setTasks(previous);
      toast.error("No se pudo mover la tarea", (err as Error).message);
    }
  };

  const handleCompleteTask = async (taskId: string) => {
    const completedPositions = tasks
      .filter((t) => t.status === "completada" && t.id !== taskId)
      .sort((a, b) => a.position - b.position)
      .map((t) => t.position);
    const nextPos = computeTaskMovePosition(
      completedPositions,
      completedPositions.length
    );
    await handleMoveTask(taskId, "completada", nextPos);
    toast.success("Tarea marcada como realizada");
  };

  const handleAddComment = async (log: DailyLog) => {
    const body = (commentDrafts[log.id] || "").trim();
    if (!body || !profile) return;
    const itemTitle = log.is_extra
      ? log.extra_task_title || "bitácora extra"
      : log.deliverable_id
        ? deliverables.find((d) => d.id === log.deliverable_id)?.title || "entregable"
        : tasks.find((t) => t.id === log.task_id)?.title || "tarea";
    try {
      await apiFetch(`/api/daily-logs/${log.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body, itemTitle }),
      });
      setCommentDrafts((prev) => ({ ...prev, [log.id]: "" }));
      toast.success("Comentario publicado");
      loadProject();
    } catch (err) {
      toast.error("No se pudo publicar el comentario", (err as Error).message);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !project || !addUserId) return;
    try {
      await apiFetch(`/api/projects/${project.id}/members`, {
        method: "POST",
        body: JSON.stringify({
          user_id: addUserId,
          role_id: addRoleId || null,
          custom_role_label: addCustomLabel.trim(),
        }),
      });
      setAddUserId("");
      setAddCustomLabel("");
      toast.success("Miembro asignado");
      loadProject();
    } catch (err) {
      toast.error("No se pudo asignar el usuario", (err as Error).message);
    }
  };

  const handleRemoveMember = async (member: ProjectMember) => {
    const ok = await confirm({
      title: "Retirar miembro",
      description: `${member.profile?.full_name || "Este usuario"} dejará de tener acceso a este proyecto.`,
      confirmLabel: "Retirar miembro",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/projects/${projectId}/members/${member.id}`, {
        method: "DELETE",
      });
      toast.success("Miembro retirado");
      loadProject();
    } catch (err) {
      toast.error("No se pudo retirar al miembro", (err as Error).message);
    }
  };

  const filteredLogs = useMemo(() => {
    return logs.filter((l) => {
      if (!isAdmin && profile && l.user_id !== profile.id) return false;
      if (logUserFilter && l.user_id !== logUserFilter) return false;
      if (logOutcomeFilter && l.outcome !== logOutcomeFilter) return false;
      if (logDateFilter && l.log_date !== logDateFilter) return false;
      return true;
    });
  }, [logs, isAdmin, profile, logUserFilter, logOutcomeFilter, logDateFilter]);

  const projectExtraLogs = useMemo(
    () =>
      logs.filter(
        (l) =>
          Boolean(l.is_extra || !l.task_id) &&
          (isAdmin || (profile && l.user_id === profile.id))
      ),
    [logs, isAdmin, profile]
  );

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-12 text-xs font-mono-tech uppercase text-neutral-400">
        Cargando proyecto…
      </div>
    );
  }

  if (!project) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16 text-center space-y-4">
        <AppIcon name="folder_off" size={40} className="text-neutral-300" />
        <p className="text-sm font-semibold">Proyecto no encontrado o sin acceso.</p>
        <Link href={isAdmin ? "/admin/dashboard" : "/proyectos"} className="btn-secondary">
          Volver a proyectos
        </Link>
      </div>
    );
  }

  const tabClass = (key: TabKey) =>
    `relative inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold tracking-wide whitespace-nowrap transition-[color] duration-150 ${
      tab === key
        ? "text-neutral-950 dark:text-white"
        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
    }`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 pb-24">
      {/* Cabecera híbrida */}
      <header className="space-y-4 border-b border-neutral-200 dark:border-[#263D37] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="kicker-line">
            <span className="w-2 h-[2px] bg-[#0F5C4D]" />
            Proyecto
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono-tech text-neutral-500 dark:text-neutral-400">
              Progreso:{" "}
              <strong className="text-neutral-950 dark:text-white">
                <RollingNumber value={progress} from={0} />%
              </strong>
            </span>
            <GpuProgressBar
              progress={progress}
              className="w-24 h-1.5 bg-neutral-100 dark:bg-[#1C2E29] rounded-none overflow-hidden"
            />
          </div>
        </div>

        <div className="space-y-2">
          {isAdmin ? (
            <input
              type="text"
              value={project.title}
              onChange={(e) => setProject({ ...project, title: e.target.value })}
              onBlur={(e) => updateProject({ title: e.target.value.trim() || project.title })}
              className="w-full bg-transparent border-0 p-0 text-3xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white focus:ring-0"
            />
          ) : (
            <h1 className="text-3xl font-bold uppercase tracking-tight text-neutral-950 dark:text-white">
              {project.title}
            </h1>
          )}
          <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-3xl">
            {project.description || "Sin descripción"}
          </p>
        </div>

        {/* Resumen compacto de propiedades + editor desplegable */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
            <span className={`inline-flex px-2 py-0.5 border text-[10px] font-mono-tech uppercase ${PROJECT_STATUS_META[project.status].badgeClass}`}>
              {PROJECT_STATUS_META[project.status].label}
            </span>
            <span className={`inline-flex px-2 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${IMPORTANCE_META[project.importance].badgeClass}`}>
              {IMPORTANCE_META[project.importance].label}
            </span>
            <span className="text-[11px] font-mono-tech text-neutral-600 dark:text-neutral-300">
              {[
                project.client_name,
                PROJECT_PHASE_META[(project.phase || "diseno") as ProjectPhase].label,
                PROJECT_PLATFORM_META[(project.platform || "revit") as ProjectPlatform].label,
                project.activity,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {(project.start_date || project.due_date) && (
              <span className="inline-flex items-center gap-1 text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                <AppIcon name="event" size={14} />
                {project.start_date ? `${formatShortDate(project.start_date)} – ` : "Entrega: "}
                {formatShortDate(project.due_date)}
              </span>
            )}
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setEditingProps((v) => !v)}
              className="btn-secondary py-1 px-2.5 text-[11px] shrink-0"
              aria-expanded={editingProps}
            >
              <AppIcon name={editingProps ? "expand_less" : "tune"} size={14} />
              {editingProps ? "Ocultar propiedades" : "Editar propiedades"}
            </button>
          )}
        </div>

        <CollapseSection open={Boolean(project.status_note && !editingProps)}>
          <p className="text-xs text-neutral-600 dark:text-neutral-300 border-l-2 border-[#0F5C4D] dark:border-emerald-400 pl-3 py-0.5">
            {project.status_note}
          </p>
        </CollapseSection>

        <CollapseSection open={Boolean(isAdmin && editingProps)}>
          <div className="bg-neutral-50/70 dark:bg-[#0E1715]/40 border border-neutral-200 dark:border-[#263D37] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <span className="label-tech">Cliente</span>
                <input
                  type="text"
                  value={project.client_name || ""}
                  onChange={(e) => setProject({ ...project, client_name: e.target.value })}
                  onBlur={(e) => updateProject({ client_name: e.target.value.trim() })}
                  placeholder="Ej. Constructora Norte, Estudio A…"
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <span className="label-tech">Fase</span>
                <select
                  value={project.phase || "diseno"}
                  onChange={(e) => updateProject({ phase: e.target.value as ProjectPhase })}
                  className="input-field py-1.5 text-xs"
                >
                  {Object.entries(PROJECT_PHASE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="label-tech">Plataforma</span>
                <select
                  value={project.platform || "revit"}
                  onChange={(e) => updateProject({ platform: e.target.value as ProjectPlatform })}
                  className="input-field py-1.5 text-xs"
                >
                  {Object.entries(PROJECT_PLATFORM_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="label-tech">Actividad principal</span>
                <input
                  type="text"
                  value={project.activity || ""}
                  onChange={(e) => setProject({ ...project, activity: e.target.value })}
                  onBlur={(e) => updateProject({ activity: e.target.value.trim() })}
                  placeholder="Ej. Diseño/Modelado, PCC…"
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <span className="label-tech">Estado</span>
                <select
                  value={project.status}
                  onChange={(e) =>
                    updateProject({ status: e.target.value as ProjectStatus })
                  }
                  className="input-field py-1.5 text-xs"
                >
                  {Object.entries(PROJECT_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="label-tech">Importancia</span>
                <select
                  value={project.importance}
                  onChange={(e) =>
                    updateProject({ importance: e.target.value as ImportanceLevel })
                  }
                  className="input-field py-1.5 text-xs"
                >
                  {Object.entries(IMPORTANCE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <span className="label-tech">Fecha de inicio</span>
                <input
                  type="date"
                  max={project.due_date || undefined}
                  value={project.start_date || ""}
                  onChange={(e) => updateProject({ start_date: e.target.value || null })}
                  className="input-field py-1.5 text-xs font-mono-tech"
                />
              </div>
              <div>
                <span className="label-tech">Fecha de entrega</span>
                <input
                  type="date"
                  min={getMinDueDate(
                    project.start_date,
                    project.status === "completado" || project.status === "cancelado"
                      ? null
                      : todayISO
                  )}
                  value={project.due_date || ""}
                  onChange={(e) => updateProject({ due_date: e.target.value || null })}
                  className="input-field py-1.5 text-xs font-mono-tech"
                />
              </div>
            </div>
            <div>
              <span className="label-tech">Nota corta de estado</span>
              <input
                type="text"
                value={project.status_note || ""}
                onChange={(e) => setProject({ ...project, status_note: e.target.value })}
                onBlur={(e) => updateProject({ status_note: e.target.value.trim() })}
                placeholder="Ej. En espera de nuevo diseño arq. / Revisión de interferencias…"
                className="input-field py-1.5 text-xs"
              />
            </div>
          </div>
        </CollapseSection>
      </header>

      {/* Pestañas */}
      <nav className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-neutral-200 dark:border-[#263D37]" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "documento"} onClick={() => changeTab("documento")} className={tabClass("documento")}>
          <AppIcon name="description" size={16} className={`${tab === "documento" ? "text-[#0F5C4D] dark:text-emerald-400" : ""}`} />
          Documento
          {tab === "documento" && <ActiveIndicator id="project-detail-tab" variant="underline" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "tareas"} onClick={() => changeTab("tareas")} className={tabClass("tareas")}>
          <AppIcon name="task_alt" size={16} className={`${tab === "tareas" ? "text-[#0F5C4D] dark:text-emerald-400" : ""}`} />
          Tareas y entregables ({tasks.length + projectExtraLogs.length})
          {tab === "tareas" && <ActiveIndicator id="project-detail-tab" variant="underline" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "kanban"} onClick={() => changeTab("kanban")} className={tabClass("kanban")}>
          <AppIcon name="view_kanban" size={16} className={`${tab === "kanban" ? "text-[#0F5C4D] dark:text-emerald-400" : ""}`} />
          Kanban ({tasks.length})
          {tab === "kanban" && <ActiveIndicator id="project-detail-tab" variant="underline" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "bitacoras"} onClick={() => changeTab("bitacoras")} className={tabClass("bitacoras")}>
          <AppIcon name="history_edu" size={16} className={`${tab === "bitacoras" ? "text-[#0F5C4D] dark:text-emerald-400" : ""}`} />
          Bitácoras ({logs.length})
          {tab === "bitacoras" && <ActiveIndicator id="project-detail-tab" variant="underline" />}
        </button>
        <button type="button" role="tab" aria-selected={tab === "equipo"} onClick={() => changeTab("equipo")} className={tabClass("equipo")}>
          <AppIcon name="group" size={16} className={`${tab === "equipo" ? "text-[#0F5C4D] dark:text-emerald-400" : ""}`} />
          Equipo y roles ({members.length})
          {tab === "equipo" && <ActiveIndicator id="project-detail-tab" variant="underline" />}
        </button>
      </nav>

      <TabPanelSlide panelKey={tab} direction={tabDirection}>
      {/* Tab 1: Documento (Notion Canvas) */}
      {tab === "documento" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-neutral-500">
              Usa <kbd className="px-1 py-0.5 bg-neutral-100 dark:bg-[#1C2E29] rounded-sm font-mono-tech text-[10px]">/</kbd> para insertar bloques, subpáginas o bases de datos con 5 vistas.
            </span>
            <button type="button" onClick={handleCreateSubpage} className="btn-secondary py-1.5">
              <AppIcon name="note_add" size={16} />
              Nueva subpágina
            </button>
          </div>

          {subpages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {subpages.map((sp) => (
                <Link
                  key={sp.id}
                  href={`/paginas/${sp.id}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm border border-neutral-200 dark:border-[#263D37] hover:border-[#0F5C4D] bg-white dark:bg-[#14211E] text-xs font-medium"
                >
                  <AppIcon name={sp.icon || "description"} size={16} className="text-[#0F5C4D] dark:text-emerald-400" />
                  {sp.title || "Sin título"}
                </Link>
              ))}
            </div>
          )}

          {projectPage && (
            <BlockEditor
              key={projectPage.id}
              pageId={projectPage.id}
              initialBlocks={projectPage.blocks || []}
              hostScope="project"
              hostProjectId={project.id}
            />
          )}
        </div>
      )}

      {/* Tab 2: Tareas y Entregables */}
      {tab === "tareas" && (
        <div className="space-y-5">
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setExtraModalOpen(true)}
              className="btn-secondary"
            >
              <AppIcon name="add" size={16} />
              Bitácora extra
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowNewTask((v) => !v)}
                className="btn-primary"
              >
                <AppIcon name={showNewTask ? "close" : "add"} size={16} />
                {showNewTask ? "Cancelar" : "Nueva tarea principal"}
              </button>
            )}
          </div>

          <CollapseSection open={Boolean(showNewTask && isAdmin)}>
            <form onSubmit={handleCreateTask} className="card-flat p-5 space-y-4">
              <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-900 dark:text-white">
                Crear tarea principal
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Título de la tarea…"
                  className="input-field md:col-span-2"
                />
                <select
                  value={taskStatus}
                  onChange={(e) => setTaskStatus(e.target.value as TaskStatus)}
                  className="input-field text-xs"
                  aria-label="Estado inicial"
                >
                  {Object.entries(TASK_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      Estado: {v.label}
                    </option>
                  ))}
                </select>
                <select
                  value={taskImp}
                  onChange={(e) => setTaskImp(e.target.value as ImportanceLevel)}
                  className="input-field text-xs"
                >
                  {Object.entries(IMPORTANCE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      Importancia: {v.label}
                    </option>
                  ))}
                </select>
                <select
                  value={taskReviewer}
                  onChange={(e) => setTaskReviewer(e.target.value)}
                  className="input-field text-xs"
                  aria-label="Revisor o coordinador"
                >
                  <option value="">Sin revisor</option>
                  {profiles.filter((u) => u.is_active).map((u) => (
                    <option key={u.id} value={u.id}>
                      Revisa: {u.full_name || u.email}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="label-tech">Fecha inicio</label>
                  <input
                    type="date"
                    value={taskStart}
                    onChange={(e) => {
                      const v = e.target.value;
                      setTaskStart(v);
                      if (taskDue && v && taskDue < v) {
                        setTaskDue(getMinDueDate(v, todayISO) || v);
                      }
                    }}
                    className="input-field text-xs font-mono-tech"
                  />
                </div>
                <div>
                  <label className="label-tech">Fecha entrega</label>
                  <input
                    type="date"
                    min={getMinDueDate(taskStart, todayISO)}
                    value={taskDue}
                    onChange={(e) => setTaskDue(e.target.value)}
                    className="input-field text-xs font-mono-tech"
                  />
                </div>
                <div>
                  <label className="label-tech">Observaciones / Compromiso</label>
                  <input
                    type="text"
                    value={taskObs}
                    onChange={(e) => setTaskObs(e.target.value)}
                    placeholder="Ej. Reunión revisión martes 2:30 pm…"
                    className="input-field text-xs"
                  />
                </div>
              </div>
              {project.due_date && taskDue && taskDue > project.due_date && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Aviso: la entrega de la tarea supera la fecha de entrega del proyecto ({formatShortDate(project.due_date)}).
                </p>
              )}
              <textarea
                rows={2}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Descripción o criterios de aceptación…"
                className="input-field text-xs"
              />
              <div>
                <span className="label-tech">Asignar a miembros del proyecto</span>
                <div className="flex flex-wrap gap-2">
                  {members.map((m) => {
                    const active = taskMembers.includes(m.user_id);
                    return (
                      <button
                        key={m.user_id}
                        type="button"
                        onClick={() =>
                          setTaskMembers((prev) =>
                            active
                              ? prev.filter((id) => id !== m.user_id)
                              : [...prev, m.user_id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-sm border text-xs transition-[background-color,border-color,color] duration-150 ${
                          active
                            ? "border-[#0F5C4D] bg-[#0F5C4D]/10 text-[#0F5C4D] dark:text-emerald-300 font-semibold"
                            : "border-neutral-200 dark:border-[#263D37] text-neutral-600 dark:text-neutral-300"
                        }`}
                      >
                        <TactilePop active={active}>
                          <span>{m.profile?.full_name || m.profile?.email}</span>
                        </TactilePop>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end">
                <button type="submit" className="btn-primary">
                  Crear tarea
                </button>
              </div>
            </form>
          </CollapseSection>

          {tasks.length === 0 && projectExtraLogs.length === 0 ? (
            <div className="card-flat p-10 text-center text-xs text-neutral-400">
              {isAdmin
                ? "No hay tareas principales ni entregas extra en este proyecto todavía."
                : "No tienes tareas asignadas ni entregas extra en este proyecto."}
            </div>
          ) : (
            <div className="space-y-3">
              {tasks.map((t) => {
                const taskDelivs = deliverables.filter((d) => d.task_id === t.id);
                const assignees = taskAssignees.filter((a) => a.task_id === t.id);
                const imp = IMPORTANCE_META[t.importance];
                const reviewer = t.reviewer_id
                  ? profiles.find((u) => u.id === t.reviewer_id)
                  : null;
                const isOverdue = isItemOverdue(
                  t.due_date,
                  todayISO,
                  t.status === "completada",
                  reportedTaskSet.has(t.id)
                );

                return (
                  <div key={t.id} className="card-flat overflow-hidden">
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`px-1.5 py-0.5 rounded-sm border text-[10px] font-mono-tech uppercase font-semibold ${imp.badgeClass}`}>
                            {imp.label}
                          </span>
                          {isOverdue && (
                            <span className="px-1.5 py-0.5 rounded-none border border-red-200/75 border-l-2 border-l-[#B91C1C] dark:border-red-900/60 dark:border-l-red-500 bg-red-50/45 dark:bg-red-950/25 text-[#991B1B] dark:text-red-300 text-[10px] font-mono-tech uppercase font-medium">
                              Vencida
                            </span>
                          )}
                          <Link
                            href={`/proyectos/${project.id}/tareas/${t.id}`}
                            className="text-sm font-bold text-neutral-950 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400 truncate"
                          >
                            {t.title}
                          </Link>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500">
                          <span className={`font-mono-tech ${isOverdue ? "text-[#B91C1C] dark:text-red-400 font-semibold" : ""}`}>
                            {t.start_date ? `${formatShortDate(t.start_date)} → ` : "Entrega: "}
                            {formatShortDate(t.due_date)}
                          </span>
                          <span>{taskDelivs.length} entregable(s)</span>
                          {reviewer && (
                            <span className="text-[#0F5C4D] dark:text-emerald-400 font-medium">
                              Revisa: {reviewer.full_name || reviewer.email}
                            </span>
                          )}
                          {assignees.length > 0 && (
                            <span className="truncate">
                              {assignees
                                .map((a) => a.profile?.full_name || a.profile?.email)
                                .join(", ")}
                            </span>
                          )}
                        </div>
                        {t.observations && (
                          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 italic truncate">
                            {t.observations}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          value={t.status}
                          onChange={(e) =>
                            handleTaskStatus(t.id, e.target.value as TaskStatus)
                          }
                          className="input-field py-1 text-xs w-36"
                        >
                          {Object.entries(TASK_STATUS_META).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                        {isAdmin && t.status !== "completada" && (
                          <button
                            type="button"
                            onClick={() => handleCompleteTask(t.id)}
                            className="btn-secondary py-1 px-2 text-[11px]"
                            title="Marcar tarea como realizada"
                          >
                            <AppIcon name="check_circle" size={14} />
                            Realizada
                          </button>
                        )}
                        <Link
                          href={`/proyectos/${project.id}/tareas/${t.id}`}
                          className="btn-secondary py-1 px-2.5 text-[11px]"
                        >
                          Ver reporte
                        </Link>
                      </div>
                    </div>

                    {taskDelivs.length > 0 && (
                      <div className="border-t border-neutral-100 dark:border-[#263D37] bg-neutral-50/50 dark:bg-[#0E1715]/30 divide-y divide-neutral-100 dark:divide-[#263D37]">
                        {taskDelivs.map((d) => {
                          const st = OUTCOME_META[d.status];
                          return (
                            <div
                              key={d.id}
                              className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <span className={`px-1.5 py-0.5 rounded-sm border text-[10px] font-mono-tech uppercase ${st.badgeClass}`}>
                                  {st.label}
                                </span>
                                <span className="truncate text-neutral-800 dark:text-neutral-200">
                                  {d.title}
                                </span>
                              </span>
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono-tech text-neutral-400">
                                {d.is_deadline_locked && (
                                  <AppIcon name="lock" size={12} />
                                )}
                                {formatShortDate(d.target_date)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {projectExtraLogs.length > 0 && (
                <section className="space-y-3 pt-4 border-t border-neutral-200 dark:border-[#263D37]">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-700 dark:text-neutral-200">
                      Entregas extra (bitácoras) ({projectExtraLogs.length})
                    </h2>
                    <button
                      type="button"
                      onClick={() => changeTab("bitacoras")}
                      className="inline-flex items-center gap-1 text-[11px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
                    >
                      Ver en Bitácoras
                      <AppIcon name="arrow_forward" size={14} />
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {projectExtraLogs.map((log) => {
                      const outcome = OUTCOME_META[log.outcome];
                      return (
                        <article key={`extra-deliv-${log.id}`} className="card-flat p-4 space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="space-y-1 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${outcome.badgeClass}`}>
                                  <AppIcon name={outcome.icon} size={14} />
                                  {outcome.label}
                                </span>
                                <span className="inline-flex items-center px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-medium bg-neutral-50/75 text-neutral-700 border-neutral-200/90 border-l-2 border-l-slate-500 dark:bg-[#162420] dark:text-neutral-200 dark:border-[#263D37] dark:border-l-slate-400">
                                  Bitácora extra
                                </span>
                                <span className="text-sm font-bold text-neutral-950 dark:text-white">
                                  {log.extra_task_title || "Bitácora extra"}
                                </span>
                              </div>
                              <p className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                                {log.user?.full_name || log.user?.email || "Usuario"} ·{" "}
                                {formatShortDate(log.log_date)}
                              </p>
                              {log.affected_file && (
                                <p className="flex items-center gap-1.5 text-[11px] font-mono-tech text-cyan-800 dark:text-cyan-300 break-all">
                                  <AppIcon name="folder_open" size={14} className="shrink-0" />
                                  <span>{log.affected_file}</span>
                                </p>
                              )}
                            </div>
                          </div>

                          {log.reason && (
                            <p className="text-xs text-[#B91C1C] dark:text-red-300 bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900 px-3 py-1.5">
                              {log.reason}
                            </p>
                          )}

                          {log.notes && (
                            <p className="text-xs text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">
                              {log.notes}
                            </p>
                          )}

                          {((log.evidence_files?.length ?? 0) > 0 ||
                            (log.evidence_links?.length ?? 0) > 0) && (
                            <div className="flex flex-wrap gap-2 pt-0.5">
                              {(log.evidence_files ?? []).map((f) => (
                                <a
                                  key={f.path}
                                  href={evidenceUrl(f.path)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] text-[11px] hover:border-[#0F5C4D]"
                                >
                                  <AppIcon name="attach_file" size={14} className="text-[#0F5C4D] dark:text-emerald-400" />
                                  <span className="max-w-[200px] truncate">{f.name}</span>
                                </a>
                              ))}
                              {(log.evidence_links ?? []).map((l, idx) => (
                                <a
                                  key={`${l.url}-${idx}`}
                                  href={safeUrl(l.url) || "#"}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={l.url}
                                  className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] text-[11px] hover:border-[#10B981]"
                                >
                                  <AppIcon name="link" size={14} className="text-[#10B981]" />
                                  <span className="max-w-[240px] truncate">{l.label}</span>
                                </a>
                              ))}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tab: Kanban */}
      {tab === "kanban" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              Arrastra las tareas para reorganizarlas o cambiar su estado. Las nuevas tareas inician en <strong>En progreso</strong> y pasan a <strong>Completada</strong> al recibir un reporte con archivo/enlace o sus entregas cumplidas.
            </span>
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setTaskStatus(DEFAULT_NEW_TASK_STATUS);
                  setShowNewTask((v) => !v);
                }}
                className="btn-primary"
              >
                <AppIcon name={showNewTask ? "close" : "add"} size={16} />
                {showNewTask ? "Cancelar" : "Nueva tarea principal"}
              </button>
            )}
          </div>

          <CollapseSection open={Boolean(showNewTask && isAdmin)}>
            <form onSubmit={handleCreateTask} className="card-flat p-5 space-y-4">
              <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-900 dark:text-white">
                Crear tarea principal
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Título de la tarea…"
                  className="input-field md:col-span-2"
                />
                <select
                  value={taskStatus}
                  onChange={(e) => setTaskStatus(e.target.value as TaskStatus)}
                  className="input-field text-xs"
                  aria-label="Estado inicial"
                >
                  {Object.entries(TASK_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      Estado: {v.label}
                    </option>
                  ))}
                </select>
                <select
                  value={taskImp}
                  onChange={(e) => setTaskImp(e.target.value as ImportanceLevel)}
                  className="input-field text-xs"
                >
                  {Object.entries(IMPORTANCE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      Importancia: {v.label}
                    </option>
                  ))}
                </select>
                <select
                  value={taskReviewer}
                  onChange={(e) => setTaskReviewer(e.target.value)}
                  className="input-field text-xs"
                  aria-label="Revisor o coordinador"
                >
                  <option value="">Sin revisor</option>
                  {profiles.filter((u) => u.is_active).map((u) => (
                    <option key={u.id} value={u.id}>
                      Revisa: {u.full_name || u.email}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="label-tech">Fecha inicio</label>
                  <input
                    type="date"
                    value={taskStart}
                    onChange={(e) => {
                      const v = e.target.value;
                      setTaskStart(v);
                      if (taskDue && v && taskDue < v) {
                        setTaskDue(getMinDueDate(v, todayISO) || v);
                      }
                    }}
                    className="input-field text-xs font-mono-tech"
                  />
                </div>
                <div>
                  <label className="label-tech">Fecha entrega</label>
                  <input
                    type="date"
                    min={getMinDueDate(taskStart, todayISO)}
                    value={taskDue}
                    onChange={(e) => setTaskDue(e.target.value)}
                    className="input-field text-xs font-mono-tech"
                  />
                </div>
                <div>
                  <label className="label-tech">Observaciones / Compromiso</label>
                  <input
                    type="text"
                    value={taskObs}
                    onChange={(e) => setTaskObs(e.target.value)}
                    placeholder="Ej. Reunión revisión martes 2:30 pm…"
                    className="input-field text-xs"
                  />
                </div>
              </div>
              {project.due_date && taskDue && taskDue > project.due_date && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  Aviso: la entrega de la tarea supera la fecha de entrega del proyecto ({formatShortDate(project.due_date)}).
                </p>
              )}
              <textarea
                rows={2}
                value={taskDesc}
                onChange={(e) => setTaskDesc(e.target.value)}
                placeholder="Descripción o criterios de aceptación…"
                className="input-field text-xs"
              />
              <div>
                <span className="label-tech">Asignar a miembros del proyecto</span>
                <div className="flex flex-wrap gap-2">
                  {members.map((m) => {
                    const active = taskMembers.includes(m.user_id);
                    return (
                      <button
                        key={m.user_id}
                        type="button"
                        onClick={() =>
                          setTaskMembers((prev) =>
                            active
                              ? prev.filter((id) => id !== m.user_id)
                              : [...prev, m.user_id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-sm border text-xs transition-[background-color,border-color,color] duration-150 ${
                          active
                            ? "border-[#0F5C4D] bg-[#0F5C4D]/10 text-[#0F5C4D] dark:text-emerald-300 font-semibold"
                            : "border-neutral-200 dark:border-[#263D37] text-neutral-600 dark:text-neutral-300"
                        }`}
                      >
                        <TactilePop active={active}>
                          <span>{m.profile?.full_name || m.profile?.email}</span>
                        </TactilePop>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end">
                <button type="submit" className="btn-primary">
                  Crear tarea
                </button>
              </div>
            </form>
          </CollapseSection>

          <ProjectKanbanBoard
            projectId={project.id}
            tasks={tasks}
            deliverables={deliverables}
            taskAssignees={taskAssignees}
            profiles={profiles}
            logs={logs}
            reportedTaskIds={reportedTaskIds}
            isAdmin={isAdmin}
            onMoveTask={handleMoveTask}
            onCompleteTask={isAdmin ? handleCompleteTask : undefined}
            onAddTaskInColumn={
              isAdmin
                ? (colStatus) => {
                    setTaskStatus(colStatus);
                    setShowNewTask(true);
                  }
                : undefined
            }
          />
        </div>
      )}

      {/* Tab 3: Bitácoras */}
      {tab === "bitacoras" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <select
                value={logUserFilter}
                onChange={(e) => setLogUserFilter(e.target.value)}
                className="input-field py-1.5 text-xs max-w-[180px]"
              >
                <option value="">Todos los usuarios</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.profile?.full_name || m.profile?.email}
                  </option>
                ))}
              </select>
            )}
            <select
              value={logOutcomeFilter}
              onChange={(e) => setLogOutcomeFilter(e.target.value)}
              className="input-field py-1.5 text-xs max-w-[160px]"
            >
              <option value="">Todos los resultados</option>
              <option value="cumplido">Cumplido</option>
              <option value="parcial">Parcial</option>
              <option value="no_cumplido">No cumplido</option>
            </select>
            <input
              type="date"
              value={logDateFilter}
              onChange={(e) => setLogDateFilter(e.target.value)}
              className="input-field py-1.5 text-xs font-mono-tech max-w-[160px]"
            />
            <button
              type="button"
              onClick={() => {
                setLogUserFilter("");
                setLogOutcomeFilter("");
                setLogDateFilter("");
              }}
              disabled={!(logUserFilter || logOutcomeFilter || logDateFilter)}
              title={
                logUserFilter || logOutcomeFilter || logDateFilter
                  ? "Limpiar filtros"
                  : "Sin filtros activos"
              }
              aria-label="Limpiar filtros"
              className={`w-[30px] h-[30px] inline-flex items-center justify-center shrink-0 border transition ${
                logUserFilter || logOutcomeFilter || logDateFilter
                  ? "border-[#0F5C4D]/35 dark:border-emerald-400/40 bg-[#0F5C4D]/[0.06] dark:bg-emerald-500/10 text-[#0F5C4D] dark:text-emerald-400 hover:bg-[#0F5C4D]/15 dark:hover:bg-emerald-500/20 cursor-pointer"
                  : "border-transparent text-neutral-300 dark:text-neutral-600 cursor-default"
              }`}
            >
              <TactilePop active={Boolean(logUserFilter || logOutcomeFilter || logDateFilter)}>
                <AppIcon name="filter_alt_off" size={16} />
              </TactilePop>
            </button>
            {!isAdmin && (
              <span className="ml-auto text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                Mostrando únicamente tus bitácoras en este proyecto
              </span>
            )}
          </div>

          {filteredLogs.length === 0 ? (
            <div className="card-flat p-10 text-center text-xs text-neutral-400">
              No hay entradas de bitácora registradas con estos filtros.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLogs.map((log) => {
                const outcome = OUTCOME_META[log.outcome];
                const isExtraLog = Boolean(log.is_extra || !log.task_id);
                const isTaskLog = !isExtraLog && !log.deliverable_id;
                const deliv = log.deliverable_id
                  ? deliverables.find((d) => d.id === log.deliverable_id)
                  : undefined;
                const parentTask = log.task_id
                  ? tasks.find((t) => t.id === log.task_id)
                  : undefined;
                return (
                  <article key={log.id} className="card-flat p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${outcome.badgeClass}`}>
                            <AppIcon name={outcome.icon} size={14} />
                            {outcome.label}
                          </span>
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-medium ${
                              isExtraLog
                                ? "bg-neutral-50/75 text-neutral-700 border-neutral-200/90 border-l-2 border-l-slate-500 dark:bg-[#162420] dark:text-neutral-200 dark:border-[#263D37] dark:border-l-slate-400"
                                : isTaskLog
                                  ? "bg-neutral-50/75 text-neutral-600 border-neutral-200/90 dark:bg-[#162420] dark:text-neutral-300 dark:border-[#263D37]"
                                  : "bg-neutral-50/75 text-[#0F5C4D] border-neutral-200/90 border-l-2 border-l-[#0F5C4D] dark:bg-[#162420] dark:text-emerald-300 dark:border-[#263D37] dark:border-l-emerald-400"
                            }`}
                          >
                            {isExtraLog ? "Bitácora extra" : isTaskLog ? "Tarea" : "Entregable"}
                          </span>
                          <span className="text-xs font-bold text-neutral-950 dark:text-white">
                            {isExtraLog
                              ? log.extra_task_title || "Bitácora extra"
                              : isTaskLog
                                ? parentTask?.title || "Tarea"
                                : deliv?.title || "Entregable"}
                          </span>
                          {log.edited_at && (
                            <span
                              title={`Editado el ${formatDateTime(log.edited_at)}`}
                              className="inline-flex items-center gap-1 text-[10px] font-mono-tech uppercase px-1.5 py-0.5 rounded-none bg-neutral-100 text-neutral-600 border border-neutral-200 dark:bg-[#1C2E29] dark:text-neutral-400 dark:border-[#263D37]"
                            >
                              <AppIcon name="history" size={12} />
                              Editado
                            </span>
                          )}
                        </div>
                        {isExtraLog && log.affected_file && (
                          <p className="flex items-center gap-1.5 text-[11px] font-mono-tech text-cyan-800 dark:text-cyan-300 break-all">
                            <AppIcon name="folder_open" size={14} className="shrink-0" />
                            <span>{log.affected_file}</span>
                          </p>
                        )}
                        <p className="text-[11px] text-neutral-500 font-mono-tech">
                          {log.user?.full_name || log.user?.email || "Usuario"} · Fecha:{" "}
                          {formatShortDate(log.log_date)}
                        </p>
                      </div>
                      {log.blocker_category !== "ninguno" && (
                        <span className="text-[10px] font-mono-tech uppercase px-2 py-0.5 rounded-sm bg-neutral-100 dark:bg-[#1C2E29] text-neutral-600 dark:text-neutral-300">
                          {BLOCKER_CATEGORY_LABEL[log.blocker_category]}
                        </span>
                      )}
                    </div>

                    {log.reason && (
                      <div className="text-xs bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900 px-3 py-2">
                        <span className="font-semibold text-[#B91C1C] dark:text-red-400 block text-[10px] font-mono-tech uppercase">
                          Motivo / ¿Por qué?
                        </span>
                        <p className="text-neutral-800 dark:text-neutral-200 mt-0.5">
                          {log.reason}
                        </p>
                      </div>
                    )}

                    {log.notes && (
                      <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
                        {log.notes}
                      </p>
                    )}

                    {((log.evidence_files?.length ?? 0) > 0 ||
                      (log.evidence_links?.length ?? 0) > 0) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {(log.evidence_files ?? []).map((f) => (
                          <a
                            key={f.path}
                            href={evidenceUrl(f.path)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-1 border border-neutral-200 dark:border-[#263D37] text-[11px] hover:border-[#0F5C4D]"
                          >
                            <AppIcon name="attach_file" size={14} className="text-[#0F5C4D] dark:text-emerald-400" />
                            {f.name}
                          </a>
                        ))}
                        {(log.evidence_links ?? []).map((l, idx) => (
                          <a
                            key={`${l.url}-${idx}`}
                            href={safeUrl(l.url) || "#"}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={l.url}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-sm border border-neutral-200 dark:border-[#263D37] text-[11px] hover:border-[#0F5C4D]"
                          >
                            <AppIcon name="link" size={14} className="text-[#10B981]" />
                            <span className="max-w-[240px] truncate">{l.label}</span>
                          </a>
                        ))}
                      </div>
                    )}

                    {/* Comentarios */}
                    <div className="pt-2 border-t border-neutral-100 dark:border-[#263D37] space-y-2">
                      {(log.comments ?? []).map((c) => (
                        <div
                          key={c.id}
                          className="bg-neutral-50 dark:bg-[#1C2E29]/40 px-3 py-2 rounded-sm text-xs"
                        >
                          <p className="text-neutral-800 dark:text-neutral-100">{c.body}</p>
                          <p className="text-[10px] font-mono-tech text-neutral-400 mt-0.5">
                            {c.author?.full_name || "Admin"} · {formatDateTime(c.created_at)}
                          </p>
                        </div>
                      ))}

                      {isAdmin && (
                        <div className="flex gap-2 pt-1">
                          <input
                            type="text"
                            value={commentDrafts[log.id] || ""}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({
                                ...prev,
                                [log.id]: e.target.value,
                              }))
                            }
                            placeholder="Añadir comentario u observación de seguimiento…"
                            className="input-field py-1.5 text-xs flex-1"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddComment(log)}
                            className="btn-secondary py-1.5 px-3 text-[11px]"
                          >
                            Comentar
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Equipo y roles */}
      {tab === "equipo" && (
        <div className="space-y-6">
          {isAdmin && (
            <form onSubmit={handleAddMember} className="card-flat p-5 space-y-4">
              <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-900 dark:text-white">
                Asignar o actualizar miembro en este proyecto
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <select
                  required
                  value={addUserId}
                  onChange={(e) => setAddUserId(e.target.value)}
                  className="input-field text-xs"
                >
                  <option value="">Selecciona usuario…</option>
                  {profiles
                    .filter((u) => u.is_active)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name || u.email}
                      </option>
                    ))}
                </select>
                <select
                  value={addRoleId}
                  onChange={(e) => setAddRoleId(e.target.value)}
                  className="input-field text-xs"
                >
                  <option value="">Rol del catálogo…</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={addCustomLabel}
                  onChange={(e) => setAddCustomLabel(e.target.value)}
                  placeholder="Etiqueta personalizada (opcional)"
                  className="input-field text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button type="submit" className="btn-primary">
                  Asignar al proyecto
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {members.map((m) => (
              <div key={m.id} className="card-flat p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-none bg-[#0F5C4D] text-white flex items-center justify-center text-xs font-mono-tech font-semibold shrink-0">
                    {getInitials(m.profile?.full_name, m.profile?.email)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">
                      {m.profile?.full_name || m.profile?.email || "Usuario"}
                    </p>
                    <p className="text-[11px] font-mono-tech text-neutral-500 flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-sm shrink-0"
                        style={{ backgroundColor: m.role?.color || "#0F5C4D" }}
                      />
                      <span className="truncate">
                        {m.custom_role_label || m.role?.name || "Miembro"}
                      </span>
                    </p>
                  </div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(m)}
                    className="text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400"
                    title="Quitar del proyecto"
                  >
                    <AppIcon name="person_remove" size={18} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      </TabPanelSlide>
      {profile && (
        <ExtraDailyLogModal
          open={extraModalOpen}
          onClose={() => setExtraModalOpen(false)}
          onSaved={loadProject}
          defaultDate={getTodayISO()}
          defaultProjectId={project.id}
          userId={profile.id}
          projects={projects}
        />
      )}
    </div>
  );
}
