"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  animate,
  m,
  useMotionValue,
  useReducedMotion,
  type AnimationPlaybackControls,
} from "motion/react";
import { CollapseSection } from "@/lib/motion/primitives";
import {
  DURATION,
  REDUCED_FADE,
  SPRING_PANEL,
  SPRING_SHEET_SNAP,
} from "@/lib/motion/transitions";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  closeDisabled?: boolean;
  hasUnsavedChanges?: boolean;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  align?: "center" | "top";
  mobileSheet?: boolean;
  panelClassName?: string;
  children: React.ReactNode;
}

const SHEET_DISMISS_RATIO = 0.4;
const SHEET_DISMISS_VELOCITY = 500;
const DRAG_THRESHOLD_PX = 6;

let openModalCount = 0;
let prevBodyOverflow = "";

function rubberBand(upPx: number): number {
  return -Math.min(40, Math.sqrt(upPx) * 3.5);
}

function verticalVelocity(samples: readonly { t: number; y: number }[]): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const first = samples.find((s) => last.t - s.t <= 100) ?? samples[0];
  const dt = last.t - first.t;
  return dt > 0 ? ((last.y - first.y) / dt) * 1000 : 0;
}

function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 767.98px)").matches;
}

export default function Modal({
  open,
  onClose,
  closeDisabled = false,
  hasUnsavedChanges = false,
  ariaLabelledBy,
  ariaLabel,
  align = "center",
  mobileSheet = true,
  panelClassName = "w-full max-w-lg max-h-[90vh] overflow-y-auto card-flat shadow-xl",
  children,
}: ModalProps) {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [isSheetMode, setIsSheetMode] = useState(false);

  const sheetY = useMotionValue(0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef({
    pointerId: -1,
    phase: "idle" as "idle" | "wait" | "dragging",
    startX: 0,
    startY: 0,
    originY: 0,
    height: 400,
    samples: [] as { t: number; y: number }[],
    anim: null as AnimationPlaybackControls | null,
  });

  const useSheet = mobileSheet && align === "center";

  useEffect(() => {
    setMounted(true);
    const mq = window.matchMedia("(max-width: 767.98px)");
    const sync = () => setIsSheetMode(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    if (!open || !hasUnsavedChanges) {
      setConfirmDiscard(false);
    }
    if (open) {
      gestureRef.current.anim?.stop();
      sheetY.set(0);
    }
  }, [open, hasUnsavedChanges, sheetY]);

  useEffect(() => {
    if (!open || !mounted) return;

    if (openModalCount === 0) {
      prevBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    openModalCount += 1;

    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = prevBodyOverflow;
      }
    };
  }, [open, mounted]);

  useEffect(() => {
    const gesture = gestureRef.current;
    return () => {
      gesture.anim?.stop();
    };
  }, []);

  const attemptDismiss = useCallback(() => {
    if (closeDisabled) return false;
    if (hasUnsavedChanges && !confirmDiscard) {
      setConfirmDiscard(true);
      return false;
    }
    setConfirmDiscard(false);
    onClose();
    return true;
  }, [closeDisabled, hasUnsavedChanges, confirmDiscard, onClose]);

  useEffect(() => {
    if (!open || closeDisabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") attemptDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeDisabled, attemptDismiss]);

  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!useSheet || closeDisabled || ev.pointerType !== "touch" || !ev.isPrimary) return;
    if (!isMobileViewport()) return;
    if (!(ev.target as Element).closest("[data-sheet-handle]")) return;

    const g = gestureRef.current;
    g.anim?.stop();
    g.anim = null;
    g.pointerId = ev.pointerId;
    g.phase = "wait";
    g.startX = ev.clientX;
    g.startY = ev.clientY;
    g.samples = [{ t: ev.timeStamp, y: ev.clientY }];
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (ev.pointerId !== g.pointerId) return;

    if (g.phase === "wait") {
      const dx = ev.clientX - g.startX;
      const dy = ev.clientY - g.startY;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < DRAG_THRESHOLD_PX) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        g.phase = "idle";
        g.pointerId = -1;
        return;
      }
      g.phase = "dragging";
      g.originY = ev.clientY - Math.sign(dy) * DRAG_THRESHOLD_PX;
      g.height = panelRef.current?.offsetHeight ?? 400;
      panelRef.current?.setPointerCapture(ev.pointerId);
    }

    if (g.phase !== "dragging") return;
    const raw = ev.clientY - g.originY;
    g.samples.push({ t: ev.timeStamp, y: ev.clientY });
    if (g.samples.length > 8) g.samples.shift();
    sheetY.set(raw >= 0 ? raw : rubberBand(-raw));
  };

  const handlePointerUp = (
    ev: React.PointerEvent<HTMLDivElement>,
    cancelled: boolean
  ) => {
    const g = gestureRef.current;
    if (ev.pointerId !== g.pointerId) return;
    g.pointerId = -1;
    if (g.phase !== "dragging") {
      g.phase = "idle";
      return;
    }
    g.phase = "idle";

    const velocity = cancelled ? 0 : verticalVelocity(g.samples);
    const current = sheetY.get();
    const shouldClose =
      !cancelled &&
      (current > g.height * SHEET_DISMISS_RATIO ||
        (velocity > SHEET_DISMISS_VELOCITY && current > DRAG_THRESHOLD_PX));

    if (shouldClose && (!hasUnsavedChanges || confirmDiscard)) {
      g.anim = animate(sheetY, g.height, {
        type: "spring",
        stiffness: 420,
        damping: 40,
        velocity,
        onComplete: () => {
          g.anim = null;
          setConfirmDiscard(false);
          onClose();
        },
      });
    } else {
      if (shouldClose) {
        setConfirmDiscard(true);
      }
      g.anim = animate(sheetY, 0, {
        ...SPRING_SHEET_SNAP,
        velocity,
        onComplete: () => {
          g.anim = null;
        },
      });
    }
  };

  if (!mounted) return null;

  const sheetActive = useSheet && isSheetMode;

  const panelInitial = reduced
    ? { opacity: 0 }
    : sheetActive
      ? { opacity: 0.9, y: "100%" }
      : { opacity: 0, scale: 0.96, y: align === "top" ? -10 : 8 };

  const panelAnimate = reduced
    ? { opacity: 1, transition: REDUCED_FADE }
    : sheetActive
      ? { opacity: 1, y: 0, transition: SPRING_PANEL }
      : { opacity: 1, scale: 1, y: 0, transition: SPRING_PANEL };

  const panelExit = reduced
    ? { opacity: 0, transition: REDUCED_FADE }
    : sheetActive
      ? { opacity: 0.9, y: "100%", transition: { duration: 0.18, ease: "easeIn" as const } }
      : {
          opacity: 0,
          scale: 0.97,
          y: 4,
          transition: { duration: DURATION.exit, ease: "easeIn" as const },
        };

  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div
          key="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: reduced ? 0.15 : 0.18 } }}
          exit={{ opacity: 0, transition: { duration: DURATION.exit } }}
          className={`fixed inset-0 z-[80] !m-0 bg-neutral-950/45 dark:bg-black/65 backdrop-blur-[2px] flex ${
            align === "top"
              ? "items-start justify-center pt-[12vh] p-4"
              : useSheet
                ? "items-end justify-center p-0 md:items-center md:p-4"
                : "items-center justify-center p-4"
          }`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) attemptDismiss();
          }}
        >
          <m.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={ariaLabelledBy}
            aria-label={ariaLabel}
            style={sheetActive ? { y: sheetY } : undefined}
            initial={panelInitial}
            animate={panelAnimate}
            exit={panelExit}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(e) => handlePointerUp(e, false)}
            onPointerCancel={(e) => handlePointerUp(e, true)}
            className={`${panelClassName} ${
              useSheet
                ? "max-md:w-full max-md:max-w-none max-md:max-h-[92dvh] max-md:border-x-0 max-md:border-b-0 max-md:pb-[env(safe-area-inset-bottom)]"
                : ""
            }`}
          >
            {useSheet && (
              <div
                aria-hidden="true"
                data-sheet-handle
                className="md:hidden h-9 w-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none shrink-0"
              >
                <span className="block h-1 w-10 bg-neutral-300 dark:bg-[#263D37]" />
              </div>
            )}
            <CollapseSection open={confirmDiscard}>
              <div className="sticky top-0 z-10 bg-amber-50 dark:bg-amber-950/80 border-b border-amber-200 dark:border-amber-800 px-5 py-2.5 flex items-center justify-between gap-3 text-xs">
                <span className="text-amber-900 dark:text-amber-200 font-medium">
                  Tienes cambios sin guardar.
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="text-neutral-700 dark:text-neutral-200 hover:underline font-medium"
                  >
                    Seguir editando
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDiscard(false);
                      onClose();
                    }}
                    className="text-[#B91C1C] dark:text-red-300 font-semibold hover:underline"
                  >
                    Descartar
                  </button>
                </div>
              </div>
            </CollapseSection>
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
