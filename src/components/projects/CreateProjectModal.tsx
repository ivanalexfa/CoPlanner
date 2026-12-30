"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import Modal from "@/components/ui/Modal";
import {
  getMinDueDate,
  IMPORTANCE_META,
  PROJECT_PHASE_META,
  PROJECT_PLATFORM_META,
  PROJECT_STATUS_META,
  validateScheduleDates,
} from "@/lib/domain";
import { getInitials, getTodayISO } from "@/lib/utils";
import type {
  ImportanceLevel,
  Project,
  ProjectPhase,
  ProjectPlatform,
  ProjectRole,
  ProjectStatus,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { CollapseSection } from "@/lib/motion/primitives";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { EASE_OUT, REDUCED_FADE } from "@/lib/motion/transitions";

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (project: Project) => void;
}

export default function CreateProjectModal({
  open,
  onClose,
  onCreated,
}: CreateProjectModalProps) {
  const { profile, profiles, refreshWorkspace } = useWorkspace();
  const toast = useToast();
  const reduced = useReducedMotion();
  const [roles, setRoles] = useState<ProjectRole[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [clientName, setClientName] = useState("");
  const [phase, setPhase] = useState<ProjectPhase>("diseno");
  const [platform, setPlatform] = useState<ProjectPlatform>("revit");
  const [activity, setActivity] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("planificacion");
  const [importance, setImportance] = useState<ImportanceLevel>("media");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    apiFetch<{ roles: ProjectRole[] }>("/api/roles")
      .then((data) => setRoles(data.roles || []))
      .catch(() => undefined);
  }, [open]);

  if (!open) return null;

  const toggleMember = (userId: string) => {
    setSelectedMembers((prev) => {
      const next = { ...prev };
      if (userId in next) {
        delete next[userId];
      } else {
        next[userId] = roles[0]?.id ?? "";
      }
      return next;
    });
  };

  const todayISO = getTodayISO();
  const isClosedStatus = status === "completado" || status === "cancelado";
  const minDueDate = getMinDueDate(startDate, isClosedStatus ? null : todayISO);
  const dateCheck = validateScheduleDates({
    startDate: startDate || null,
    dueDate: dueDate || null,
    todayISO,
    forbidPastDue: !isClosedStatus,
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !title.trim()) return;
    if (!dateCheck.ok) {
      toast.error("Fechas inválidas", dateCheck.error);
      return;
    }
    setSaving(true);
    try {
      const members = Object.entries(selectedMembers).map(([userId, roleId]) => ({
        userId,
        roleId: roleId || null,
      }));
      const { project } = await apiFetch<{ project: Project }>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          client_name: clientName.trim(),
          phase,
          platform,
          activity: activity.trim(),
          status_note: statusNote.trim(),
          status,
          importance,
          start_date: startDate || null,
          due_date: dueDate || null,
          members,
        }),
      });

      toast.success("Proyecto creado", project.title);
      setTitle("");
      setDescription("");
      setClientName("");
      setPhase("diseno");
      setPlatform("revit");
      setActivity("");
      setStatusNote("");
      setStatus("planificacion");
      setImportance("media");
      setStartDate("");
      setDueDate("");
      setSelectedMembers({});
      await refreshWorkspace();
      onCreated(project);
      onClose();
    } catch (err) {
      toast.error("No se pudo crear el proyecto", (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const isDirty = Boolean(
    title.trim() ||
      description.trim() ||
      clientName.trim() ||
      activity.trim() ||
      statusNote.trim() ||
      Object.keys(selectedMembers).length > 0
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      closeDisabled={saving}
      hasUnsavedChanges={isDirty}
      ariaLabelledBy="create-project-modal-title"
      panelClassName="w-full max-w-2xl max-h-[90vh] overflow-y-auto card-flat shadow-xl"
    >
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-[#263D37]">
          <div>
            <p className="text-[10px] font-mono-tech uppercase tracking-widest text-[#0F5C4D] dark:text-emerald-400">
              Gestión de proyectos
            </p>
            <h2
              id="create-project-modal-title"
              className="text-base font-bold uppercase tracking-tight text-neutral-950 dark:text-white"
            >
              Nuevo proyecto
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="proj-title" className="label-tech">
                Título del proyecto
              </label>
              <input
                id="proj-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Torre Norte / Proyecto Alpha"
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="proj-client" className="label-tech">
                Cliente
              </label>
              <input
                id="proj-client"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ej. Constructora Norte, Estudio A…"
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="proj-phase" className="label-tech">
                Fase
              </label>
              <select
                id="proj-phase"
                value={phase}
                onChange={(e) => setPhase(e.target.value as ProjectPhase)}
                className="input-field"
              >
                {Object.entries(PROJECT_PHASE_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="proj-platform" className="label-tech">
                Plataforma
              </label>
              <select
                id="proj-platform"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as ProjectPlatform)}
                className="input-field"
              >
                {Object.entries(PROJECT_PLATFORM_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="proj-activity" className="label-tech">
                Actividad principal
              </label>
              <input
                id="proj-activity"
                value={activity}
                onChange={(e) => setActivity(e.target.value)}
                placeholder="Ej. Diseño/Modelado, Planos Taller, PCC…"
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="proj-status-note" className="label-tech">
                Nota corta de estado
              </label>
              <input
                id="proj-status-note"
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Ej. En revisión de interferencias / espera arq."
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="proj-desc" className="label-tech">
                Descripción / Alcance
              </label>
              <input
                id="proj-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Objetivo principal y contexto…"
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="proj-status" className="label-tech">
                Estado inicial
              </label>
              <select
                id="proj-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="input-field"
              >
                {Object.entries(PROJECT_STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="proj-imp" className="label-tech">
                Importancia
              </label>
              <select
                id="proj-imp"
                value={importance}
                onChange={(e) => setImportance(e.target.value as ImportanceLevel)}
                className="input-field"
              >
                {Object.entries(IMPORTANCE_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="proj-start" className="label-tech">
                Inicio
              </label>
              <input
                id="proj-start"
                type="date"
                value={startDate}
                onChange={(e) => {
                  const v = e.target.value;
                  setStartDate(v);
                  if (dueDate && v && dueDate < v) {
                    setDueDate(getMinDueDate(v, isClosedStatus ? null : todayISO) || v);
                  }
                }}
                className="input-field font-mono-tech text-xs"
              />
            </div>
            <div>
              <label htmlFor="proj-due" className="label-tech">
                Fecha de entrega
              </label>
              <input
                id="proj-due"
                type="date"
                min={minDueDate}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="input-field font-mono-tech text-xs"
              />
            </div>
          </div>

          <CollapseSection open={!dateCheck.ok}>
            <p className="text-xs text-[#B91C1C] dark:text-red-400">
              {!dateCheck.ok ? dateCheck.error : ""}
            </p>
          </CollapseSection>

          <div>
            <span className="label-tech">Asignar usuarios y rol por proyecto</span>
            <div className="border border-neutral-200 dark:border-[#263D37] rounded-sm divide-y divide-neutral-100 dark:divide-[#263D37] max-h-52 overflow-y-auto">
              {profiles.filter((u) => u.is_active).map((u) => {
                const checked = u.id in selectedMembers;
                return (
                  <div
                    key={u.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 hover:bg-neutral-50 dark:hover:bg-[#1C2E29]/40"
                  >
                    <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-[180px]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMember(u.id)}
                        className="rounded-sm border-neutral-300 text-[#0F5C4D] focus:ring-[#0F5C4D] dark:border-[#263D37] dark:text-emerald-500 dark:focus:ring-emerald-400"
                      />
                      <span className="w-6 h-6 rounded-sm bg-[#0F5C4D] text-white text-[10px] font-mono-tech font-semibold flex items-center justify-center">
                        {getInitials(u.full_name, u.email)}
                      </span>
                      <span className="text-xs font-medium text-neutral-900 dark:text-white truncate">
                        {u.full_name || u.email}
                      </span>
                    </label>
                    <AnimatePresence initial={false}>
                      {checked && (
                        <m.div
                          key="role-select"
                          initial={reduced ? { opacity: 0 } : { opacity: 0, x: 8 }}
                          animate={
                            reduced
                              ? { opacity: 1, transition: REDUCED_FADE }
                              : { opacity: 1, x: 0, transition: { duration: 0.16, ease: EASE_OUT } }
                          }
                          exit={
                            reduced
                              ? { opacity: 0, transition: REDUCED_FADE }
                              : { opacity: 0, x: 8, transition: { duration: 0.12, ease: "easeIn" } }
                          }
                        >
                          <select
                            value={selectedMembers[u.id]}
                            onChange={(e) =>
                              setSelectedMembers((prev) => ({
                                ...prev,
                                [u.id]: e.target.value,
                              }))
                            }
                            className="input-field py-1 text-xs w-44"
                          >
                            {roles.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        </m.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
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
              {saving ? "Creando…" : "Crear proyecto"}
            </button>
          </div>
        </form>
    </Modal>
  );
}
