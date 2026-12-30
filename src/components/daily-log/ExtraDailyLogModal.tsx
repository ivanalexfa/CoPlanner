"use client";

import React, { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { useToast } from "@/components/layout/ToastProvider";
import Modal from "@/components/ui/Modal";
import { dailyLogSchema } from "@/lib/schemas";
import { BLOCKER_CATEGORY_LABEL, OUTCOME_META } from "@/lib/domain";
import { getTodayISO, normalizeEvidenceUrl } from "@/lib/utils";
import type {
  BlockerCategory,
  DailyLogOutcome,
  EvidenceFile,
  EvidenceLink,
  Project,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { CollapseSection, TactilePop } from "@/lib/motion/primitives";

interface ExtraDailyLogModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  defaultDate: string;
  defaultProjectId?: string;
  userId: string;
  projects: Pick<Project, "id" | "title" | "client_name">[];
}

export default function ExtraDailyLogModal({
  open,
  onClose,
  onSaved,
  defaultDate,
  defaultProjectId = "",
  userId,
  projects,
}: ExtraDailyLogModalProps) {
  const toast = useToast();
  const todayISO = getTodayISO();

  const [logDate, setLogDate] = useState(defaultDate || todayISO);
  const [projectId, setProjectId] = useState(defaultProjectId);
  const [extraTaskTitle, setExtraTaskTitle] = useState("");
  const [affectedFile, setAffectedFile] = useState("");
  const [outcome, setOutcome] = useState<DailyLogOutcome>("cumplido");
  const [reason, setReason] = useState("");
  const [blocker, setBlocker] = useState<BlockerCategory>("ninguno");
  const [notes, setNotes] = useState("");
  const [links, setLinks] = useState<EvidenceLink[]>([]);
  const [files, setFiles] = useState<EvidenceFile[]>([]);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!open) return;
    setLogDate(defaultDate || todayISO);
    setProjectId(defaultProjectId || "");
    setExtraTaskTitle("");
    setAffectedFile("");
    setOutcome("cumplido");
    setReason("");
    setBlocker("ninguno");
    setNotes("");
    setLinks([]);
    setFiles([]);
    setLinkLabel("");
    setLinkUrl("");
    setErrorMsg("");
  }, [open, defaultDate, defaultProjectId, todayISO]);

  if (!open) return null;

  const isFutureDate = logDate > todayISO;
  const effectiveOutcome: DailyLogOutcome = isFutureDate ? "cumplido" : outcome;
  const needsReason =
    effectiveOutcome === "parcial" || effectiveOutcome === "no_cumplido";

  const fileUrl = (path: string) =>
    `/api/files/log-evidences/${path.split("/").map(encodeURIComponent).join("/")}`;

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bucket", "log-evidences");
      formData.append("folder", `${projectId || "general"}/${userId}`);
      const saved = await apiFetch<{ path: string; fileName: string; size: number }>(
        "/api/uploads",
        { method: "POST", body: formData }
      );
      setFiles((prev) => [
        ...prev,
        {
          name: file.name,
          path: saved.path,
          size: saved.size,
          mimeType: file.type || "application/octet-stream",
        },
      ]);
      toast.success("Evidencia adjunta", file.name);
    } catch (err) {
      toast.error("No se pudo subir la evidencia", (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleAddLink = () => {
    const normalized = normalizeEvidenceUrl(linkUrl);
    if (!normalized) {
      toast.error("Enlace inválido", "Ingresa una URL válida (ej. https://enlace.com o www.enlace.com).");
      return;
    }
    setLinks((prev) => [
      ...prev,
      { label: linkLabel.trim() || normalized, url: normalized },
    ]);
    setLinkLabel("");
    setLinkUrl("");
    setErrorMsg("");
  };

  const handleLinkKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddLink();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    let effectiveLinks = links;
    if (linkUrl.trim()) {
      const normalized = normalizeEvidenceUrl(linkUrl);
      if (!normalized) {
        setErrorMsg("El enlace de evidencia no es válido. Usa https://enlace.com o www.enlace.com.");
        return;
      }
      effectiveLinks = [
        ...links,
        { label: linkLabel.trim() || normalized, url: normalized },
      ];
    } else if (linkLabel.trim()) {
      setErrorMsg("Ingresaste una etiqueta de enlace sin URL. Agrega el enlace o deja ambos campos vacíos.");
      return;
    }

    const parsed = dailyLogSchema.safeParse({
      is_extra: true,
      project_id: projectId || null,
      task_id: null,
      deliverable_id: null,
      extra_task_title: extraTaskTitle,
      affected_file: affectedFile,
      log_date: logDate,
      outcome: effectiveOutcome,
      reason,
      blocker_category: blocker,
      notes,
      evidence_links: effectiveLinks,
    });

    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message || "Revisa los campos obligatorios.");
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/api/daily-logs", {
        method: "POST",
        body: JSON.stringify({
          is_extra: true,
          project_id: parsed.data.project_id,
          task_id: null,
          deliverable_id: null,
          extra_task_title: parsed.data.extra_task_title,
          affected_file: parsed.data.affected_file,
          log_date: parsed.data.log_date,
          outcome: parsed.data.outcome,
          reason: parsed.data.reason,
          blocker_category: parsed.data.blocker_category,
          notes: parsed.data.notes,
          evidence_links: parsed.data.evidence_links,
          evidence_files: files,
        }),
      });
      setLinks(parsed.data.evidence_links);
      setLinkLabel("");
      setLinkUrl("");
      toast.success("Bitácora extra guardada", parsed.data.extra_task_title);
      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg((err as Error).message || "No se pudo guardar la bitácora extra.");
    } finally {
      setSaving(false);
    }
  };

  const isDirty = Boolean(
    extraTaskTitle.trim() ||
      affectedFile.trim() ||
      reason.trim() ||
      notes.trim() ||
      files.length > 0 ||
      links.length > 0 ||
      linkLabel.trim() ||
      linkUrl.trim() ||
      (projectId && projectId !== (defaultProjectId || ""))
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      closeDisabled={saving}
      hasUnsavedChanges={isDirty}
      ariaLabelledBy="extra-log-modal-title"
      panelClassName="w-full max-w-xl max-h-[90vh] overflow-y-auto card-flat shadow-xl"
    >
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-[#263D37]">
          <div>
            <p className="text-[10px] font-mono-tech uppercase tracking-widest text-[#0F5C4D] dark:text-emerald-400 font-semibold">
              Trabajo no programado · Apoyo
            </p>
            <h2
              id="extra-log-modal-title"
              className="text-base font-bold uppercase tracking-tight text-neutral-950 dark:text-white"
            >
              Registrar bitácora extra
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
            aria-label="Cerrar modal"
          >
            <AppIcon name="close" size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
            Usa este registro para documentar cambios, correcciones o apoyo en tareas que no estaban asignadas en tu plan del día, indicando qué archivo o carpeta manipulaste.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="extra-date" className="label-tech">
                Fecha
              </label>
              <input
                id="extra-date"
                type="date"
                required
                value={logDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setLogDate(val);
                  if (val > todayISO) setOutcome("cumplido");
                }}
                className="input-field font-mono-tech text-xs"
              />
            </div>

            <div>
              <label htmlFor="extra-project" className="label-tech">
                Proyecto (opcional)
              </label>
              <select
                id="extra-project"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="input-field pl-2.5 pr-8 text-xs"
              >
                <option value="">Trabajo general / sin proyecto</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.client_name ? `${p.client_name} · ${p.title}` : p.title}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-1">
                Si seleccionas un proyecto, esta bitácora aparecerá también en sus entregas y bitácoras.
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="extra-title" className="label-tech">
              Tarea o actividad realizada *
            </label>
            <input
              id="extra-title"
              type="text"
              required
              value={extraTaskTitle}
              onChange={(e) => setExtraTaskTitle(e.target.value)}
              placeholder="Ej. Actualización de planos nivel 2 en apoyo a modelado"
              className="input-field text-xs"
            />
          </div>

          <div>
            <label htmlFor="extra-file" className="label-tech">
              Archivo o carpeta manipulado (opcional)
            </label>
            <input
              id="extra-file"
              type="text"
              value={affectedFile}
              onChange={(e) => setAffectedFile(e.target.value)}
              placeholder="Ej. \\Servidor\Proyectos\Torre_Norte\Nivel2_Rev4.rvt"
              className="input-field font-mono-tech text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <span className="label-tech">Resultado</span>
            {isFutureDate && (
              <p className="text-[11px] text-[#0F5C4D] dark:text-emerald-400">
                En fechas futuras solo se registran entregas ya completadas (Cumplido).
              </p>
            )}
            <div className="grid grid-cols-3 gap-2">
              {(["cumplido", "parcial", "no_cumplido"] as DailyLogOutcome[]).map((opt) => {
                const meta = OUTCOME_META[opt];
                const active = effectiveOutcome === opt;
                const disabledOpt = isFutureDate && opt !== "cumplido";
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={disabledOpt}
                    onClick={() => setOutcome(opt)}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 border text-xs font-semibold transition-[background-color,border-color,color] duration-150 disabled:opacity-40 disabled:cursor-not-allowed ${
                      active
                        ? `${meta.badgeClass} ring-1 ring-current`
                        : "bg-white dark:bg-[#14211E] border-neutral-200 dark:border-[#263D37] text-neutral-600 dark:text-neutral-300"
                    }`}
                  >
                    <TactilePop active={active}>
                      <AppIcon name={meta.icon} size={16} />
                    </TactilePop>
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <CollapseSection open={needsReason}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-0.5">
              <div className="sm:col-span-2">
                <label htmlFor="extra-reason" className="label-tech text-[#B91C1C] dark:text-red-400">
                  Causa / ¿Por qué? (Obligatorio)
                </label>
                <textarea
                  id="extra-reason"
                  rows={2}
                  required={needsReason}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explica qué quedó pendiente o cuál fue el impedimento…"
                  className="input-field text-xs"
                />
              </div>
              <div>
                <label htmlFor="extra-blocker" className="label-tech">
                  Categoría
                </label>
                <select
                  id="extra-blocker"
                  value={blocker}
                  onChange={(e) => setBlocker(e.target.value as BlockerCategory)}
                  className="input-field pl-2.5 pr-8 text-xs"
                >
                  {Object.entries(BLOCKER_CATEGORY_LABEL).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CollapseSection>

          <div>
            <label htmlFor="extra-notes" className="label-tech">
              Detalle de cambios realizados (opcional)
            </label>
            <textarea
              id="extra-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Qué se modificó, por qué se tomó la tarea o de qué colaborador era originalmente…"
              className="input-field text-xs"
            />
          </div>

          <div className="space-y-2.5">
            <span className="label-tech">Evidencias (opcional)</span>
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn-secondary py-1.5 px-2.5 text-[11px] cursor-pointer">
                <AppIcon name="upload" size={16} />
                {uploading ? "Subiendo…" : "Adjuntar archivo"}
                <input
                  type="file"
                  className="sr-only"
                  disabled={uploading}
                  onChange={handleUploadFile}
                />
              </label>
              <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Archivos, capturas o PDF
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                onKeyDown={handleLinkKeyDown}
                placeholder="Etiqueta"
                className="input-field py-1.5 text-xs w-full sm:w-32 shrink-0"
              />
              <input
                type="text"
                inputMode="url"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={handleLinkKeyDown}
                placeholder="https://enlace… o www.enlace.com"
                className="input-field py-1.5 text-xs flex-1 min-w-0"
              />
              <button
                type="button"
                onClick={handleAddLink}
                className="btn-secondary py-1.5 px-3 text-[11px] shrink-0"
              >
                Añadir
              </button>
            </div>

            {(files.length > 0 || links.length > 0) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {files.map((f, idx) => (
                  <span
                    key={f.path}
                    className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#14211E] text-[11px]"
                  >
                    <a
                      href={fileUrl(f.path)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:underline max-w-[160px] truncate"
                    >
                      {f.name}
                    </a>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-neutral-500 hover:text-[#B91C1C] dark:hover:text-red-400"
                    >
                      <AppIcon name="close" size={14} />
                    </button>
                  </span>
                ))}
                {links.map((l, idx) => (
                  <span
                    key={`${l.url}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#14211E] text-[11px]"
                  >
                    <a
                      href={normalizeEvidenceUrl(l.url) || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={l.url}
                      className="hover:underline max-w-[160px] truncate"
                    >
                      {l.label}
                    </a>
                    <button
                      type="button"
                      onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-neutral-500 hover:text-[#B91C1C] dark:hover:text-red-400"
                    >
                      <AppIcon name="close" size={14} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <CollapseSection open={Boolean(errorMsg)}>
            <p className="text-xs text-[#B91C1C] dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2">
              {errorMsg}
            </p>
          </CollapseSection>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Guardando…" : "Guardar bitácora extra"}
            </button>
          </div>
        </form>
    </Modal>
  );
}
