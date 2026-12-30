"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import { useToast } from "@/components/layout/ToastProvider";
import { dailyLogSchema } from "@/lib/schemas";
import { BLOCKER_CATEGORY_LABEL, IMPORTANCE_META, OUTCOME_META } from "@/lib/domain";
import { formatDateTime, formatShortDate, getTodayISO, normalizeEvidenceUrl, safeUrl } from "@/lib/utils";
import type {
  BlockerCategory,
  DailyLog,
  DailyLogOutcome,
  EvidenceFile,
  EvidenceLink,
  ImportanceLevel,
  Project,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { CollapseSection, TactilePop } from "@/lib/motion/primitives";

export interface DailyWorkItem {
  kind: "task" | "deliverable" | "extra";
  id: string;
  projectId: string | null;
  taskId: string | null;
  deliverableId: string | null;
  title: string;
  description: string;
  date: string | null;
  importance: ImportanceLevel;
  isLocked: boolean;
  taskTitle: string;
  projectTitle: string;
  affectedFile?: string;
}

interface DailyLogCardProps {
  item: DailyWorkItem;
  logDate: string;
  userId: string;
  existingLog?: DailyLog | null;
  projects?: Pick<Project, "id" | "title" | "client_name">[];
  onSaved: () => void;
  compact?: boolean;
  defaultExpanded?: boolean;
  mode?: "task" | "log";
  isFutureDate?: boolean;
}

export default function DailyLogCard({
  item,
  logDate,
  userId,
  existingLog,
  projects = [],
  onSaved,
  compact = false,
  defaultExpanded = false,
  mode = "task",
  isFutureDate: isFutureDateProp,
}: DailyLogCardProps) {
  const isFutureDate = isFutureDateProp ?? logDate > getTodayISO();
  const toast = useToast();
  const [outcome, setOutcome] = useState<DailyLogOutcome>(
    existingLog?.outcome || "cumplido"
  );
  const [reason, setReason] = useState(existingLog?.reason || "");
  const [blocker, setBlocker] = useState<BlockerCategory>(
    existingLog?.blocker_category || "ninguno"
  );
  const [notes, setNotes] = useState(existingLog?.notes || "");
  const [selectedProjectId, setSelectedProjectId] = useState(
    existingLog?.project_id || item.projectId || ""
  );
  const [extraTitle, setExtraTitle] = useState(
    existingLog?.extra_task_title || item.title || ""
  );
  const [affectedFile, setAffectedFile] = useState(
    existingLog?.affected_file || item.affectedFile || ""
  );
  const [links, setLinks] = useState<EvidenceLink[]>(existingLog?.evidence_links || []);
  const [files, setFiles] = useState<EvidenceFile[]>(existingLog?.evidence_files || []);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded));

  const fileUrl = (path: string) =>
    `/api/files/log-evidences/${path.split("/").map(encodeURIComponent).join("/")}`;

  useEffect(() => {
    setOutcome(existingLog?.outcome || "cumplido");
    setReason(existingLog?.reason || "");
    setBlocker(existingLog?.blocker_category || "ninguno");
    setNotes(existingLog?.notes || "");
    setSelectedProjectId(existingLog?.project_id || item.projectId || "");
    setExtraTitle(existingLog?.extra_task_title || item.title || "");
    setAffectedFile(existingLog?.affected_file || item.affectedFile || "");
    setLinks(existingLog?.evidence_links || []);
    setFiles(existingLog?.evidence_files || []);
  }, [existingLog, logDate, isFutureDate, item.projectId, item.title, item.affectedFile]);

  const isExtra = item.kind === "extra" || Boolean(existingLog?.is_extra);
  const itemHref =
    item.projectId && item.taskId
      ? `/proyectos/${item.projectId}/tareas/${item.taskId}`
      : item.projectId
        ? `/proyectos/${item.projectId}?tab=bitacoras`
        : null;

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bucket", "log-evidences");
      formData.append("folder", `${(isExtra ? selectedProjectId : item.projectId) || "general"}/${userId}`);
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

    const effectiveProjectId = isExtra ? selectedProjectId || null : item.projectId;

    const parsed = dailyLogSchema.safeParse({
      is_extra: isExtra,
      project_id: effectiveProjectId,
      task_id: item.taskId,
      deliverable_id: item.deliverableId,
      extra_task_title: isExtra ? extraTitle : "",
      affected_file: isExtra ? affectedFile : "",
      log_date: logDate,
      outcome,
      reason,
      blocker_category: blocker,
      notes,
      evidence_links: effectiveLinks,
    });

    if (!parsed.success) {
      const firstErr = parsed.error.issues[0]?.message || "Revisa los campos obligatorios.";
      setErrorMsg(firstErr);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        outcome: parsed.data.outcome,
        reason: parsed.data.reason,
        blocker_category: parsed.data.blocker_category,
        notes: parsed.data.notes,
        evidence_links: parsed.data.evidence_links,
        evidence_files: files,
        ...(isExtra
          ? {
              project_id: effectiveProjectId,
              extra_task_title: parsed.data.extra_task_title,
              affected_file: parsed.data.affected_file,
            }
          : {}),
      };

      if (existingLog) {
        const res = await apiFetch<{ taskAutoCompleted?: boolean }>(
          `/api/daily-logs/${existingLog.id}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          }
        );
        toast.success(
          "Bitácora actualizada",
          res?.taskAutoCompleted
            ? "Tarea marcada automáticamente como realizada."
            : "Tu edición quedó registrada en el historial."
        );
      } else {
        const res = await apiFetch<{ taskAutoCompleted?: boolean }>("/api/daily-logs", {
          method: "POST",
          body: JSON.stringify({
            is_extra: isExtra,
            project_id: effectiveProjectId,
            task_id: item.taskId,
            deliverable_id: item.deliverableId,
            log_date: logDate,
            ...payload,
          }),
        });
        toast.success(
          "Reporte guardado",
          res?.taskAutoCompleted
            ? "Tarea marcada automáticamente como realizada."
            : isExtra
              ? extraTitle
              : item.title
        );
      }

      setLinks(parsed.data.evidence_links);
      setLinkLabel("");
      setLinkUrl("");
      setExpanded(false);
      onSaved();
    } catch (err) {
      setErrorMsg((err as Error).message || "No se pudo guardar el reporte.");
    } finally {
      setSaving(false);
    }
  };

  const imp = IMPORTANCE_META[item.importance];
  const savedBadge = existingLog ? OUTCOME_META[existingLog.outcome] : null;
  const needsReason = outcome === "parcial" || outcome === "no_cumplido";
  const kindBadge =
    item.kind === "extra"
      ? {
          label: "Bitácora extra",
          cls: "bg-neutral-50/75 text-neutral-700 border-neutral-200/90 border-l-2 border-l-slate-500 dark:bg-[#162420] dark:text-neutral-200 dark:border-[#263D37] dark:border-l-slate-400",
        }
      : item.kind === "task"
        ? {
            label: "Tarea",
            cls: "bg-neutral-50/75 text-neutral-600 border-neutral-200/90 dark:bg-[#162420] dark:text-neutral-300 dark:border-[#263D37]",
          }
        : {
            label: "Entregable",
            cls: "bg-neutral-50/75 text-[#0F5C4D] border-neutral-200/90 border-l-2 border-l-[#0F5C4D] dark:bg-[#162420] dark:text-emerald-300 dark:border-[#263D37] dark:border-l-emerald-400",
          };

  // Vista compacta para tareas/entregables ya reportados dentro de la pestaña "Tareas"
  if (compact && existingLog && !expanded) {
    const commentCount = existingLog.comments?.length || 0;
    const evidenceCount =
      (existingLog.evidence_files?.length || 0) +
      (existingLog.evidence_links?.length || 0);
    return (
      <div className="card-flat px-3.5 py-2.5 bg-neutral-50/70 dark:bg-[#0E1715]/40 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
          {savedBadge && (
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold shrink-0 ${savedBadge.badgeClass}`}
            >
              <AppIcon name={savedBadge.icon} size={14} />
              {savedBadge.label}
            </span>
          )}
          {isExtra && (
            <span
              className={`inline-flex items-center px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold shrink-0 ${kindBadge.cls}`}
            >
              Extra
            </span>
          )}
          {itemHref ? (
            <Link
              href={itemHref}
              className={`text-xs font-medium truncate hover:text-[#0F5C4D] dark:hover:text-emerald-400 transition ${
                existingLog.outcome === "cumplido"
                  ? "line-through text-neutral-500 dark:text-neutral-400"
                  : "text-neutral-800 dark:text-neutral-200"
              }`}
            >
              {item.title}
            </Link>
          ) : (
            <span className="text-xs font-medium truncate text-neutral-800 dark:text-neutral-200">
              {item.title}
            </span>
          )}
          <span className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400 truncate max-w-[180px]">
            {item.projectTitle}
          </span>
          {evidenceCount > 0 && (
            <span
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#14211E] text-neutral-600 dark:text-neutral-300 text-[10px] font-mono-tech"
              title={`${evidenceCount} evidencia(s) adjunta(s)`}
            >
              <AppIcon name="link" size={12} className="text-[#10B981]" />
              {evidenceCount}
            </span>
          )}
          {commentCount > 0 && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 border border-[#0F5C4D]/30 bg-[#0F5C4D]/[0.06] text-[#0F5C4D] dark:text-emerald-400 text-[10px] font-mono-tech">
              <AppIcon name="chat_bubble" size={12} />
              {commentCount}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="btn-ghost py-1 px-2 text-[11px] shrink-0"
        >
          Ver / Editar
        </button>
      </div>
    );
  }

  return (
    <div className="card-flat overflow-hidden">
      <div className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {mode === "log" && existingLog && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] text-[10px] font-mono-tech uppercase text-neutral-600 dark:text-neutral-300">
                <AppIcon name="event" size={12} />
                {formatShortDate(existingLog.log_date)}
              </span>
            )}
            <span className={`inline-flex items-center px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${kindBadge.cls}`}>
              {kindBadge.label}
            </span>
            {!isExtra && (
              <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${imp.badgeClass}`}>
                {imp.label}
              </span>
            )}
            {itemHref ? (
              <Link
                href={itemHref}
                className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 truncate"
              >
                {item.kind === "extra" || item.kind === "task"
                  ? item.projectTitle
                  : `${item.projectTitle} / ${item.taskTitle}`}
              </Link>
            ) : (
              <span className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400 truncate">
                {item.projectTitle}
              </span>
            )}
            {mode !== "log" && item.date && (
              <span className="inline-flex items-center gap-1 text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                <AppIcon name={item.isLocked ? "lock" : "event"} size={14} />
                {formatShortDate(item.date)}
              </span>
            )}
          </div>

          {itemHref ? (
            <Link
              href={itemHref}
              className="block text-sm font-bold text-neutral-950 dark:text-white hover:text-[#0F5C4D] dark:hover:text-emerald-400 transition"
            >
              {item.title}
            </Link>
          ) : (
            <p className="text-sm font-bold text-neutral-950 dark:text-white">
              {item.title}
            </p>
          )}
          {isExtra && (existingLog?.affected_file || item.affectedFile) && (
            <p className="flex items-center gap-1.5 text-[11px] font-mono-tech text-cyan-800 dark:text-cyan-300 break-all">
              <AppIcon name="folder_open" size={14} className="shrink-0" />
              <span>{existingLog?.affected_file || item.affectedFile}</span>
            </p>
          )}
          {mode !== "log" && item.description && (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {item.description}
            </p>
          )}
          {existingLog?.edited_at && (
            <p className="flex items-center gap-1 text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              <AppIcon name="history" size={12} className="shrink-0" />
              <span>Editado el {formatDateTime(existingLog.edited_at)}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {savedBadge && (
            <span className={`inline-flex items-center gap-1 px-2 py-1 border text-[10px] font-mono-tech uppercase font-semibold ${savedBadge.badgeClass}`}>
              <AppIcon name={savedBadge.icon} size={14} />
              {savedBadge.label}
            </span>
          )}
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="btn-secondary py-1.5 px-2.5 text-[11px]"
          >
            {existingLog
              ? expanded
                ? "Ocultar"
                : "Editar explicación"
              : expanded
                ? "Cerrar"
                : isFutureDate
                  ? "Adelantar entrega"
                  : "Reportar"}
          </button>
        </div>
      </div>

      {/* Detalle estructurado de bitácora (visible en pestaña Bitácoras cuando no se está editando) */}
      <CollapseSection open={Boolean(mode === "log" && existingLog && !expanded)}>
        <div className="px-4 py-3 border-t border-neutral-100 dark:border-[#263D37] space-y-2.5 text-xs">
          {(existingLog?.reason || (existingLog?.blocker_category && existingLog.blocker_category !== "ninguno")) && (
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-mono-tech uppercase tracking-widest text-[#B91C1C] dark:text-red-400 font-semibold">
                  Motivo / bloqueo
                </span>
                {existingLog?.blocker_category && existingLog.blocker_category !== "ninguno" && (
                  <span className="px-1.5 py-0.5 border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-[#B91C1C] dark:text-red-300 text-[10px] font-mono-tech uppercase">
                    {BLOCKER_CATEGORY_LABEL[existingLog.blocker_category] || existingLog.blocker_category}
                  </span>
                )}
              </div>
              {existingLog?.reason && (
                <p className="text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap">
                  {existingLog.reason}
                </p>
              )}
            </div>
          )}

          {existingLog?.notes && (
            <div className="space-y-0.5">
              <span className="block text-[10px] font-mono-tech uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                Notas / avances
              </span>
              <p className="text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap">
                {existingLog.notes}
              </p>
            </div>
          )}

          {((existingLog?.evidence_files?.length || 0) > 0 || (existingLog?.evidence_links?.length || 0) > 0) && (
            <div className="space-y-1">
              <span className="block text-[10px] font-mono-tech uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                Evidencias
              </span>
              <div className="flex flex-wrap gap-2">
                {(existingLog?.evidence_files || []).map((f) => (
                  <a
                    key={f.path}
                    href={fileUrl(f.path)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] text-[11px] hover:border-[#0F5C4D] transition"
                  >
                    <AppIcon name="attach_file" size={14} className="text-[#0F5C4D] dark:text-emerald-400" />
                    <span className="max-w-[180px] truncate">{f.name}</span>
                  </a>
                ))}
                {(existingLog?.evidence_links || []).map((l, idx) => (
                  <a
                    key={`${l.url}-${idx}`}
                    href={safeUrl(l.url) || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={l.url}
                    className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] text-[11px] hover:border-[#10B981] transition"
                  >
                    <AppIcon name="link" size={14} className="text-[#10B981]" />
                    <span className="max-w-[240px] truncate">{l.label}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {!existingLog?.reason &&
            !existingLog?.notes &&
            (!existingLog?.evidence_files || existingLog.evidence_files.length === 0) &&
            (!existingLog?.evidence_links || existingLog.evidence_links.length === 0) && (
              <p className="text-[11px] text-neutral-400 italic">
                Reporte registrado sin notas adicionales.
              </p>
            )}
        </div>
      </CollapseSection>

      {/* Comentarios del Admin visibles siempre */}
      {existingLog?.comments && existingLog.comments.length > 0 && (
        <div className="px-4 py-3 bg-[#0F5C4D]/[0.04] border-t border-neutral-200 dark:border-[#263D37] space-y-2">
          <span className="block text-[10px] font-mono-tech uppercase tracking-widest text-[#0F5C4D] dark:text-emerald-400">
            Comentarios de administración
          </span>
          {existingLog.comments.map((c) => (
            <div key={c.id} className="text-xs space-y-0.5">
              <p className="text-neutral-800 dark:text-neutral-200">{c.body}</p>
              <p className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                {c.author?.full_name || "Admin"} · {formatDateTime(c.created_at)}
              </p>
            </div>
          ))}
        </div>
      )}

      <CollapseSection open={expanded}>
        <form
          onSubmit={handleSubmit}
          className="px-4 pb-4 pt-3 border-t border-neutral-200 dark:border-[#263D37] bg-neutral-50/70 dark:bg-[#0E1715]/40 space-y-4"
        >
          {isExtra && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label-tech">Tarea o actividad realizada</label>
                  <input
                    type="text"
                    required
                    value={extraTitle}
                    onChange={(e) => setExtraTitle(e.target.value)}
                    className="input-field text-xs"
                  />
                </div>
                <div>
                  <label className="label-tech">Proyecto (opcional)</label>
                  <select
                    value={selectedProjectId}
                    onChange={(e) => setSelectedProjectId(e.target.value)}
                    className="input-field pl-2.5 pr-8 text-xs"
                  >
                    <option value="">Trabajo general / sin proyecto</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.client_name ? `${p.client_name} · ${p.title}` : p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label-tech">Archivo o carpeta manipulado</label>
                <input
                  type="text"
                  value={affectedFile}
                  onChange={(e) => setAffectedFile(e.target.value)}
                  placeholder="Ruta o nombre del archivo…"
                  className="input-field text-xs font-mono-tech"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <span className="label-tech">
              {isExtra
                ? "¿Cuál fue el resultado?"
                : item.kind === "task"
                  ? "¿Se cumplió la tarea del día?"
                  : "¿Se cumplió el entregable del día?"}
            </span>
            {isFutureDate && (
              <p className="text-[11px] text-[#0F5C4D] dark:text-emerald-400">
                Entrega anticipada: en fechas futuras solo se registran entregas ya completadas.
              </p>
            )}
            <div className="grid grid-cols-3 gap-2">
              {(["cumplido", "parcial", "no_cumplido"] as DailyLogOutcome[]).map((opt) => {
                const meta = OUTCOME_META[opt];
                const active = outcome === opt;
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
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-0.5">
              <div className="md:col-span-2">
                <label className="label-tech text-[#B91C1C] dark:text-red-400">
                  ¿Por qué no se cumplió / qué falta? (Obligatorio)
                </label>
                <textarea
                  rows={2}
                  required={needsReason}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explica brevemente el bloqueo o la razón del retraso…"
                  className="input-field text-xs"
                />
              </div>
              <div>
                <label className="label-tech">Categoría de bloqueo</label>
                <select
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
            <label className="label-tech">Notas / avances del día (opcional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Resumen de lo realizado, acuerdos o siguiente paso…"
              className="input-field text-xs"
            />
          </div>

          {/* Evidencias */}
          <div className="space-y-2">
            <span className="label-tech">Evidencias (archivos, imágenes o enlaces)</span>
            {!isExtra && item.taskId && (
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                Si adjuntas un archivo o enlace, la tarea se marcará automáticamente como realizada.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn-secondary py-1.5 px-2.5 text-[11px] cursor-pointer">
                <AppIcon name="upload" size={16} />
                {uploading ? "Subiendo…" : "Adjuntar archivo / imagen"}
                <input
                  type="file"
                  className="sr-only"
                  disabled={uploading}
                  onChange={handleUploadFile}
                />
              </label>

              <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[240px]">
                <input
                  type="text"
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  onKeyDown={handleLinkKeyDown}
                  placeholder="Etiqueta"
                  className="input-field py-1.5 text-xs w-28"
                />
                <input
                  type="text"
                  inputMode="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onKeyDown={handleLinkKeyDown}
                  placeholder="https://enlace… o www.enlace.com"
                  className="input-field py-1.5 text-xs flex-1 min-w-[140px]"
                />
                <button
                  type="button"
                  onClick={handleAddLink}
                  className="btn-secondary py-1.5 px-2 text-[11px]"
                >
                  Añadir
                </button>
              </div>
            </div>

            {(files.length > 0 || links.length > 0) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {files.map((f, idx) => (
                  <span
                    key={f.path}
                    className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#14211E] text-[11px]"
                  >
                    <AppIcon name="attach_file" size={14} className="text-[#0F5C4D] dark:text-emerald-400" />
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
                      className="text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400"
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
                    <AppIcon name="link" size={14} className="text-[#10B981]" />
                    <a
                      href={safeUrl(l.url) || "#"}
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
                      className="text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400"
                    >
                      <AppIcon name="close" size={14} />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <CollapseSection open={Boolean(errorMsg)}>
            <p className="text-xs text-[#B91C1C] bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2">
              {errorMsg}
            </p>
          </CollapseSection>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
              Las fechas límite no pueden reprogramarse desde la bitácora.
            </span>
            <button type="submit" disabled={saving} className="btn-primary py-1.5">
              {saving
                ? "Guardando…"
                : existingLog
                  ? "Guardar cambios"
                  : "Guardar en bitácora"}
            </button>
          </div>
        </form>
      </CollapseSection>
    </div>
  );
}
