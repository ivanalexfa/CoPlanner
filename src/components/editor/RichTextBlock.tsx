"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import Highlight from "@tiptap/extension-highlight";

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
  const [toolbarPos, setToolbarPos] = useState<{ top: number; left: number } | null>(null);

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
            const coords = view.coordsAtPos(view.state.selection.from);
            const rect = new DOMRect(coords.left, coords.top, 0, coords.bottom - coords.top);
            setTimeout(() => onSlashRef.current?.(rect), 0);
          }
        }
        return false;
      },
    },
    onFocus: ({ editor: ed }) => updateToolbar(ed),
    onSelectionUpdate: ({ editor: ed }) => updateToolbar(ed),
    onBlur: () => setToolbarPos(null),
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
    if (readOnly) setToolbarPos(null);
  }, [readOnly]);

  if (!editor) {
    return (
      <div
        className={`min-h-[1.4em] text-neutral-400 ${className}`}
        dangerouslySetInnerHTML={{ __html: content || "" }}
      />
    );
  }

  const toggleLink = () => {
    const prev = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("URL del enlace (https://...)", prev || "https://");
    if (url === null) return;
    if (url.trim() === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      {!readOnly && toolbarPos && (
        <div
          onMouseDown={(e) => e.preventDefault()}
          style={{ top: toolbarPos.top, left: toolbarPos.left }}
          className="absolute z-50 flex items-center gap-0.5 bg-[#14211E] text-white p-1 shadow-lg border border-[#263D37]"
        >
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
            onClick={toggleLink}
            className={`px-1.5 py-1 hover:bg-white/10 ${
              editor.isActive("link") ? "bg-[#0F5C4D]" : ""
            }`}
            title="Enlace"
          >
            <span className="material-symbols-outlined text-[14px]">link</span>
          </button>
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}

const RichTextBlock = memo(RichTextBlockInner);
export default RichTextBlock;
