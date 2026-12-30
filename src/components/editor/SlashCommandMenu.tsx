"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { SLASH_COMMANDS } from "./types";
import type { BlockType } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { REDUCED_FADE, SPRING_PANEL } from "@/lib/motion/transitions";

interface SlashCommandMenuProps {
  open: boolean;
  position: { top: number; left: number };
  onSelect: (type: BlockType) => void;
  onClose: () => void;
}

export default function SlashCommandMenu({
  open,
  position,
  onSelect,
  onClose,
}: SlashCommandMenuProps) {
  const reduced = useReducedMotion();
  const [filter, setFilter] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setFilter("");
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const items = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.description.toLowerCase().includes(q) ||
        cmd.keywords.some((k) => k.includes(q))
    );
  }, [filter]);

  useEffect(() => {
    setActiveIndex(0);
  }, [filter]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && items[activeIndex]) {
      e.preventDefault();
      onSelect(items[activeIndex].type);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <m.div
          key="slash-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.1 } }}
          exit={{ opacity: 0, transition: { duration: 0.1 } }}
          className="fixed inset-0 z-[75]"
          onClick={onClose}
        >
          <m.div
            key="slash-menu"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
            animate={
              reduced
                ? { opacity: 1, transition: REDUCED_FADE }
                : { opacity: 1, scale: 1, y: 0, transition: SPRING_PANEL }
            }
            exit={
              reduced
                ? { opacity: 0, transition: REDUCED_FADE }
                : { opacity: 0, scale: 0.97, y: -4, transition: { duration: 0.12, ease: "easeIn" } }
            }
            className="fixed w-72 max-h-80 flex flex-col card-flat shadow-xl overflow-hidden"
            style={{
              top: Math.min(position.top + 8, typeof window !== "undefined" ? window.innerHeight - 340 : 400),
              left: Math.min(Math.max(16, position.left), typeof window !== "undefined" ? window.innerWidth - 304 : 200),
              transformOrigin: "top left",
            }}
            onClick={(e) => e.stopPropagation()}
          >
        <div className="px-3 py-2 border-b border-neutral-200 dark:border-[#263D37]">
          <input
            ref={inputRef}
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Filtrar tipo de bloque…"
            className="w-full border-0 bg-transparent p-0 text-xs focus:ring-0 text-neutral-900 dark:text-white placeholder:text-neutral-400"
          />
        </div>

        <div className="overflow-y-auto py-1">
          {items.length === 0 ? (
            <p className="px-3 py-4 text-xs text-neutral-400 text-center">
              Sin bloques que coincidan
            </p>
          ) : (
            items.map((cmd, idx) => (
              <button
                key={cmd.type}
                type="button"
                onClick={() => onSelect(cmd.type)}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition ${
                  idx === activeIndex
                    ? "bg-[#0F5C4D]/10 text-[#0F5C4D] dark:text-emerald-300"
                    : "text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-[#1C2E29]"
                }`}
              >
                <span className="w-8 h-8 rounded-sm border border-neutral-200 dark:border-[#263D37] bg-white dark:bg-[#0E1715] flex items-center justify-center shrink-0">
                  <AppIcon name={cmd.icon} size={18} className="text-[#0F5C4D] dark:text-emerald-400" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold truncate">{cmd.label}</span>
                  <span className="block text-[10px] text-neutral-400 truncate">
                    {cmd.description}
                  </span>
                </span>
              </button>
            ))
          )}
        </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
