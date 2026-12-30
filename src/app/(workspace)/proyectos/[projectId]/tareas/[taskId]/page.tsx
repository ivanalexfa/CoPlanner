"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import BlockEditor from "@/components/editor/BlockEditor";
import DailyLogCard, { type DailyWorkItem } from "@/components/daily-log/DailyLogCard";
import { CollapseSection } from "@/lib/motion/primitives";
import { REDUCED_FADE, SPRING_PANEL } from "@/lib/motion/transitions";
import {
  BLOCKER_CATEGORY_LABEL,
  canDeleteDeliverable,
  canEditDeliverableDeadline,
  getMinDueDate,
  IMPORTANCE_META,
  isItemOverdue,
  isValidISODate,
  OUTCOME_META,
  TASK_STATUS_META,
  validateScheduleDates,
} from "@/lib/domain";
import { formatDateTime, formatShortDate, getTodayISO, safeUrl } from "@/lib/utils";
import type {
  DailyLog,
  DailyLogComment,
  Deliverable,
  ImportanceLevel,
  PageRecord,
  Profile,
  Project,
  Task,
  TaskStatus,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";

export default function TaskDetailPage() {
  const params = useParams<{ projectId: string; taskId: string }>();
  const { projectId, taskId } = params;
  const router = useRouter();
  const reduced = useReducedMotion();
  const toast = useToast();
  const confirm = useConfirm();
  const { profile, isAdmin, profiles, getPreviousRoute } = useWorkspace();

  const [project, setProject] = useState<Project | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [taskPage, setTaskPage] = useState<PageRecord | null>(null);
  const [assignees, setAssignees] = useState<string[]>([]);
  const [deliverables, setDeliverables] = useState<Deliverable[]>([]);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [hasAnyLog, setHasAnyLog] = useState(false);
  const [loading, setLoading] = useState(true);

  // Reportes de la tarea
  const [editingLogId, setEditingLogId] = useState<string | null>(null);
  const [showNewReport, setShowNewReport] = useState(false);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  // Desglose opcional de sub-entregables
  const [showDeliverablesSection, setShowDeliverablesSection] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState(getTodayISO());
  const [newImp, setNewImp] = useState<ImportanceLevel>("media");
  const [newAssignee, setNewAssignee] = useState("");

  const evidenceUrl = (path: string) =>
    `/api/files/log-evidences/${path.split("/").map(encodeURIComponent).join("/")}`;

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        project: Project | null;
        task: Task | null;
        page: PageRecord | null;
        assignees: string[];
        deliverables: Deliverable[];
        logs?: DailyLog[];
        comments?: DailyLogComment[];
        hasAnyLog?: boolean;
      }>(`/api/tasks/${taskId}`);
      const profileMap = new Map<string, Profile>(profiles.map((u) => [u.id, u]));
      const commentsByLog = new Map<string, DailyLogComment[]>();
      (data.comments || []).forEach((c) => {
        const list = commentsByLog.get(c.daily_log_id) || [];
        list.push({ ...c, author: profileMap.get(c.author_id) });
        commentsByLog.set(c.daily_log_id, list);
      });
      const hydratedLogs = (data.logs || []).map((l) => ({
        ...l,
        user: profileMap.get(l.user_id),
        comments: commentsByLog.get(l.id) || [],
      }));

      setProject(data.project);
      setTask(data.task);
      setTaskPage(data.page);
      setAssignees(data.assignees || []);
      setDeliverables(data.deliverables || []);
      setLogs(hydratedLogs);
      setHasAnyLog(Boolean(data.hasAnyLog || hydratedLogs.length > 0));
    } catch {
      setTask(null);
    } finally {
      setLoading(false);
    }
  }, [taskId, profiles]);

  useEffect(() => {
    loadData();
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "project" && event.projectId === projectId) {
        loadData();
      }
    });
    return () => unsub();
  }, [loadData, projectId]);

  const profMap = useMemo(
    () => new Map<string, Profile>(profiles.map((u) => [u.id, u])),
    [profiles]
  );
  const deliverableMap = useMemo(
    () => new Map<string, Deliverable>(deliverables.map((d) => [d.id, d])),
    [deliverables]
  );
  const isAssignedToTask = profile ? assignees.includes(profile.id) : false;
  const canCreateDeliverable = isAdmin || isAssignedToTask;

  const todayISO = getTodayISO();

  const myTodayDirectLog = useMemo(
    () =>
      profile
        ? logs.find(
            (l) =>
              l.user_id === profile.id &&
              l.deliverable_id === null &&
              l.log_date === todayISO
          ) || null
        : null,
    [logs, profile, todayISO]
  );

  const taskWorkItem = useMemo<DailyWorkItem | null>(() => {
    if (!task || !project) return null;
    return {
      kind: "task",
      id: `task-${task.id}`,
      projectId: project.id,
      taskId: task.id,
      deliverableId: null,
      title: task.title,
      description: task.description,
      date: task.due_date,
      importance: task.importance,
      isLocked: true,
      taskTitle: task.title,
      projectTitle: project.title,
    };
  }, [task, project]);

  const handleAddComment = async (log: DailyLog) => {
    const body = (commentDrafts[log.id] || "").trim();
    if (!body || !profile || !task) return;
    const itemTitle = log.deliverable_id
      ? deliverableMap.get(log.deliverable_id)?.title || task.title
      : task.title;
    try {
      await apiFetch(`/api/daily-logs/${log.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body, itemTitle }),
      });
      setCommentDrafts((prev) => ({ ...prev, [log.id]: "" }));
      toast.success("Comentario publicado");
      loadData();
    } catch (err) {
      toast.error("No se pudo publicar el comentario", (err as Error).message);
    }
  };

  const updateTask = async (patch: Partial<Task>) => {
    if (!task) return;
    if ("start_date" in patch || "due_date" in patch) {
      const nextStart = "start_date" in patch ? patch.start_date : task.start_date;
      const nextDue = "due_date" in patch ? patch.due_date : task.due_date;
      const nextStatus = patch.status ?? task.status;
      const dateCheck = validateScheduleDates({
        startDate: nextStart || null,
        dueDate: nextDue || null,
        todayISO,
        forbidPastDue:
          nextStatus !== "completada" &&
          "due_date" in patch &&
          Boolean(nextDue && nextDue !== task.due_date),
      });
      if (!dateCheck.ok) {
        toast.error("Fechas inválidas", dateCheck.error);
        return;
      }
    }
    try {
      await apiFetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setTask({ ...task, ...patch });
      toast.success("Tarea actualizada");
    } catch (err) {
      toast.error("No se pudo actualizar la tarea", (err as Error).message);
    }
  };

  const handleAddDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !task || !newTitle.trim()) return;
    if (!isValidISODate(newDate) || newDate < todayISO) {
      toast.error(
        "Fecha inválida",
        "La fecha objetivo del entregable no puede ser anterior al día de hoy."
      );
      return;
    }
    try {
      const { deliverable: data } = await apiFetch<{ deliverable: Deliverable }>(
        `/api/tasks/${task.id}/deliverables`,
        {
          method: "POST",
          body: JSON.stringify({
            title: newTitle.trim(),
            target_date: newDate,
            importance: newImp,
            assignee_id: newAssignee || profile.id,
          }),
        }
      );
      setDeliverables((prev) => [...prev, data]);
      setNewTitle("");
      toast.success("Entregable agregado", data.title);
    } catch (err) {
      toast.error("No se pudo crear el entregable", (err as Error).message);
    }
  };

  const handleUpdateDeliverableDate = async (d: Deliverable, nextDate: string) => {
    if (!isValidISODate(nextDate)) {
      toast.error("Fecha inválida", "Selecciona una fecha válida.");
      return;
    }
    if (d.status !== "cumplido" && nextDate !== d.target_date && nextDate < todayISO) {
      toast.error(
        "Fecha inválida",
        "La fecha objetivo del entregable no puede ser anterior al día de hoy."
      );
      return;
    }
    try {
      await apiFetch(`/api/deliverables/${d.id}`, {
        method: "PATCH",
        body: JSON.stringify({ target_date: nextDate }),
      });
      setDeliverables((prev) =>
        prev.map((item) => (item.id === d.id ? { ...item, target_date: nextDate } : item))
      );
    } catch (err) {
      toast.error("Fecha protegida", (err as Error).message);
    }
  };

  const handleDeleteDeliverable = async (d: Deliverable) => {
    const ok = await confirm({
      title: "Eliminar entregable",
      description: `Se eliminará "${d.title}" de esta tarea.`,
      confirmLabel: "Eliminar entregable",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/deliverables/${d.id}`, { method: "DELETE" });
      setDeliverables((prev) => prev.filter((item) => item.id !== d.id));
    } catch (err) {
      toast.error("No se pudo eliminar", (err as Error).message);
    }
  };

  const handleDeleteTask = async () => {
    if (!task) return;
    const ok = await confirm({
      title: "Eliminar tarea",
      description: `Se eliminará la tarea "${task.title}" y todos sus entregables.`,
      confirmLabel: "Eliminar tarea",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/tasks/${task.id}`, { method: "DELETE" });
      const target = getPreviousRoute({
        excludePaths: [`/proyectos/${projectId}/tareas/${task.id}`],
        fallback: `/proyectos/${projectId}?tab=tareas`,
      });
      router.replace(target);
    } catch (err) {
      toast.error("No se pudo eliminar", (err as Error).message);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-12 text-xs font-mono-tech uppercase text-neutral-400">
        Cargando tarea…
      </div>
    );
  }

  if (!task || !project) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-12 text-center space-y-4">
        <p className="text-sm font-semibold">
          Tarea no encontrada o sin permiso de acceso.
        </p>
        <p className="text-xs text-neutral-500">
          Solo puedes acceder a las tareas que tienes asignadas.
        </p>
        <Link href={`/proyectos/${projectId}`} className="btn-secondary">
          Volver al proyecto
        </Link>
      </div>
    );
  }

  const isOverdue = isItemOverdue(
    task.due_date,
    todayISO,
    task.status === "completada",
    hasAnyLog || logs.length > 0
  );
  const statusMeta = TASK_STATUS_META[task.status];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 pb-24">
      <nav className="flex items-center gap-1.5 text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
        <Link href={`/proyectos/${projectId}`} className="hover:text-[#0F5C4D] dark:hover:text-emerald-400">
          {project.title}
        </Link>
        <span>/</span>
        <Link href={`/proyectos/${projectId}?tab=tareas`} className="hover:text-[#0F5C4D] dark:hover:text-emerald-400">
          Tareas
        </Link>
        <span>/</span>
        <span className="text-neutral-700 dark:text-neutral-200 truncate">{task.title}</span>
      </nav>

      {/* Cabecera estructurada */}
      <div className="space-y-4 border-b border-neutral-200 dark:border-[#263D37] pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`px-2 py-0.5 rounded-none border text-[10px] font-mono-tech uppercase font-semibold ${statusMeta.badgeClass}`}>
              {statusMeta.label}
            </span>
            {isOverdue && (
              <span className="px-2 py-0.5 rounded-none border border-red-200/75 border-l-2 border-l-[#B91C1C] dark:border-red-900/60 dark:border-l-red-500 bg-red-50/45 dark:bg-red-950/25 text-[#991B1B] dark:text-red-300 text-[10px] font-mono-tech uppercase font-semibold">
                Vencida
              </span>
            )}
          </div>
          {isAdmin && task.status !== "completada" && (
            <button
              type="button"
              onClick={() => updateTask({ status: "completada" })}
              className="btn-primary py-1.5 px-3 text-xs shrink-0"
            >
              <AppIcon name="check_circle" size={16} />
              Marcar realizada
            </button>
          )}
        </div>

        <div className="flex items-start justify-between gap-4">
          <input
            type="text"
            value={task.title}
            onChange={(e) => setTask({ ...task, title: e.target.value })}
            onBlur={(e) => updateTask({ title: e.target.value.trim() || task.title })}
            className="w-full bg-transparent border-0 p-0 text-3xl font-bold tracking-tight text-neutral-950 dark:text-white focus:ring-0"
          />
          {isAdmin && (
            <button
              type="button"
              onClick={handleDeleteTask}
              className="btn-ghost hover:text-[#B91C1C] dark:hover:text-red-400 shrink-0"
              title="Eliminar tarea"
            >
              <AppIcon name="delete" size={18} />
            </button>
          )}
        </div>

        <textarea
          rows={2}
          value={task.description}
          onChange={(e) => setTask({ ...task, description: e.target.value })}
          onBlur={(e) => updateTask({ description: e.target.value })}
          placeholder="Descripción de la tarea…"
          className="w-full bg-transparent border-0 p-0 text-sm text-neutral-600 dark:text-neutral-300 focus:ring-0 resize-none"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
          <div>
            <span className="label-tech">Estado</span>
            <select
              value={task.status}
              onChange={(e) => updateTask({ status: e.target.value as TaskStatus })}
              className="input-field py-1.5 text-xs"
            >
              {Object.entries(TASK_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="label-tech">Importancia</span>
            <select
              value={task.importance}
              onChange={(e) => updateTask({ importance: e.target.value as ImportanceLevel })}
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
            <span className="label-tech flex items-center gap-1">
              Revisor
              {!isAdmin && (
                <span
                  title="Solo administradores pueden editar"
                  className="inline-flex text-neutral-500 dark:text-neutral-400"
                >
                  <AppIcon name="lock" size={12} />
                </span>
              )}
            </span>
            <select
              disabled={!isAdmin}
              value={task.reviewer_id || ""}
              onChange={(e) => updateTask({ reviewer_id: e.target.value || null })}
              className="input-field py-1.5 text-xs disabled:opacity-60"
            >
              <option value="">Sin revisor</option>
              {profiles.filter((u) => u.is_active).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.full_name || u.email}
                </option>
              ))}
            </select>
          </div>
          <div>
            <span className="label-tech flex items-center gap-1">
              Fecha inicio
              {!isAdmin && (
                <span
                  title="Solo administradores pueden editar"
                  className="inline-flex text-neutral-500 dark:text-neutral-400"
                >
                  <AppIcon name="lock" size={12} />
                </span>
              )}
            </span>
            <input
              type="date"
              disabled={!isAdmin}
              max={task.due_date || undefined}
              value={task.start_date || ""}
              onChange={(e) => updateTask({ start_date: e.target.value || null })}
              className="input-field py-1.5 text-xs font-mono-tech disabled:opacity-60"
            />
          </div>
          <div>
            <span className="label-tech flex items-center gap-1">
              Fecha límite
              {!isAdmin && (
                <span
                  title="Solo administradores pueden editar"
                  className="inline-flex text-neutral-500 dark:text-neutral-400"
                >
                  <AppIcon name="lock" size={12} />
                </span>
              )}
            </span>
            <input
              type="date"
              disabled={!isAdmin}
              min={getMinDueDate(
                task.start_date,
                task.status === "completada" ? null : todayISO
              )}
              value={task.due_date || ""}
              onChange={(e) => updateTask({ due_date: e.target.value || null })}
              className="input-field py-1.5 text-xs font-mono-tech disabled:opacity-60"
            />
          </div>
          <div>
            <span className="label-tech">Observaciones / Compromiso</span>
            <input
              type="text"
              value={task.observations || ""}
              onChange={(e) => setTask({ ...task, observations: e.target.value })}
              onBlur={(e) => updateTask({ observations: e.target.value.trim() })}
              placeholder="Ej. Reunión de revisión martes 2:30 pm…"
              className="input-field py-1.5 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Sección principal: Reporte y entregas de la tarea */}
      <section id="reporte-tarea" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-900 dark:text-white">
            Reporte y entregas de la tarea ({logs.length})
          </h2>
          {logs.length > 0 && profile && taskWorkItem && (
            myTodayDirectLog ? (
              <button
                type="button"
                onClick={() =>
                  setEditingLogId((cur) =>
                    cur === myTodayDirectLog.id ? null : myTodayDirectLog.id
                  )
                }
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <AppIcon name="edit" size={14} />
                {editingLogId === myTodayDirectLog.id
                  ? "Cancelar edición"
                  : "Editar mi reporte de hoy"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewReport((v) => !v)}
                className="btn-primary py-1.5 px-3 text-xs"
              >
                <AppIcon name={showNewReport ? "close" : "add"} size={14} />
                {showNewReport ? "Cerrar formulario" : "Nuevo reporte"}
              </button>
            )
          )}
        </div>

        {logs.length === 0 ? (
          profile && taskWorkItem ? (
            <DailyLogCard
              item={taskWorkItem}
              logDate={todayISO}
              userId={profile.id}
              existingLog={null}
              defaultExpanded={true}
              onSaved={() => {
                setShowNewReport(false);
                loadData();
              }}
            />
          ) : (
            <div className="card-flat p-6 text-center text-xs text-neutral-400">
              No hay reportes registrados para esta tarea todavía.
            </div>
          )
        ) : (
          <div className="space-y-3">
            <CollapseSection open={Boolean(showNewReport && !myTodayDirectLog && profile && taskWorkItem)}>
              {profile && taskWorkItem && (
                <div className="pb-2">
                  <DailyLogCard
                    item={taskWorkItem}
                    logDate={todayISO}
                    userId={profile.id}
                    existingLog={null}
                    defaultExpanded={true}
                    onSaved={() => {
                      setShowNewReport(false);
                      loadData();
                    }}
                  />
                </div>
              )}
            </CollapseSection>

            {logs.map((log) => {
              const outcome = OUTCOME_META[log.outcome];
              const deliv = log.deliverable_id
                ? deliverableMap.get(log.deliverable_id)
                : undefined;
              const canEditLog = Boolean(
                profile && (isAdmin || log.user_id === profile.id)
              );
              const isEditingThis = editingLogId === log.id;

              if (isEditingThis && profile && taskWorkItem) {
                const editItem: DailyWorkItem = deliv
                  ? {
                      kind: "deliverable",
                      id: `deliv-${deliv.id}`,
                      projectId: project.id,
                      taskId: task.id,
                      deliverableId: deliv.id,
                      title: deliv.title,
                      description: deliv.description,
                      date: deliv.target_date,
                      importance: deliv.importance,
                      isLocked: deliv.is_deadline_locked,
                      taskTitle: task.title,
                      projectTitle: project.title,
                    }
                  : taskWorkItem;

                return (
                  <div key={log.id} className="space-y-1.5">
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setEditingLogId(null)}
                        className="text-[11px] font-mono-tech uppercase text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                      >
                        Cancelar edición
                      </button>
                    </div>
                    <DailyLogCard
                      item={editItem}
                      logDate={log.log_date}
                      userId={profile.id}
                      existingLog={log}
                      defaultExpanded={true}
                      onSaved={() => {
                        setEditingLogId(null);
                        loadData();
                      }}
                    />
                  </div>
                );
              }

              return (
                <article key={log.id} className="card-flat p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${outcome.badgeClass}`}
                        >
                          <AppIcon name={outcome.icon} size={14} />
                          {outcome.label}
                        </span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] text-[10px] font-mono-tech uppercase text-neutral-600 dark:text-neutral-300">
                          <AppIcon name="event" size={12} />
                          {formatShortDate(log.log_date)}
                        </span>
                        {deliv && (
                          <span className="inline-flex items-center px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-medium bg-neutral-50/75 text-[#0F5C4D] border-neutral-200/90 border-l-2 border-l-[#0F5C4D] dark:bg-[#162420] dark:text-emerald-300 dark:border-[#263D37] dark:border-l-emerald-400">
                            Sub-entregable: {deliv.title}
                          </span>
                        )}
                        {log.edited_at && (
                          <span
                            title={`Editado el ${formatDateTime(log.edited_at)}`}
                            className="inline-flex items-center gap-1 text-[10px] font-mono-tech uppercase px-1.5 py-0.5 bg-neutral-100 text-neutral-600 border border-neutral-200 dark:bg-[#1C2E29] dark:text-neutral-400 dark:border-[#263D37]"
                          >
                            <AppIcon name="history" size={12} />
                            Editado
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                        {log.user?.full_name || log.user?.email || "Usuario"}
                        {log.blocker_category !== "ninguno" &&
                          ` · ${BLOCKER_CATEGORY_LABEL[log.blocker_category]}`}
                      </p>
                    </div>

                    {canEditLog && (
                      <button
                        type="button"
                        onClick={() => setEditingLogId(log.id)}
                        className="btn-secondary py-1 px-2.5 text-[11px] shrink-0"
                      >
                        <AppIcon name="edit" size={13} />
                        Editar reporte
                      </button>
                    )}
                  </div>

                  {log.reason && (
                    <div className="text-xs bg-red-50/60 dark:bg-red-950/20 border border-red-200 dark:border-red-900 px-3 py-2">
                      <span className="font-semibold text-[#B91C1C] dark:text-red-400 block text-[10px] font-mono-tech uppercase">
                        Motivo / ¿Por qué?
                      </span>
                      <p className="text-neutral-800 dark:text-neutral-200 mt-0.5 whitespace-pre-wrap">
                        {log.reason}
                      </p>
                    </div>
                  )}

                  {log.notes && (
                    <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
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
                          <span className="max-w-[220px] truncate">{f.name}</span>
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

                  <div className="pt-2 border-t border-neutral-100 dark:border-[#263D37] space-y-2">
                    {(log.comments ?? []).map((c) => (
                      <div
                        key={c.id}
                        className="bg-neutral-50 dark:bg-[#1C2E29]/40 px-3 py-2 text-xs"
                      >
                        <p className="text-neutral-800 dark:text-neutral-100 whitespace-pre-wrap">
                          {c.body}
                        </p>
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
      </section>

      {/* Sección secundaria: Desglose opcional de sub-entregables */}
      <section className="space-y-4 pt-4 border-t border-neutral-200 dark:border-[#263D37]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-600 dark:text-neutral-300">
            Desglose opcional de sub-entregables ({deliverables.length})
          </h2>
          {canCreateDeliverable && (
            <button
              type="button"
              onClick={() => setShowDeliverablesSection((v) => !v)}
              className="btn-secondary py-1 px-2.5 text-[11px]"
              aria-expanded={showDeliverablesSection}
            >
              <AppIcon name={showDeliverablesSection ? "expand_less" : "add"} size={14} />
              {showDeliverablesSection ? "Ocultar formulario" : "Añadir sub-entregable"}
            </button>
          )}
        </div>

        {deliverables.length > 0 && (
          <div className="card-flat divide-y divide-neutral-100 dark:divide-[#263D37] overflow-hidden">
            <AnimatePresence initial={false}>
              {deliverables.map((d) => {
                const st = OUTCOME_META[d.status];
                const editableDate = profile
                  ? canEditDeliverableDeadline(profile.system_role, profile.id, d)
                  : false;
                const deletable = profile
                  ? canDeleteDeliverable(profile.system_role, profile.id, d)
                  : false;
                const owner = d.assignee_id ? profMap.get(d.assignee_id) : null;

                return (
                  <m.div
                    key={d.id}
                    layout
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                    animate={
                      reduced
                        ? { opacity: 1, transition: REDUCED_FADE }
                        : { opacity: 1, y: 0, transition: SPRING_PANEL }
                    }
                    exit={
                      reduced
                        ? { opacity: 0, transition: REDUCED_FADE }
                        : { opacity: 0, y: -4, transition: { duration: 0.14, ease: "easeIn" } }
                    }
                    className="p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-1.5 py-0.5 rounded-none border text-[10px] font-mono-tech uppercase ${st.badgeClass}`}>
                          {st.label}
                        </span>
                        <span className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                          {d.title}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-500">
                        {owner ? owner.full_name || owner.email : "Sin asignar"}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {editableDate ? (
                        <input
                          type="date"
                          min={d.status === "cumplido" ? undefined : todayISO}
                          value={d.target_date}
                          onChange={(e) => handleUpdateDeliverableDate(d, e.target.value)}
                          className="input-field py-1 text-[11px] font-mono-tech w-36"
                        />
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400 px-2 py-1 bg-neutral-100 dark:bg-[#1C2E29] rounded-none">
                          <AppIcon name="lock" size={14} />
                          {formatShortDate(d.target_date)}
                        </span>
                      )}
                      {deletable && (
                        <button
                          type="button"
                          onClick={() => handleDeleteDeliverable(d)}
                          className="text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400 p-1 transition-[color] duration-150"
                          title="Eliminar entregable"
                        >
                          <AppIcon name="delete" size={16} />
                        </button>
                      )}
                    </div>
                  </m.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}

        <CollapseSection open={Boolean(canCreateDeliverable && showDeliverablesSection)}>
          <form onSubmit={handleAddDeliverable} className="card-flat p-4 space-y-3">
            <span className="label-tech mb-0">Nuevo sub-entregable corto / diario</span>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ej. Maquetar tabla de reportes"
                className="input-field text-xs sm:col-span-2"
              />
              <input
                type="date"
                required
                min={todayISO}
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="input-field text-xs font-mono-tech"
              />
              <select
                value={newImp}
                onChange={(e) => setNewImp(e.target.value as ImportanceLevel)}
                className="input-field text-xs"
              >
                {Object.entries(IMPORTANCE_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {isAdmin ? (
                <select
                  value={newAssignee}
                  onChange={(e) => setNewAssignee(e.target.value)}
                  className="input-field text-xs max-w-[220px]"
                >
                  <option value="">Asignar a mí</option>
                  {profiles.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || u.email}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[11px] text-neutral-400">
                  Se agregará como tu sub-entregable personal bajo esta tarea.
                </span>
              )}
              <button type="submit" className="btn-primary py-1.5">
                Añadir sub-entregable
              </button>
            </div>
          </form>
        </CollapseSection>
      </section>

      {/* Canvas de bloques híbrido de la tarea */}
      {taskPage && (
        <section className="space-y-3 pt-4 border-t border-neutral-200 dark:border-[#263D37]">
          <span className="label-tech">Documento y notas de la tarea</span>
          <BlockEditor
            key={taskPage.id}
            pageId={taskPage.id}
            initialBlocks={taskPage.blocks || []}
            hostScope="project"
            hostProjectId={projectId}
          />
        </section>
      )}
    </div>
  );
}
