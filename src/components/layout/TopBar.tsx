"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { apiFetch } from "@/lib/api-client";
import { useWorkspace } from "./WorkspaceContext";
import NotificationBell from "./NotificationBell";
import { getInitials } from "@/lib/utils";
import AppIcon from "@/components/ui/AppIcon";
import { DURATION, EASE_OUT, REDUCED_FADE } from "@/lib/motion/transitions";

interface TopBarProps {
  onOpenMobileMenu: () => void;
}

export default function TopBar({ onOpenMobileMenu }: TopBarProps) {
  const router = useRouter();
  const reduced = useReducedMotion();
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
    const applyTheme = () => {
      setDark(next);
      if (next) {
        document.documentElement.classList.add("dark");
        localStorage.setItem("coplanner.theme", "dark");
      } else {
        document.documentElement.classList.remove("dark");
        localStorage.setItem("coplanner.theme", "light");
      }
    };

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };
    if (!prefersReduced && typeof doc.startViewTransition === "function") {
      doc.startViewTransition(applyTheme);
    } else {
      applyTheme();
    }
  };

  const handleLogout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  };

  return (
    <header className="h-16 sticky top-0 z-40 isolate bg-white dark:bg-[#14211E] border-b border-neutral-200 dark:border-[#263D37] px-4 sm:px-6 flex items-center justify-between gap-4 print:hidden">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="md:hidden min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 -ml-2 text-neutral-600 dark:text-neutral-300"
          aria-label="Abrir menú"
        >
          <AppIcon name="menu" size={20} />
        </button>

        <AnimatePresence mode="wait" initial={false}>
          {saveState !== "idle" && (
            <m.span
              key={saveState}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              animate={
                reduced
                  ? { opacity: 1, transition: REDUCED_FADE }
                  : { opacity: 1, y: 0, transition: { duration: 0.16, ease: EASE_OUT } }
              }
              exit={
                reduced
                  ? { opacity: 0, transition: REDUCED_FADE }
                  : { opacity: 0, y: 4, transition: { duration: DURATION.exit } }
              }
              className={`inline-flex items-center gap-1.5 text-[11px] font-mono-tech uppercase tracking-wider ${
                saveState === "error"
                  ? "text-[#B91C1C] dark:text-red-400"
                  : saveState === "saving"
                    ? "text-[#0F5C4D] dark:text-emerald-400"
                    : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              <AppIcon
                name={saveState === "saving" ? "sync" : saveState === "error" ? "cloud_off" : "cloud_done"}
                size={14}
                className={saveState === "saving" ? "motion-safe:animate-spin" : ""}
              />
              {saveState === "saving"
                ? "Guardando…"
                : saveState === "error"
                  ? "Error al guardar"
                  : "Guardado"}
            </m.span>
          )}
        </AnimatePresence>
      </div>

      <div className="flex items-center gap-1 sm:gap-3">
        <button
          type="button"
          onClick={toggleTheme}
          className="min-h-[40px] min-w-[40px] max-md:min-h-[44px] max-md:min-w-[44px] inline-flex items-center justify-center p-2 rounded-sm text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-[#1C2E29] transition-[background-color,color] duration-150"
          title={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
        >
          <AppIcon name={dark ? "light_mode" : "dark_mode"} size={20} />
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
              className="min-h-[40px] min-w-[40px] max-md:min-h-[44px] max-md:min-w-[44px] inline-flex items-center justify-center p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-[color] duration-150"
            >
              <AppIcon name="logout" size={18} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
