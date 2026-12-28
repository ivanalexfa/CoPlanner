"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { generateId } from "@/lib/utils";

type ToastVariant = "success" | "error" | "info";

interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
}

interface ToastContextValue {
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback((variant: ToastVariant, title: string, description?: string) => {
    const id = generateId();
    setItems((prev) => [...prev, { id, variant, title, description }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const value: ToastContextValue = {
    success: useCallback((t, d) => push("success", t, d), [push]),
    error: useCallback((t, d) => push("error", t, d), [push]),
    info: useCallback((t, d) => push("info", t, d), [push]),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {items.map((item) => {
          const border =
            item.variant === "success"
              ? "border-emerald-700/40 dark:border-emerald-600/50"
              : item.variant === "error"
                ? "border-[#B91C1C]/40 dark:border-red-500/50"
                : "border-[#0F5C4D]/40 dark:border-emerald-500/50";
          const icon =
            item.variant === "success"
              ? "check_circle"
              : item.variant === "error"
                ? "error"
                : "info";
          const iconColor =
            item.variant === "success"
              ? "text-emerald-700 dark:text-emerald-400"
              : item.variant === "error"
                ? "text-[#B91C1C] dark:text-red-400"
                : "text-[#0F5C4D] dark:text-emerald-400";

          return (
            <div
              key={item.id}
              className={`pointer-events-auto card-flat border ${border} p-3.5 shadow-sm flex items-start gap-2.5`}
            >
              <span className={`material-symbols-outlined text-[18px] mt-0.5 ${iconColor}`}>
                {icon}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  {item.title}
                </p>
                {item.description && (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-snug">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="text-neutral-400 hover:text-neutral-800 dark:hover:text-white"
                aria-label="Cerrar aviso"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast debe usarse dentro de ToastProvider");
  }
  return ctx;
}
