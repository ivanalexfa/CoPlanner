"use client";

import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import RichTextBlock from "./RichTextBlock";
import SlashCommandMenu from "./SlashCommandMenu";
import MediaBlock from "./MediaBlock";
import DatabaseBlock, { createDefaultDatabase } from "@/components/database/DatabaseBlock";
import {
  createEmptyBlock,
  getNumberedListIndex,
  isBlockContentEmpty,
  isListBlockType,
} from "./types";
import type { BlockType, PageBlock, PageRecord, PageScope } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { CollapseSection } from "@/lib/motion/primitives";

const CALLOUT_COLORS: Record<string, string> = {
  forest: "bg-[#0F5C4D]/5 border-[#0F5C4D]/30 text-neutral-800 dark:text-neutral-100",
  amber: "bg-amber-50 border-amber-300 text-amber-950 dark:bg-amber-950/30 dark:text-amber-100",
  emerald: "bg-emerald-50 border-emerald-300 text-emerald-950 dark:bg-emerald-950/30 dark:text-emerald-100",
  red: "bg-red-50 border-red-300 text-red-950 dark:bg-red-950/30 dark:text-red-100",
};
const CALLOUT_COLOR_FALLBACK = "bg-[#0F5C4D]/5 border-[#0F5C4D]/30 text-neutral-800 dark:text-neutral-100";

interface SortableBlockProps {
  block: PageBlock;
  listNumber: number;
  autoFocus: boolean;
  onFocused: () => void;
  pageId: string;
  hostScope: PageScope;
  hostProjectId: string | null;
  onUpdate: (id: string, patch: Partial<PageBlock>) => void;
  onAddBelow: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenSlash: (id: string, rect: DOMRect) => void;
  readOnly?: boolean;
}

const SortableBlockItem = memo(function SortableBlockItem({
  block,
  listNumber,
  autoFocus,
  onFocused,
  pageId,
  hostScope,
  hostProjectId,
  onUpdate,
  onAddBelow,
  onDelete,
  onOpenSlash,
  readOnly = false,
}: SortableBlockProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: block.id });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };

  const renderInner = () => {
    switch (block.type) {
      case "heading_1":
        return (
          <RichTextBlock
            key={block.type}
            content={block.content}
            placeholder="Encabezado 1"
            className="text-3xl font-bold tracking-tight text-neutral-950 dark:text-white leading-tight py-1"
            autoFocus={autoFocus}
            onFocused={onFocused}
            onChange={(html) => onUpdate(block.id, { content: html })}
            onEnter={() => onAddBelow(block.id)}
            onBackspaceEmpty={() => onDelete(block.id)}
            onSlashTrigger={(rect) => onOpenSlash(block.id, rect)}
            readOnly={readOnly}
          />
        );
      case "heading_2":
        return (
          <RichTextBlock
            key={block.type}
            content={block.content}
            placeholder="Encabezado 2"
            className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white leading-snug py-0.5"
            autoFocus={autoFocus}
            onFocused={onFocused}
            onChange={(html) => onUpdate(block.id, { content: html })}
            onEnter={() => onAddBelow(block.id)}
            onBackspaceEmpty={() => onDelete(block.id)}
            onSlashTrigger={(rect) => onOpenSlash(block.id, rect)}
            readOnly={readOnly}
          />
        );
      case "heading_3":
        return (
          <RichTextBlock
            key={block.type}
            content={block.content}
            placeholder="Encabezado 3"
            className="text-lg font-semibold text-neutral-900 dark:text-white leading-snug py-0.5"
            autoFocus={autoFocus}
            onFocused={onFocused}
            onChange={(html) => onUpdate(block.id, { content: html })}
            onEnter={() => onAddBelow(block.id)}
            onBackspaceEmpty={() => onDelete(block.id)}
            onSlashTrigger={(rect) => onOpenSlash(block.id, rect)}
            readOnly={readOnly}
          />
        );
      case "bullet_list":
        return (
          <div className="flex items-start gap-2.5 w-full">
            <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[#0F5C4D] dark:bg-emerald-400 shrink-0" />
            <RichTextBlock
              key={block.type}
              content={block.content}
              placeholder="Elemento de lista"
              className="text-[15px] leading-relaxed text-neutral-800 dark:text-neutral-200"
              autoFocus={autoFocus}
              onFocused={onFocused}
              onChange={(html) => onUpdate(block.id, { content: html })}
              onEnter={() => onAddBelow(block.id)}
              onBackspaceEmpty={() => onDelete(block.id)}
              onSlashTrigger={(rect) => onOpenSlash(block.id, rect)}
              readOnly={readOnly}
            />
          </div>
        );
      case "numbered_list":
        return (
          <div className="flex items-start gap-2 w-full">
            <span className="mt-0.5 text-sm font-mono-tech font-semibold tabular-nums text-right text-[#0F5C4D] dark:text-emerald-400 shrink-0 min-w-[1.5rem]">
              {listNumber}.
            </span>
            <RichTextBlock
              key={block.type}
              content={block.content}
              placeholder="Elemento numerado"
              className="text-[15px] leading-relaxed text-neutral-800 dark:text-neutral-200"
              autoFocus={autoFocus}
              onFocused={onFocused}
              onChange={(html) => onUpdate(block.id, { content: html })}
              onEnter={() => onAddBelow(block.id)}
              onBackspaceEmpty={() => onDelete(block.id)}
              onSlashTrigger={(rect) => onOpenSlash(block.id, rect)}
              readOnly={readOnly}
            />
          </div>
        );
      case "todo":
        return (
          <div className="flex items-start gap-2.5 w-full">
            <input
              type="checkbox"
              checked={Boolean(block.checked)}
              disabled={readOnly}
              onChange={(e) => onUpdate(block.id, { checked: e.target.checked })}
              className="mt-1.5 rounded-none border-neutral-300 text-[#0F5C4D] focus:ring-[#0F5C4D] dark:border-[#263D37] dark:text-emerald-500 dark:focus:ring-emerald-400"
            />
            <RichTextBlock
              key={block.type}
              content={block.content}
              placeholder="Tarea por hacer"
              className={`text-[15px] leading-relaxed ${
                block.checked
                  ? "line-through text-neutral-500 dark:text-neutral-400"
                  : "text-neutral-800 dark:text-neutral-200"
              }`}
              autoFocus={autoFocus}
              onFocused={onFocused}
              onChange={(html) => onUpdate(block.id, { content: html })}
              onEnter={() => onAddBelow(block.id)}
              onBackspaceEmpty={() => onDelete(block.id)}
              onSlashTrigger={(rect) => onOpenSlash(block.id, rect)}
              readOnly={readOnly}
            />
          </div>
        );
      case "quote":
        return (
          <div className="border-l-4 border-[#0F5C4D] dark:border-emerald-400 pl-4 py-1 w-full bg-neutral-50/50 dark:bg-[#1C2E29]/20">
            <RichTextBlock
              key={block.type}
              content={block.content}
              placeholder="Cita destacada…"
              className="text-[15px] italic text-neutral-700 dark:text-neutral-200 leading-relaxed"
              autoFocus={autoFocus}
              onFocused={onFocused}
              onChange={(html) => onUpdate(block.id, { content: html })}
              onEnter={() => onAddBelow(block.id)}
              onBackspaceEmpty={() => onDelete(block.id)}
              readOnly={readOnly}
            />
          </div>
        );
      case "callout":
        return (
          <div className={`w-full flex items-start gap-3 p-3.5 rounded-none border ${CALLOUT_COLORS[block.color || "forest"] || CALLOUT_COLOR_FALLBACK}`}>
            <AppIcon name={block.icon || "info"} size={20} className="text-[#0F5C4D] dark:text-emerald-400 mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0 space-y-2">
              <RichTextBlock
                key={block.type}
                content={block.content}
                placeholder="Escribe un aviso o nota importante…"
                className="text-sm leading-relaxed"
                autoFocus={autoFocus}
                onFocused={onFocused}
                onChange={(html) => onUpdate(block.id, { content: html })}
                onEnter={() => onAddBelow(block.id)}
                readOnly={readOnly}
              />
              {!readOnly && (
                <div className="flex items-center gap-1.5">
                  {Object.keys(CALLOUT_COLORS).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onUpdate(block.id, { color: c })}
                      className={`text-[10px] font-mono-tech uppercase px-1.5 py-0.5 rounded-sm border ${
                        (block.color || "forest") === c || (block.color === "navy" && c === "forest")
                          ? "border-neutral-900 dark:border-white font-semibold"
                          : "border-transparent opacity-60 hover:opacity-100"
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      case "toggle":
        return (
          <div className="w-full space-y-1">
            <div className="flex items-start gap-1.5">
              <button
                type="button"
                onClick={() => onUpdate(block.id, { open: !block.open })}
                className="mt-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
              >
                <AppIcon
                  name="chevron_right"
                  size={18}
                  className={`transition-transform duration-150 ${block.open ? "rotate-90" : ""}`}
                />
              </button>
              <RichTextBlock
                key={block.type}
                content={block.content}
                placeholder="Título del desplegable"
                className="text-[15px] font-semibold text-neutral-900 dark:text-white"
                autoFocus={autoFocus}
                onFocused={onFocused}
                onChange={(html) => onUpdate(block.id, { content: html })}
                onEnter={() => onAddBelow(block.id)}
                readOnly={readOnly}
              />
            </div>
            <CollapseSection open={Boolean(block.open)}>
              <div className="pl-7 border-l border-neutral-200 dark:border-[#263D37] ml-2.5 space-y-1">
                <textarea
                  rows={2}
                  readOnly={readOnly}
                  value={block.children?.[0]?.content || ""}
                  onChange={(e) =>
                    onUpdate(block.id, {
                      children: [
                        {
                          id: block.children?.[0]?.id || "child-1",
                          type: "paragraph",
                          content: e.target.value,
                        },
                      ],
                    })
                  }
                  placeholder="Contenido interno del desplegable…"
                  className="w-full bg-transparent border-0 p-1 text-sm text-neutral-700 dark:text-neutral-300 focus:ring-1 focus:ring-[#0F5C4D] rounded-sm resize-y"
                />
              </div>
            </CollapseSection>
          </div>
        );
      case "code":
        return (
          <div className="w-full rounded-sm border border-neutral-200 dark:border-[#263D37] bg-neutral-950 text-neutral-100 overflow-hidden">
            <div className="px-3 py-1.5 border-b border-neutral-800 flex items-center justify-between">
              <select
                disabled={readOnly}
                value={block.language || "typescript"}
                onChange={(e) => onUpdate(block.id, { language: e.target.value })}
                className="bg-transparent border-0 text-[10px] font-mono-tech uppercase tracking-wider text-neutral-400 p-0 focus:ring-0"
              >
                {["typescript", "javascript", "sql", "python", "json", "bash", "html", "css"].map(
                  (lang) => (
                    <option key={lang} value={lang} className="text-neutral-900">
                      {lang}
                    </option>
                  )
                )}
              </select>
            </div>
            <textarea
              rows={Math.max(3, (block.content || "").split("\n").length)}
              readOnly={readOnly}
              value={block.content}
              onChange={(e) => onUpdate(block.id, { content: e.target.value })}
              placeholder="// Escribe tu código aquí…"
              className="w-full bg-transparent border-0 p-3 font-mono-tech text-xs leading-relaxed text-emerald-100 focus:ring-0 resize-y"
            />
          </div>
        );
      case "divider":
        return (
          <div className="w-full py-3">
            <hr className="border-neutral-200 dark:border-[#263D37]" />
          </div>
        );
      case "image":
      case "file":
        return (
          <MediaBlock
            block={block}
            pageId={pageId}
            onUpdate={(patch) => onUpdate(block.id, patch)}
            readOnly={readOnly}
          />
        );
      case "subpage":
        return (
          <Link
            href={block.pageId ? `/paginas/${block.pageId}` : "#"}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-sm border border-neutral-200 dark:border-[#263D37] hover:border-[#0F5C4D] bg-neutral-50/70 dark:bg-[#1C2E29]/40 transition"
          >
            <AppIcon name="description" size={18} className="text-[#0F5C4D] dark:text-emerald-400" />
            <span className="text-sm font-semibold text-neutral-900 dark:text-white underline decoration-neutral-300 underline-offset-2">
              {block.pageTitle || "Subpágina"}
            </span>
            <span className="ml-auto text-[10px] font-mono-tech uppercase text-neutral-400">
              Abrir página
            </span>
          </Link>
        );
      case "database":
        return block.databaseId ? (
          <DatabaseBlock
            databaseId={block.databaseId}
            hostScope={hostScope}
            hostProjectId={hostProjectId}
          />
        ) : (
          <div className="card-flat p-4 text-xs text-neutral-400">
            Base de datos sin inicializar.
          </div>
        );
      default:
        return (
          <RichTextBlock
            key={block.type}
            content={block.content}
            placeholder="Escribe algo o pulsa / para ver los bloques…"
            className="text-[15px] leading-relaxed text-neutral-800 dark:text-neutral-200 py-0.5"
            autoFocus={autoFocus}
            onFocused={onFocused}
            onChange={(html) => onUpdate(block.id, { content: html })}
            onEnter={() => onAddBelow(block.id)}
            onBackspaceEmpty={() => onDelete(block.id)}
            onSlashTrigger={(rect) => onOpenSlash(block.id, rect)}
            readOnly={readOnly}
          />
        );
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="group relative flex items-start gap-1 py-0.5"
    >
      {!readOnly && (
        <div className="flex items-center gap-0.5 pt-1 opacity-0 group-hover:opacity-100 transition shrink-0 -ml-14 w-13 justify-end pr-1">
          <button
            type="button"
            onClick={(e) => {
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              onOpenSlash(block.id, rect);
            }}
            className="w-5 h-5 flex items-center justify-center rounded-sm text-neutral-400 hover:text-[#0F5C4D] hover:bg-neutral-100 dark:hover:bg-[#1C2E29]"
            title="Insertar / cambiar bloque"
          >
            <AppIcon name="add" size={16} />
          </button>
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="w-5 h-5 flex items-center justify-center rounded-sm text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-[#1C2E29] cursor-grab active:cursor-grabbing"
            title="Arrastrar para reordenar"
          >
            <AppIcon name="drag_indicator" size={16} />
          </button>
        </div>
      )}

      <div className="flex-1 min-w-0">{renderInner()}</div>

      {!readOnly && (block.type === "divider" || block.type === "subpage" || block.type === "database" || block.type === "image" || block.type === "file") && (
        <button
          type="button"
          onClick={() => onDelete(block.id)}
          className="opacity-0 group-hover:opacity-100 mt-1 p-1 text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400 shrink-0"
          title="Quitar bloque"
        >
          <AppIcon name="close" size={16} />
        </button>
      )}
    </div>
  );
});

interface BlockEditorProps {
  pageId: string;
  initialBlocks: PageBlock[];
  hostScope: PageScope;
  hostProjectId: string | null;
  readOnly?: boolean;
}

export default function BlockEditor({
  pageId,
  initialBlocks,
  hostScope,
  hostProjectId,
  readOnly = false,
}: BlockEditorProps) {
  const { profile, setSaveState, upsertPageLocal } = useWorkspace();
  const toast = useToast();
  const [blocks, setBlocks] = useState<PageBlock[]>(() =>
    initialBlocks?.length ? initialBlocks : [createEmptyBlock("paragraph")]
  );
  const [slashTarget, setSlashTarget] = useState<{
    blockId: string;
    top: number;
    bottom: number;
    left: number;
  } | null>(null);
  const [focusBlockId, setFocusBlockId] = useState<string | null>(null);

  const handleBlockFocused = useCallback(() => {
    setFocusBlockId(null);
  }, []);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isDirtyRef = useRef(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  );

  // Sincronizar cambios remotos si el usuario no tiene cambios locales en vuelo
  useEffect(() => {
    const unsub = subscribeRealtime((event) => {
      if (
        event.channel === "pages" &&
        event.eventType === "UPDATE" &&
        event.pageId === pageId &&
        event.actorId !== profile?.id &&
        !isDirtyRef.current
      ) {
        const remoteBlocks = (event.payload as { blocks?: PageBlock[] } | undefined)?.blocks;
        if (remoteBlocks) {
          setBlocks(remoteBlocks.length ? remoteBlocks : [createEmptyBlock("paragraph")]);
        }
      }
    });
    return () => unsub();
  }, [pageId, profile?.id]);

  const scheduleSave = useCallback(
    (nextBlocks: PageBlock[]) => {
      if (readOnly) return;
      isDirtyRef.current = true;
      setSaveState("saving");
      if (saveTimer.current) clearTimeout(saveTimer.current);

      saveTimer.current = setTimeout(async () => {
        try {
          await apiFetch(`/api/pages/${pageId}`, {
            method: "PATCH",
            body: JSON.stringify({ blocks: nextBlocks }),
          });
          isDirtyRef.current = false;
          setSaveState("saved");
          setTimeout(() => setSaveState("idle"), 1800);
        } catch (err) {
          isDirtyRef.current = false;
          setSaveState("error");
          toast.error("No se pudo guardar el documento", (err as Error).message);
        }
      }, 600);
    },
    [pageId, readOnly, setSaveState, toast]
  );

  const updateBlock = useCallback(
    (id: string, patch: Partial<PageBlock>) => {
      setBlocks((prev) => {
        const next = prev.map((b) => (b.id === id ? { ...b, ...patch } : b));
        scheduleSave(next);
        return next;
      });
    },
    [scheduleSave]
  );

  const addBlockBelow = useCallback(
    (id: string, type: BlockType = "paragraph") => {
      const newBlock = createEmptyBlock(type);
      setBlocks((prev) => {
        const idx = prev.findIndex((b) => b.id === id);
        const next = [...prev];
        next.splice(idx === -1 ? next.length : idx + 1, 0, newBlock);
        scheduleSave(next);
        return next;
      });
      setFocusBlockId(newBlock.id);
    },
    [scheduleSave]
  );

  const deleteBlock = useCallback(
    (id: string) => {
      setBlocks((prev) => {
        const idx = prev.findIndex((b) => b.id === id);
        const current = idx !== -1 ? prev[idx] : undefined;
        if (current && isListBlockType(current.type)) {
          const next = prev.map((b) =>
            b.id === id ? { ...createEmptyBlock("paragraph"), id } : b
          );
          scheduleSave(next);
          setFocusBlockId(id);
          return next;
        }
        if (prev.length <= 1) {
          const reset = [createEmptyBlock("paragraph")];
          scheduleSave(reset);
          setFocusBlockId(reset[0].id);
          return reset;
        }
        const focusPrev = prev[Math.max(0, idx - 1)]?.id ?? null;
        const next = prev.filter((b) => b.id !== id);
        scheduleSave(next);
        if (focusPrev) setFocusBlockId(focusPrev);
        return next;
      });
    },
    [scheduleSave]
  );

  const handleOpenSlash = useCallback((id: string, rect: DOMRect) => {
    setSlashTarget({
      blockId: id,
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
    });
  }, []);

  const handleEnterBlock = useCallback(
    (id: string) => {
      setBlocks((prev) => {
        const idx = prev.findIndex((b) => b.id === id);
        if (idx === -1) return prev;
        const current = prev[idx];
        if (isListBlockType(current.type)) {
          if (isBlockContentEmpty(current.content)) {
            const next = prev.map((b) =>
              b.id === id ? { ...createEmptyBlock("paragraph"), id } : b
            );
            scheduleSave(next);
            setFocusBlockId(id);
            return next;
          }
          const newBlock = createEmptyBlock(current.type);
          const next = [...prev];
          next.splice(idx + 1, 0, newBlock);
          scheduleSave(next);
          setFocusBlockId(newBlock.id);
          return next;
        }
        const newBlock = createEmptyBlock("paragraph");
        const next = [...prev];
        next.splice(idx + 1, 0, newBlock);
        scheduleSave(next);
        setFocusBlockId(newBlock.id);
        return next;
      });
    },
    [scheduleSave]
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setBlocks((prev) => {
      const oldIdx = prev.findIndex((b) => b.id === active.id);
      const newIdx = prev.findIndex((b) => b.id === over.id);
      const next = arrayMove(prev, oldIdx, newIdx);
      scheduleSave(next);
      return next;
    });
  };

  const handleSelectSlash = async (type: BlockType) => {
    if (!slashTarget || !profile) return;
    const targetId = slashTarget.blockId;
    setSlashTarget(null);

    if (type === "subpage") {
      try {
        const { page: child } = await apiFetch<{ page: PageRecord }>("/api/pages", {
          method: "POST",
          body: JSON.stringify({
            parent_page_id: pageId,
            scope: hostScope,
            project_id: hostProjectId,
            entity_type: "document",
            title: "Nueva subpágina",
            icon: "description",
          }),
        });
        upsertPageLocal(child);
        setBlocks((prev) => {
          const idx = prev.findIndex((b) => b.id === targetId);
          const next = [...prev];
          next.splice(idx + 1, 0, {
            ...createEmptyBlock("subpage"),
            pageId: child.id,
            pageTitle: child.title,
          });
          scheduleSave(next);
          return next;
        });
        toast.success("Subpágina creada", child.title);
      } catch (err) {
        toast.error("No se pudo crear la subpágina", (err as Error).message);
      }
      return;
    }

    if (type === "database") {
      const dbId = await createDefaultDatabase({
        pageId,
        ownerId: profile.id,
        title: "Base de datos sin título",
      });
      if (!dbId) {
        toast.error("No se pudo crear la base de datos");
        return;
      }
      setBlocks((prev) => {
        const idx = prev.findIndex((b) => b.id === targetId);
        const next = [...prev];
        next.splice(idx + 1, 0, {
          ...createEmptyBlock("database"),
          databaseId: dbId,
        });
        scheduleSave(next);
        return next;
      });
      toast.success("Base de datos insertada", "Incluye vistas Tabla, Kanban, Lista, Calendario y Galería.");
      return;
    }

    setBlocks((prev) => {
      const current = prev.find((b) => b.id === targetId);
      const isEmptyText =
        current &&
        current.type === "paragraph" &&
        current.content.replace(/<[^>]+>/g, "").replace("/", "").trim() === "";

      let next: PageBlock[];
      if (isEmptyText) {
        next = prev.map((b) =>
          b.id === targetId ? { ...createEmptyBlock(type), id: targetId } : b
        );
        setFocusBlockId(targetId);
      } else {
        const created = createEmptyBlock(type);
        const idx = prev.findIndex((b) => b.id === targetId);
        next = [...prev];
        next.splice(idx + 1, 0, created);
        setFocusBlockId(created.id);
      }
      scheduleSave(next);
      return next;
    });
  };

  return (
    <div className="md:pl-8 space-y-1">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={blocks.map((b) => b.id)}
          strategy={verticalListSortingStrategy}
        >
          {blocks.map((block, index) => (
            <SortableBlockItem
              key={block.id}
              block={block}
              listNumber={getNumberedListIndex(blocks, index)}
              autoFocus={focusBlockId === block.id}
              onFocused={handleBlockFocused}
              pageId={pageId}
              hostScope={hostScope}
              hostProjectId={hostProjectId}
              onUpdate={updateBlock}
              onAddBelow={handleEnterBlock}
              onDelete={deleteBlock}
              onOpenSlash={handleOpenSlash}
              readOnly={readOnly}
            />
          ))}
        </SortableContext>
      </DndContext>

      {!readOnly && (
        <div className="pt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => addBlockBelow(blocks[blocks.length - 1]?.id || "", "paragraph")}
            className="btn-ghost text-xs text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
          >
            <AppIcon name="add" size={16} />
            Añadir bloque
          </button>
          <button
            type="button"
            onClick={(e) => {
              const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
              setSlashTarget({
                blockId: blocks[blocks.length - 1]?.id || "",
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
              });
            }}
            className="btn-ghost text-xs text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
          >
            <AppIcon name="bolt" size={16} />
            Insertar comando /
          </button>
        </div>
      )}

      <SlashCommandMenu
        open={Boolean(slashTarget)}
        position={{
          top: slashTarget?.top ?? 200,
          bottom: slashTarget?.bottom ?? 224,
          left: slashTarget?.left ?? 200,
        }}
        onSelect={handleSelectSlash}
        onClose={() => setSlashTarget(null)}
      />
    </div>
  );
}
