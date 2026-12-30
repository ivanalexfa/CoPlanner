"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AnimatePresence,
  animate,
  m,
  useMotionValue,
  useReducedMotion,
  type PanInfo,
} from "motion/react";
import { generateId } from "@/lib/utils";
import AppIcon from "@/components/ui/AppIcon";
import {
  getToastDurationMs,
  REDUCED_FADE,
  SPRING_SHEET_SNAP,
  SPRING_TOAST,
} from "@/lib/motion/transitions";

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

const MAX_TOASTS = 3;
const DISMISS_OFFSET_PX = 36;
const DISMISS_VELOCITY = 400;

const ToastContext = createContext<ToastContextValue | null>(null);

const ToastCard = React.forwardRef<
  HTMLDivElement,
  { item: ToastItem; onDismiss: (id: string) => void }
>(function ToastCard({ item, onDismiss }, ref) {
  const reduced = useReducedMotion();
  const y = useMotionValue(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duration = getToastDurationMs(item.variant, Boolean(item.description));
  const remainingRef = useRef<number>(duration ?? 0);
  const startedAtRef = useRef(0);
  const pauseReasonsRef = useRef(new Set<string>());
  const { id } = item;

  const stopTimer = useCallback(() => {
    if (timerRef.current === null) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
    remainingRef.current = Math.max(
      0,
      remainingRef.current - (performance.now() - startedAtRef.current)
    );
  }, []);

  const startTimer = useCallback(() => {
    if (duration === null || timerRef.current !== null || pauseReasonsRef.current.size > 0) {
      return;
    }
    startedAtRef.current = performance.now();
    timerRef.current = setTimeout(() => onDismiss(id), remainingRef.current);
  }, [duration, id, onDismiss]);

  useEffect(() => {
    startTimer();
    const reasons = pauseReasonsRef.current;
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = null;
      reasons.clear();
    };
  }, [startTimer]);

  const pause = (reason: string) => {
    pauseReasonsRef.current.add(reason);
    stopTimer();
  };

  const resume = (reason: string) => {
    pauseReasonsRef.current.delete(reason);
    startTimer();
  };

  const handleDragEnd = (
    _: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    resume("drag");
    if (y.get() < -DISMISS_OFFSET_PX || info.velocity.y < -DISMISS_VELOCITY) {
      onDismiss(id);
    } else {
      animate(y, 0, SPRING_SHEET_SNAP);
    }
  };

  const accentBorder =
    item.variant === "success"
      ? "border-l-[#0F5C4D] dark:border-l-emerald-400"
      : item.variant === "error"
        ? "border-l-[#B91C1C] dark:border-l-red-400"
        : "border-l-[#334155] dark:border-l-slate-300";

  const icon =
    item.variant === "success"
      ? "check_circle"
      : item.variant === "error"
        ? "error"
        : "info";

  const iconColor =
    item.variant === "success"
      ? "text-[#0F5C4D] dark:text-emerald-400"
      : item.variant === "error"
        ? "text-[#B91C1C] dark:text-red-400"
        : "text-[#334155] dark:text-slate-300";

  return (
    <m.div
      ref={ref}
      layout
      role={item.variant === "error" ? "alert" : "status"}
      style={{ y, touchAction: "pan-x" }}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -56, scale: 0.96 }}
      animate={
        reduced
          ? { opacity: 1, transition: REDUCED_FADE }
          : { opacity: 1, y: 0, scale: 1, transition: SPRING_TOAST }
      }
      exit={
        reduced
          ? { opacity: 0, transition: REDUCED_FADE }
          : {
              opacity: 0,
              y: -36,
              scale: 0.97,
              transition: { duration: 0.15, ease: "easeIn" },
            }
      }
      drag="y"
      dragConstraints={{ top: -180, bottom: 0 }}
      dragElastic={{ top: 0.05, bottom: 0.2 }}
      dragMomentum={false}
      onDragStart={() => pause("drag")}
      onDragEnd={handleDragEnd}
      onPointerEnter={(e) => e.pointerType === "mouse" && pause("hover")}
      onPointerLeave={(e) => e.pointerType === "mouse" && resume("hover")}
      onPointerDown={(e) => e.pointerType !== "mouse" && pause("touch")}
      onPointerUp={() => resume("touch")}
      onPointerCancel={() => resume("touch")}
      onFocus={() => pause("focus")}
      onBlur={() => resume("focus")}
      className={`pointer-events-auto w-full card-flat border-l-2 ${accentBorder} shadow-md dark:shadow-none px-3.5 py-3 flex items-start gap-2.5 select-none cursor-grab active:cursor-grabbing`}
    >
      <AppIcon name={icon} size={18} className={`mt-0.5 shrink-0 ${iconColor}`} />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold text-neutral-950 dark:text-neutral-100 leading-snug">
          {item.title}
        </p>
        {item.description && (
          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 leading-snug">
            {item.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(id)}
        className="shrink-0 -mr-1.5 -my-1 min-h-[36px] min-w-[36px] sm:min-h-[28px] sm:min-w-[28px] inline-flex items-center justify-center text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-[color]"
        aria-label="Cerrar aviso"
      >
        <AppIcon name="close" size={16} />
      </button>
    </m.div>
  );
});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const push = useCallback(
    (variant: ToastVariant, title: string, description?: string) => {
      const id = generateId();
      setItems((prev) => {
        const next = [...prev, { id, variant, title, description }];
        return next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
      });
    },
    []
  );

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
        className="fixed top-4 left-1/2 -translate-x-1/2 z-[95] flex flex-col items-center gap-2 max-w-md w-[calc(100vw-2rem)] pointer-events-none"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {items.map((item) => (
            <ToastCard key={item.id} item={item} onDismiss={dismiss} />
          ))}
        </AnimatePresence>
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
