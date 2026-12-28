"use client";

import React, { useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/api-client";
import { useToast } from "@/components/layout/ToastProvider";
import { BLOCKER_CATEGORY_LABEL, OUTCOME_META } from "@/lib/domain";
import { formatDateTime, formatShortDate, safeUrl } from "@/lib/utils";
import type { DailyLog, DailyLogComment, Profile } from "@/types/database";

export interface CalendarDailyLog extends DailyLog {
  project_title?: string | null;
  project_client?: string | null;
  task_title?: string | null;
  deliverable_title?: string | null;
}

interface CalendarDailyLogModalProps {
  log: CalendarDailyLog | null;
  author: Profile | null;
  comments: DailyLogComment[];
  profilesMap: Map<string, Profile>;
  onClose: () => void;
  onCommentAdded: () => void;
}

export default function CalendarDailyLogModal({
  log,
  author,
  comments,
  profilesMap,
  onClose,
  onCommentAdded,
}: CalendarDailyLogModalProps) {
  const toast = useToast();
  const [commentText, setCommentText] = useState("");
  const [sending, setSending] = useState(false);

  if (!log) return null;

  const isExtra = Boolean(log.is_extra || !log.task_id);
  const outcome = OUTCOME_META[log.outcome];
  const title = isExtra
    ? log.extra_task_title || "Bitácora extra"
    : log.deliverable_title || log.task_title || "Reporte diario";
  const fileUrl = (path: string) =>
    `/api/files/log-evidences/${path.split("/").map(encodeURIComponent).join("/")}`;

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = commentText.trim();
    if (!text) return;
    setSending(true);
    try {
      await apiFetch(`/api/daily-logs/${log.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: text, itemTitle: title }),
      });
      setCommentText("");
      toast.success("Comentario publicado");
      onCommentAdded();
    } catch (err) {
      toast.error("No se pudo publicar el comentario", (err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-neutral-950/45 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto card-flat shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-neutral-200 dark:border-[#263D37]">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${outcome.badgeClass}`}
              >
                <span className="material-symbols-outlined text-[13px]">{outcome.icon}</span>
                {outcome.label}
              </span>
              <span
                className={`inline-flex items-center px-1.5 py-0.5 border text-[10px] font-mono-tech uppercase font-semibold ${
                  isExtra
                    ? "bg-cyan-50 text-cyan-800 border-cyan-300 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-700"
                    : log.deliverable_id
                      ? "bg-[#0F5C4D]/10 text-[#0F5C4D] border-[#0F5C4D]/30 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-700"
                      : "bg-slate-100 text-[#334155] border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600"
                }`}
              >
                {isExtra ? "Bitácora extra" : log.deliverable_id ? "Entregable" : "Tarea"}
              </span>
              <span className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400">
                {formatShortDate(log.log_date)}
              </span>
            </div>
            <h2 className="text-base font-bold text-neutral-950 dark:text-white leading-snug">
              {title}
            </h2>
            <p className="text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
              {author?.full_name || author?.email || "Colaborador"}
              {log.project_title ? (
                <>
                  {" · "}
                  <Link
                    href={`/proyectos/${log.project_id}?tab=bitacoras`}
                    className="text-[#0F5C4D] dark:text-emerald-400 hover:underline"
                  >
                    {log.project_title}
                  </Link>
                </>
              ) : (
                " · Trabajo general"
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white shrink-0"
            aria-label="Cerrar detalle de bitácora"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {log.affected_file && (
            <div className="bg-cyan-50/70 dark:bg-cyan-950/30 border border-cyan-200 dark:border-cyan-800 px-3 py-2 space-y-0.5">
              <span className="block text-[10px] font-mono-tech uppercase tracking-wider font-semibold text-cyan-800 dark:text-cyan-300">
                Archivo o carpeta manipulado
              </span>
              <p className="font-mono-tech text-neutral-900 dark:text-neutral-100 break-all inline-flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[15px] text-cyan-700 dark:text-cyan-400 shrink-0">
                  folder_open
                </span>
                {log.affected_file}
              </p>
            </div>
          )}

          {(log.reason || (log.blocker_category && log.blocker_category !== "ninguno")) && (
            <div className="bg-red-50/70 dark:bg-red-950/25 border border-red-200 dark:border-red-900 px-3 py-2 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-mono-tech uppercase tracking-wider font-semibold text-[#B91C1C] dark:text-red-400">
                  Causa / motivo
                </span>
                {log.blocker_category && log.blocker_category !== "ninguno" && (
                  <span className="px-1.5 py-0.5 border border-red-200 dark:border-red-800 bg-white/70 dark:bg-red-950/50 text-[#B91C1C] dark:text-red-300 text-[10px] font-mono-tech uppercase">
                    {BLOCKER_CATEGORY_LABEL[log.blocker_category] || log.blocker_category}
                  </span>
                )}
              </div>
              {log.reason && (
                <p className="text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                  {log.reason}
                </p>
              )}
            </div>
          )}

          {log.notes && (
            <div className="space-y-1">
              <span className="block text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Detalle / notas
              </span>
              <p className="text-neutral-800 dark:text-neutral-200 whitespace-pre-wrap leading-relaxed">
                {log.notes}
              </p>
            </div>
          )}

          {((log.evidence_files?.length || 0) > 0 || (log.evidence_links?.length || 0) > 0) && (
            <div className="space-y-1.5">
              <span className="block text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                Evidencias
              </span>
              <div className="flex flex-wrap gap-2">
                {(log.evidence_files || []).map((f) => (
                  <a
                    key={f.path}
                    href={fileUrl(f.path)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] text-[11px] hover:border-[#0F5C4D]"
                  >
                    <span className="material-symbols-outlined text-[14px] text-[#0F5C4D] dark:text-emerald-400">
                      attach_file
                    </span>
                    <span className="max-w-[200px] truncate">{f.name}</span>
                  </a>
                ))}
                {(log.evidence_links || []).map((l, idx) => (
                  <a
                    key={`${l.url}-${idx}`}
                    href={safeUrl(l.url) || "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2 py-1 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] text-[11px] hover:border-[#10B981]"
                  >
                    <span className="material-symbols-outlined text-[14px] text-[#10B981]">
                      link
                    </span>
                    <span className="max-w-[200px] truncate">{l.label}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-neutral-200 dark:border-[#263D37] space-y-2.5">
            <span className="block text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Comentarios de administración ({comments.length})
            </span>

            {comments.length > 0 && (
              <div className="space-y-2">
                {comments.map((c) => {
                  const commAuthor = profilesMap.get(c.author_id);
                  return (
                    <div
                      key={c.id}
                      className="bg-neutral-50 dark:bg-[#1C2E29]/40 border border-neutral-200/70 dark:border-[#263D37] px-3 py-2"
                    >
                      <p className="text-neutral-800 dark:text-neutral-100 whitespace-pre-wrap">
                        {c.body}
                      </p>
                      <p className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400 mt-1">
                        {commAuthor?.full_name || "Admin"} · {formatDateTime(c.created_at)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleSubmitComment} className="flex gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Añadir observación o seguimiento…"
                className="input-field py-1.5 text-xs flex-1"
              />
              <button
                type="submit"
                disabled={sending || !commentText.trim()}
                className="btn-primary py-1.5 px-3 text-[11px] shrink-0"
              >
                {sending ? "Enviando…" : "Comentar"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
