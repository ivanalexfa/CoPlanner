"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  closeDisabled?: boolean;
  hasUnsavedChanges?: boolean;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  align?: "center" | "top";
  panelClassName?: string;
  children: React.ReactNode;
}

let openModalCount = 0;
let prevBodyOverflow = "";

export default function Modal({
  open,
  onClose,
  closeDisabled = false,
  hasUnsavedChanges = false,
  ariaLabelledBy,
  ariaLabel,
  align = "center",
  panelClassName = "w-full max-w-lg max-h-[90vh] overflow-y-auto card-flat shadow-xl",
  children,
}: ModalProps) {
  const [mounted, setMounted] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open || !hasUnsavedChanges) {
      setConfirmDiscard(false);
    }
  }, [open, hasUnsavedChanges]);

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

  const attemptDismiss = useCallback(() => {
    if (closeDisabled) return;
    if (hasUnsavedChanges && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  }, [closeDisabled, hasUnsavedChanges, confirmDiscard, onClose]);

  useEffect(() => {
    if (!open || closeDisabled) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") attemptDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeDisabled, attemptDismiss]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-[80] !m-0 bg-neutral-950/45 dark:bg-black/65 backdrop-blur-[2px] flex p-4 ${
        align === "top"
          ? "items-start justify-center pt-[12vh]"
          : "items-center justify-center"
      }`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) attemptDismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={ariaLabelledBy}
        aria-label={ariaLabel}
        className={panelClassName}
      >
        {confirmDiscard && (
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
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}
