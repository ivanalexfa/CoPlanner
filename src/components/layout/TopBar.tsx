"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { useWorkspace } from "./WorkspaceContext";
import NotificationBell from "./NotificationBell";
import { getInitials } from "@/lib/utils";

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

export default function TopBar({ onOpenMobileMenu }: TopBarProps) {
  const router = useRouter();
  const { profile, isAdmin, saveState } = useWorkspace();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const stored = typeof window !== "undefined" ? localStorage.getItem("coplanner.theme") : null;
    if (stored === "dark") {
      document.documentElement.classList.add("dark");
      setDark(true);
    }
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    if (next) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("coplanner.theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("coplanner.theme", "light");
    }
  };

  const handleLogout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  };

  return (
    <header className="h-16 sticky top-0 z-40 bg-white/95 dark:bg-[#14211E]/95 backdrop-blur-md border-b border-neutral-200 dark:border-[#263D37] px-4 sm:px-6 flex items-center justify-between gap-4 print:hidden">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="md:hidden p-1.5 -ml-1 text-neutral-600 dark:text-neutral-300"
          aria-label="Abrir menú"
        >
          <span className="material-symbols-outlined text-[22px]">menu</span>
        </button>

        {saveState !== "idle" && (
          <span
            className={`inline-flex items-center gap-1.5 text-[11px] font-mono-tech uppercase tracking-wider ${
              saveState === "error"
                ? "text-[#B91C1C] dark:text-red-400"
                : saveState === "saving"
                  ? "text-[#0F5C4D] dark:text-emerald-400"
                  : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            <span className="material-symbols-outlined text-[14px]">
              {saveState === "saving"
                ? "sync"
                : saveState === "error"
                  ? "cloud_off"
                  : "cloud_done"}
            </span>
            {saveState === "saving"
              ? "Guardando…"
              : saveState === "error"
                ? "Error al guardar"
                : "Guardado"}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={toggleTheme}
          className="p-2 rounded-sm text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-[#1C2E29] transition"
          title={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
        >
          <span className="material-symbols-outlined text-[20px]">
            {dark ? "light_mode" : "dark_mode"}
          </span>
        </button>

        <NotificationBell />

        {profile && (
          <div className="flex items-center gap-2.5 pl-2.5 border-l border-neutral-200 dark:border-[#263D37]">
            <div className="hidden sm:flex flex-col text-right leading-none space-y-1">
              <span className="text-xs font-semibold text-neutral-900 dark:text-white truncate max-w-[160px]">
                {profile.full_name || profile.email}
              </span>
              <span className="text-[10px] text-neutral-500 dark:text-neutral-400 font-mono-tech uppercase tracking-wider">
                {isAdmin ? "Administrador" : "Miembro"}
              </span>
            </div>
            <div className="w-8 h-8 rounded-none bg-[#0F5C4D] text-white flex items-center justify-center text-xs font-semibold font-mono-tech">
              {getInitials(profile.full_name, profile.email)}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition"
            >
              <span className="material-symbols-outlined text-[19px]">logout</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
