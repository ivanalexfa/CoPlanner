"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useWorkspace } from "./WorkspaceContext";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export default function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const { projects, pages, isAdmin } = useWorkspace();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shortcuts = [
      { id: "go-home", label: isAdmin ? "Dashboard de Proyectos" : "Mis Proyectos", icon: "dashboard", href: isAdmin ? "/admin/dashboard" : "/proyectos", group: "Accesos" },
      { id: "go-day", label: "Mi Día (Bitácora Diaria)", icon: "today", href: "/mi-dia", group: "Accesos" },
      ...(isAdmin ? [{ id: "go-users", label: "Usuarios y Roles", icon: "group", href: "/admin/usuarios", group: "Accesos" }] : []),
    ];

    const projectItems = projects.map((p) => ({
      id: `proj-${p.id}`,
      label: p.title,
      icon: "folder",
      href: `/proyectos/${p.id}`,
      group: "Proyectos",
    }));

    const pageItems = pages
      .filter((pg) => pg.entity_type === "document")
      .map((pg) => ({
        id: `page-${pg.id}`,
        label: pg.title || "Sin título",
        icon: pg.icon || "description",
        href: `/paginas/${pg.id}`,
        group: pg.scope === "private" ? "Privado" : pg.scope === "workspace" ? "Espacio de trabajo" : "Páginas de proyecto",
      }));

    const all = [...shortcuts, ...projectItems, ...pageItems];
    if (!q) return all.slice(0, 14);
    return all.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 20);
  }, [query, projects, pages, isAdmin]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-neutral-950/40 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg card-flat shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-neutral-200 dark:border-[#263D37]">
          <span className="material-symbols-outlined text-[18px] text-neutral-400">search</span>
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar proyectos, páginas o ir a una sección…"
            className="w-full bg-transparent border-0 focus:ring-0 text-sm text-neutral-900 dark:text-white placeholder:text-neutral-400 p-0"
          />
          <kbd className="text-[10px] font-mono-tech uppercase px-1.5 py-0.5 rounded-sm bg-neutral-100 dark:bg-[#1C2E29] text-neutral-500">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-2">
          {results.length === 0 ? (
            <p className="text-xs text-neutral-400 text-center py-8">
              Sin resultados para “{query}”.
            </p>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  router.push(item.href);
                  onClose();
                }}
                className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-neutral-50 dark:hover:bg-[#1C2E29] text-left transition"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="material-symbols-outlined text-[18px] text-[#0F5C4D] dark:text-emerald-400">
                    {item.icon}
                  </span>
                  <span className="text-sm text-neutral-900 dark:text-neutral-100 truncate">
                    {item.label}
                  </span>
                </span>
                <span className="text-[10px] font-mono-tech uppercase tracking-wider text-neutral-400 shrink-0 ml-2">
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
