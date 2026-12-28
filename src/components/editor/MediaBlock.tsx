"use client";

import React, { useState } from "react";
import { apiFetch } from "@/lib/api-client";
import { useToast } from "@/components/layout/ToastProvider";
import { safeUrl } from "@/lib/utils";
import type { PageBlock } from "@/types/database";

interface MediaBlockProps {
  block: PageBlock;
  pageId: string;
  onUpdate: (patch: Partial<PageBlock>) => void;
  readOnly?: boolean;
}

export default function MediaBlock({
  block,
  pageId,
  onUpdate,
  readOnly = false,
}: MediaBlockProps) {
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const isImage = block.type === "image";

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bucket", "block-media");
      formData.append("folder", pageId);
      const saved = await apiFetch<{ url: string; fileName: string; size: number }>(
        "/api/uploads",
        { method: "POST", body: formData }
      );
      onUpdate({
        url: saved.url,
        fileName: saved.fileName,
        fileSize: saved.size,
      });
      toast.success(isImage ? "Imagen cargada" : "Archivo adjunto", file.name);
    } catch (err) {
      toast.error("Error al subir archivo", (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  if (block.url) {
    const href = block.url.startsWith("/api/files/") ? block.url : safeUrl(block.url);
    if (isImage && href) {
      return (
        <figure className="space-y-1.5 w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={href}
            alt={block.caption || block.fileName || "Imagen del bloque"}
            className="max-h-[460px] w-auto rounded-sm border border-neutral-200 dark:border-[#263D37] object-contain bg-neutral-50 dark:bg-[#0E1715]"
          />
          {!readOnly ? (
            <input
              type="text"
              value={block.caption || ""}
              onChange={(e) => onUpdate({ caption: e.target.value })}
              placeholder="Añadir pie de foto…"
              className="w-full bg-transparent border-0 p-0 text-xs text-neutral-500 focus:ring-0"
            />
          ) : (
            block.caption && (
              <figcaption className="text-xs text-neutral-500">{block.caption}</figcaption>
            )
          )}
        </figure>
      );
    }

    return (
      <div className="flex items-center justify-between gap-3 p-3 rounded-sm border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#1C2E29]/40 w-full">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="material-symbols-outlined text-[20px] text-[#0F5C4D] dark:text-emerald-400">
            description
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
              {block.fileName || block.url}
            </p>
            {block.fileSize ? (
              <p className="text-[10px] font-mono-tech text-neutral-400">
                {(block.fileSize / 1024).toFixed(1)} KB
              </p>
            ) : null}
          </div>
        </div>
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary py-1 px-2 text-[11px] shrink-0"
          >
            Abrir
          </a>
        )}
      </div>
    );
  }

  if (readOnly) return null;

  return (
    <div className="w-full border border-dashed border-neutral-300 dark:border-[#263D37] rounded-sm p-4 bg-neutral-50/70 dark:bg-[#1C2E29]/20 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="btn-secondary cursor-pointer">
          <span className="material-symbols-outlined text-[16px]">
            {isImage ? "upload" : "attach_file"}
          </span>
          {uploading ? "Subiendo…" : isImage ? "Subir imagen" : "Subir archivo"}
          <input
            type="file"
            accept={isImage ? "image/*" : undefined}
            className="sr-only"
            disabled={uploading}
            onChange={handleFile}
          />
        </label>
        <span className="text-[11px] text-neutral-400">o pega una URL directa:</span>
      </div>
      <div className="flex gap-2">
        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="https://…"
          className="input-field py-1.5 text-xs"
        />
        <button
          type="button"
          onClick={() => {
            if (safeUrl(urlInput)) {
              onUpdate({ url: urlInput.trim(), fileName: urlInput.trim() });
              setUrlInput("");
            } else {
              toast.error("URL inválida", "Debe comenzar con https:// o http://");
            }
          }}
          className="btn-primary py-1.5 text-[11px]"
        >
          Insertar
        </button>
      </div>
    </div>
  );
}
