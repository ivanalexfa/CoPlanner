"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import Highlight from "@tiptap/extension-highlight";
import { safeUrl } from "@/lib/utils";
import AppIcon from "@/components/ui/AppIcon";
import { EASE_OUT, REDUCED_FADE } from "@/lib/motion/transitions";

interface RichTextBlockProps {
  content: string;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  onFocused?: () => void;
  onChange: (html: string) => void;
  onEnter?: () => void;
  onBackspaceEmpty?: () => void;
  onSlashTrigger?: (rect: DOMRect) => void;
  readOnly?: boolean;
}

function RichTextBlockInner({
  content,
  placeholder = "Escribe algo o usa / para insertar bloques…",
  className = "",
  autoFocus = false,
  onFocused,
  onChange,
  onEnter,
  onBackspaceEmpty,
  onSlashTrigger,
  readOnly = false,
}: RichTextBlockProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const linkEditingRef = useRef(false);
  const savedSelectionRef = useRef<{ from: number; to: number } | null>(null);
  const [toolbarPos, setToolbarPos] = useState<{ top: number; left: number } | null>(null);
  const reduced = useReducedMotion();
  const [linkEditing, setLinkEditing] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");

  const onChangeRef = useRef(onChange);
  const onEnterRef = useRef(onEnter);
  const onBackspaceRef = useRef(onBackspaceEmpty);
  const onSlashRef = useRef(onSlashTrigger);
  const onFocusedRef = useRef(onFocused);

  useEffect(() => {
    onChangeRef.current = onChange;
    onEnterRef.current = onEnter;
    onBackspaceRef.current = onBackspaceEmpty;
    onSlashRef.current = onSlashTrigger;
    onFocusedRef.current = onFocused;
  });

  const updateToolbar = useCallback(
    (ed: {
      isFocused: boolean;
      state: { selection: { empty: boolean; from: number; to: number } };
      view: { coordsAtPos: (pos: number) => { left: number; top: number } };
    }) => {
      if (readOnly || !ed.isFocused || ed.state.selection.empty || !containerRef.current) {
        setToolbarPos(null);
        return;
      }
      try {
        const fromCoords = ed.view.coordsAtPos(ed.state.selection.from);
        const toCoords = ed.view.coordsAtPos(ed.state.selection.to);
        const box = containerRef.current.getBoundingClientRect();
        const rawLeft = (fromCoords.left + toCoords.left) / 2 - box.left - 110;
        const left = Math.max(0, Math.min(rawLeft, Math.max(0, box.width - 230)));
        const top = fromCoords.top - box.top - 38;
        setToolbarPos({ top, left });
      } catch {
        setToolbarPos(null);
      }
    },
    [readOnly]
  );

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        heading: false,
        bulletList: false,
        orderedList: false,
        blockquote: false,
        codeBlock: false,
        horizontalRule: false,
        listItem: false,
      }),
      Placeholder.configure({ placeholder }),
      Underline,
      Highlight,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
      }),
    ],
    [placeholder]
  );

  const editor = useEditor({
    extensions,
    content: content || "<p></p>",
    editable: !readOnly,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: `outline-none ${className}`,
      },
      handleKeyDown: (view, event) => {
        if (readOnly) return false;
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          onEnterRef.current?.();
          return true;
        }
        if (event.key === "Backspace") {
          const text = view.state.doc.textContent;
          if (!text.length && onBackspaceRef.current) {
            event.preventDefault();
            onBackspaceRef.current();
            return true;
          }
        }
        if (event.key === "/" && onSlashRef.current) {
          const text = view.state.doc.textContent;
          if (!text.trim().length) {
            const box = containerRef.current?.getBoundingClientRect() ?? null;
            let coords: { left: number; top: number; bottom: number } | null = null;
            try {
              const raw = view.coordsAtPos(view.state.selection.from);
              const isFiniteCoords =
                Number.isFinite(raw.left) &&
                Number.isFinite(raw.top) &&
                Number.isFinite(raw.bottom);
              const isNonDegenerate = raw.bottom > raw.top || raw.top > 0 || raw.left > 0;
              const hasBox = Boolean(box && (box.width > 0 || box.height > 0));
              const withinBox =
                !hasBox ||
                !box ||
                (raw.top >= box.top - 40 &&
                  raw.top <= box.bottom + 40 &&
                  raw.left >= box.left - 40 &&
                  raw.left <= box.right + 40);
              if (isFiniteCoords && isNonDegenerate && withinBox) {
                coords = raw;
              }
            } catch {
              coords = null;
            }
            const rect = coords
              ? new DOMRect(coords.left, coords.top, 0, Math.max(coords.bottom - coords.top, 20))
              : box
                ? new DOMRect(box.left, box.top, box.width, box.height)
                : new DOMRect(0, 0, 0, 20);
            setTimeout(() => onSlashRef.current?.(rect), 0);
          }
        }
        return false;
      },
    },
    onFocus: ({ editor: ed }) => updateToolbar(ed),
    onSelectionUpdate: ({ editor: ed }) => updateToolbar(ed),
    onBlur: () => {
      if (!linkEditingRef.current) {
        setToolbarPos(null);
      }
    },
    onUpdate: ({ editor: ed }) => {
      onChangeRef.current(ed.getHTML());
    },
  });

  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    const isSlashResidue =
      !content &&
      editor.state.doc.textContent.trim() === "/";
    if (isSlashResidue) {
      editor.commands.setContent("<p></p>", false);
      return;
    }
    if (content !== current && !editor.isFocused) {
      editor.commands.setContent(content || "<p></p>", false);
    }
  }, [content, editor]);

  useEffect(() => {
    if (!autoFocus || !editor || readOnly) return;
    const raf = requestAnimationFrame(() => {
      editor.commands.focus("end");
      onFocusedRef.current?.();
    });
    return () => cancelAnimationFrame(raf);
  }, [autoFocus, editor, readOnly]);

  useEffect(() => {
    if (readOnly) {
      linkEditingRef.current = false;
      setLinkEditing(false);
      setToolbarPos(null);
    }
  }, [readOnly]);

  useEffect(() => {
    if (!linkEditing) return;
    const onMouseDownOutside = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        linkEditingRef.current = false;
        setLinkEditing(false);
        setToolbarPos(null);
      }
    };
    document.addEventListener("mousedown", onMouseDownOutside);
    return () => document.removeEventListener("mousedown", onMouseDownOutside);
  }, [linkEditing]);

  if (!editor) {
    return (
      <div className={`min-h-[1.4em] text-neutral-400 ${className}`}>
        {content ? content.replace(/<[^>]*>/g, "") : ""}
      </div>
    );
  }

  const closeLinkEditor = (refocusEditor = false) => {
    linkEditingRef.current = false;
    setLinkEditing(false);
    const sel = savedSelectionRef.current;
    savedSelectionRef.current = null;
    if (refocusEditor) {
      const maxPos = editor.state.doc.content.size;
      if (sel) {
        const from = Math.max(0, Math.min(sel.from, maxPos));
        const to = Math.max(0, Math.min(sel.to, maxPos));
        editor.chain().focus().setTextSelection({ from, to }).run();
      } else {
        editor.commands.focus();
      }
    } else {
      setToolbarPos(null);
    }
  };

  const openLinkEditor = () => {
    savedSelectionRef.current = {
      from: editor.state.selection.from,
      to: editor.state.selection.to,
    };
    const prev = (editor.getAttributes("link").href as string | undefined) || "";
    linkEditingRef.current = true;
    setLinkUrl(prev);
    setLinkEditing(true);
  };

  const applyLink = () => {
    const raw = linkUrl.trim();
    const sel = savedSelectionRef.current;
    const maxPos = editor.state.doc.content.size;
    let chain = editor.chain().focus();
    if (sel) {
      const from = Math.max(0, Math.min(sel.from, maxPos));
      const to = Math.max(0, Math.min(sel.to, maxPos));
      chain = chain.setTextSelection({ from, to });
    }
    if (!raw) {
      chain.extendMarkRange("link").unsetLink().run();
      closeLinkEditor(false);
      return;
    }
    const hasScheme = /^(https?:\/\/|mailto:)/i.test(raw);
    const candidate = hasScheme ? raw : `https://${raw}`;
    const validated = safeUrl(candidate);
    if (!validated) {
      closeLinkEditor(true);
      return;
    }
    chain.extendMarkRange("link").setLink({ href: validated }).run();
    closeLinkEditor(false);
  };

  const removeLink = () => {
    const sel = savedSelectionRef.current;
    const maxPos = editor.state.doc.content.size;
    let chain = editor.chain().focus();
    if (sel) {
      const from = Math.max(0, Math.min(sel.from, maxPos));
      const to = Math.max(0, Math.min(sel.to, maxPos));
      chain = chain.setTextSelection({ from, to });
    }
    chain.extendMarkRange("link").unsetLink().run();
    closeLinkEditor(false);
  };

  const hasExistingLink = editor.isActive("link");

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <AnimatePresence>
      {!readOnly && toolbarPos && (
        <m.div
          key="richtext-toolbar"
          ref={toolbarRef}
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 4 }}
          animate={
            reduced
              ? { opacity: 1, transition: REDUCED_FADE }
              : { opacity: 1, scale: 1, y: 0, transition: { duration: 0.14, ease: EASE_OUT } }
          }
          exit={
            reduced
              ? { opacity: 0, transition: REDUCED_FADE }
              : { opacity: 0, scale: 0.96, y: 2, transition: { duration: 0.1, ease: "easeIn" } }
          }
          onMouseDown={(e) => {
            if (!linkEditing) e.preventDefault();
          }}
          style={{ top: toolbarPos.top, left: toolbarPos.left, transformOrigin: "bottom center" }}
          className="absolute z-50 flex items-center gap-0.5 bg-[#14211E] text-white p-1 shadow-lg border border-[#263D37]"
        >
          {linkEditing ? (
            <div className="flex items-center gap-1 px-0.5">
              <input
                type="url"
                autoFocus
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyLink();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    closeLinkEditor(true);
                  }
                }}
                placeholder="https://…"
                aria-label="URL del enlace"
                className="w-48 bg-[#0E1715] border border-[#263D37] px-2 py-1 text-xs text-white placeholder:text-neutral-400 focus:border-[#34D399] focus:ring-0 outline-none"
              />
              <button
                type="button"
                onClick={applyLink}
                className="p-1 text-emerald-300 hover:bg-white/10"
                title="Aplicar enlace"
                aria-label="Aplicar enlace"
              >
                <AppIcon name="check" size={16} />
              </button>
              {hasExistingLink && (
                <button
                  type="button"
                  onClick={removeLink}
                  className="p-1 text-red-300 hover:bg-white/10"
                  title="Quitar enlace"
                  aria-label="Quitar enlace"
                >
                  <AppIcon name="link_off" size={16} />
                </button>
              )}
              <button
                type="button"
                onClick={() => closeLinkEditor(true)}
                className="p-1 text-neutral-300 hover:bg-white/10"
                title="Cancelar"
                aria-label="Cancelar"
              >
                <AppIcon name="close" size={16} />
              </button>
            </div>
          ) : (
            <>
              {[
                { label: "B", active: editor.isActive("bold"), run: () => editor.chain().focus().toggleBold().run(), cls: "font-bold" },
                { label: "I", active: editor.isActive("italic"), run: () => editor.chain().focus().toggleItalic().run(), cls: "italic" },
                { label: "U", active: editor.isActive("underline"), run: () => editor.chain().focus().toggleUnderline().run(), cls: "underline" },
                { label: "S", active: editor.isActive("strike"), run: () => editor.chain().focus().toggleStrike().run(), cls: "line-through" },
                { label: "</>", active: editor.isActive("code"), run: () => editor.chain().focus().toggleCode().run(), cls: "font-mono-tech text-[10px]" },
                { label: "HL", active: editor.isActive("highlight"), run: () => editor.chain().focus().toggleHighlight().run(), cls: "text-[10px]" },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={btn.run}
                  className={`px-2 py-1 text-xs transition ${btn.cls} ${
                    btn.active ? "bg-[#0F5C4D] text-white" : "hover:bg-white/10"
                  }`}
                >
                  {btn.label}
                </button>
              ))}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={openLinkEditor}
                className={`px-1.5 py-1 hover:bg-white/10 ${
                  hasExistingLink ? "bg-[#0F5C4D]" : ""
                }`}
                title="Enlace"
                aria-label="Enlace"
              >
                <AppIcon name="link" size={14} />
              </button>
            </>
          )}
        </m.div>
      )}
      </AnimatePresence>
      <EditorContent editor={editor} />
    </div>
  );
}

const RichTextBlock = memo(RichTextBlockInner);
export default RichTextBlock;
