"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import { useToast } from "@/components/layout/ToastProvider";
import Modal from "@/components/ui/Modal";
import { getMinDueDate, IMPORTANCE_META, validateScheduleDates } from "@/lib/domain";
import { getTodayISO } from "@/lib/utils";
import type { ImportanceLevel, Profile, Task } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { CollapseSection } from "@/lib/motion/primitives";

interface CreateCalendarTaskModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (task: { due_date: string | null }) => void;
  projects: { id: string; title: string; client_name?: string }[];
  profiles: Profile[];
  defaultDate?: string;
  defaultProjectId?: string;
  defaultAssigneeId?: string;
}

export default function CreateCalendarTaskModal({
  open,
  onClose,
  onCreated,
  projects,
  profiles,
  defaultDate,
  defaultProjectId = "",
  defaultAssigneeId = "",
}: CreateCalendarTaskModalProps) {
  const toast = useToast();
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [importance, setImportance] = useState<ImportanceLevel>("media");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState(defaultDate || getTodayISO());
  const [reviewerId, setReviewerId] = useState("");
  const [observations, setObservations] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const todayISO = getTodayISO();
    setProjectId(defaultProjectId || projects[0]?.id || "");
    setTitle("");
    setDescription("");
    setImportance("media");
    setStartDate("");
    setDueDate(defaultDate && defaultDate >= todayISO ? defaultDate : todayISO);
    setReviewerId("");
    setObservations("");
    setAssigneeIds(defaultAssigneeId ? [defaultAssigneeId] : []);
  }, [open, defaultDate, defaultProjectId, defaultAssigneeId, projects]);

  if (!open) return null;

  const todayISO = getTodayISO();
  const minDueDate = getMinDueDate(startDate, todayISO);
  const dateCheck = validateScheduleDates({
    startDate: startDate || null,
    dueDate: dueDate || null,
    todayISO,
    forbidPastDue: true,
  });

  const toggleAssignee = (uid: string) => {
    setAssigneeIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || !title.trim()) return;
    if (!dateCheck.ok) {
      toast.error("Fechas inválidas", dateCheck.error);
      return;
    }
    setSaving(true);
    try {
      const { task } = await apiFetch<{ task: Task }>(
        `/api/projects/${projectId}/tasks`,
        {
          method: "POST",
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim(),
            importance,
            start_date: startDate || null,
            due_date: dueDate || null,
            reviewer_id: reviewerId || null,
            observations: observations.trim(),
            assignee_ids: assigneeIds,
          }),
        }
      );
      toast.success("Tarea creada", task.title);
      onCreated({ due_date: task.due_date });
      onClose();
    } catch (err) {
      toast.error("No se pudo crear la tarea", (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const activeUsers = profiles.filter((u) => u.is_active);

  const isDirty = Boolean(title.trim() || description.trim() || observations.trim());

  return (
    <Modal
      open={open}
      onClose={onClose}
      closeDisabled={saving}
      hasUnsavedChanges={isDirty}
      ariaLabelledBy="calendar-task-modal-title"
      panelClassName="w-full max-w-xl max-h-[90vh] overflow-y-auto card-flat shadow-xl"
    >
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-[#263D37]">
          <div>
            <p className="text-[10px] font-mono-tech uppercase tracking-widest text-[#0F5C4D] dark:text-emerald-400">
              Calendario · Tareas y Entregas
            </p>
            <h2
              id="calendar-task-modal-title"
              className="text-base font-bold uppercase tracking-tight text-neutral-950 dark:text-white"
            >
              Nueva tarea
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
            aria-label="Cerrar modal"
          >
            <AppIcon name="close" size={20} />
          </button>
        </div>

        {projects.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-sm font-semibold text-neutral-900 dark:text-white">
              Primero crea un proyecto
            </p>
            <p className="text-xs text-neutral-500">
              Toda tarea debe pertenecer a un proyecto para aparecer en el calendario.
            </p>
            <Link href="/admin/dashboard" className="btn-primary">
              Ir al Dashboard de Proyectos
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="cal-task-proj" className="label-tech">
                  Proyecto
                </label>
                <select
                  id="cal-task-proj"
                  required
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="input-field text-xs"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.client_name ? `${p.client_name} · ${p.title}` : p.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="cal-task-imp" className="label-tech">
                  Importancia
                </label>
                <select
                  id="cal-task-imp"
                  value={importance}
                  onChange={(e) => setImportance(e.target.value as ImportanceLevel)}
                  className="input-field text-xs"
                >
                  {Object.entries(IMPORTANCE_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="cal-task-title" className="label-tech">
                Título de la tarea
              </label>
              <input
                id="cal-task-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Entrega de modelo estacionamientos CDM"
                className="input-field text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="cal-task-start" className="label-tech">
                  Fecha inicio
                </label>
                <input
                  id="cal-task-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setStartDate(v);
                    if (dueDate && v && dueDate < v) {
                      setDueDate(getMinDueDate(v, todayISO) || v);
                    }
                  }}
                  className="input-field text-xs font-mono-tech"
                />
              </div>
              <div>
                <label htmlFor="cal-task-due" className="label-tech">
                  Fecha de entrega
                </label>
                <input
                  id="cal-task-due"
                  type="date"
                  min={minDueDate}
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="input-field text-xs font-mono-tech"
                />
              </div>
              <div>
                <label htmlFor="cal-task-rev" className="label-tech">
                  Revisor / Coord.
                </label>
                <select
                  id="cal-task-rev"
                  value={reviewerId}
                  onChange={(e) => setReviewerId(e.target.value)}
                  className="input-field text-xs"
                >
                  <option value="">Sin revisor</option>
                  {activeUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name || u.email}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <CollapseSection open={!dateCheck.ok}>
              <p className="text-xs text-[#B91C1C] dark:text-red-400">
                {!dateCheck.ok ? dateCheck.error : ""}
              </p>
            </CollapseSection>

            <div>
              <span className="label-tech">Asignar colaboradores</span>
              <div className="flex flex-wrap gap-1.5">
                {activeUsers.map((u) => {
                  const active = assigneeIds.includes(u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggleAssignee(u.id)}
                      className={`px-2.5 py-1 border text-xs transition ${
                        active
                          ? "border-[#0F5C4D] bg-[#0F5C4D]/10 text-[#0F5C4D] dark:text-emerald-300 font-semibold"
                          : "border-neutral-200 dark:border-[#263D37] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-900/[0.04] dark:hover:bg-white/[0.05]"
                      }`}
                    >
                      {u.full_name || u.email}
                      {u.department ? ` · ${u.department}` : ""}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="cal-task-desc" className="label-tech">
                Descripción (opcional)
              </label>
              <textarea
                id="cal-task-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Alcance o criterios de entrega…"
                className="input-field text-xs"
              />
            </div>

            <div>
              <label htmlFor="cal-task-obs" className="label-tech">
                Observaciones / Compromiso (opcional)
              </label>
              <input
                id="cal-task-obs"
                value={observations}
                onChange={(e) => setObservations(e.target.value)}
                placeholder="Ej. Reunión de revisión martes 2:30 pm"
                className="input-field text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={onClose} className="btn-secondary">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !dateCheck.ok}
                className="btn-primary disabled:opacity-50"
              >
                {saving ? "Creando…" : "Crear tarea"}
              </button>
            </div>
          </form>
        )}
    </Modal>
  );
}
