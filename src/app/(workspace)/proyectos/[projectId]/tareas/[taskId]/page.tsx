"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { apiFetch } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import BlockEditor from "@/components/editor/BlockEditor";
import { REDUCED_FADE, SPRING_PANEL } from "@/lib/motion/transitions";
import {
  canDeleteDeliverable,
  canEditDeliverableDeadline,
  getMinDueDate,
  IMPORTANCE_META,
  isValidISODate,
  OUTCOME_META,
  TASK_STATUS_META,
  validateScheduleDates,
} from "@/lib/domain";
import { formatShortDate, getTodayISO } from "@/lib/utils";
import type {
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
  const [loading, setLoading] = useState(true);

  // Nuevo entregable
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState(getTodayISO());
  const [newImp, setNewImp] = useState<ImportanceLevel>("media");
  const [newAssignee, setNewAssignee] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{
        project: Project | null;
        task: Task | null;
        page: PageRecord | null;
        assignees: string[];
        deliverables: Deliverable[];
      }>(`/api/tasks/${taskId}`);
      setProject(data.project);
      setTask(data.task);
      setTaskPage(data.page);
      setAssignees(data.assignees || []);
      setDeliverables(data.deliverables || []);
    } catch {
      setTask(null);
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const profMap = new Map<string, Profile>(profiles.map((u) => [u.id, u]));
  const isAssignedToTask = profile ? assignees.includes(profile.id) : false;
  const canCreateDeliverable = isAdmin || isAssignedToTask;

  const todayISO = getTodayISO();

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

      {/* Sub-tareas / Entregables diarios */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-widest font-mono-tech text-neutral-900 dark:text-white">
            Sub-tareas y entregables diarios ({deliverables.length})
          </h2>
          <Link
            href="/mi-dia"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] dark:text-emerald-400 hover:underline"
          >
            Ir a bitácora
            <AppIcon name="arrow_forward" size={14} />
          </Link>
        </div>

        <div className="card-flat divide-y divide-neutral-100 dark:divide-[#263D37] overflow-hidden">
          {deliverables.length === 0 ? (
            <p className="p-4 text-xs text-neutral-400">
              No hay entregables diarios desglosados aún.
            </p>
          ) : (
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
          )}
        </div>

        {canCreateDeliverable && (
          <form onSubmit={handleAddDeliverable} className="card-flat p-4 space-y-3">
            <span className="label-tech mb-0">Añadir entregable corto / diario</span>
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
                  Se agregará como tu entregable personal bajo esta tarea.
                </span>
              )}
              <button type="submit" className="btn-primary py-1.5">
                Añadir entregable
              </button>
            </div>
          </form>
        )}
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
