"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import Modal from "./Modal";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "default";
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setOptions(null);
    if (resolve) resolve(value);
  }, []);

  const confirm = useCallback<ConfirmFn>((nextOptions) => {
    if (resolverRef.current) {
      resolverRef.current(false);
    }
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setOptions(nextOptions);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
    };
  }, []);

  const isDanger = options?.tone === "danger";

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(options)}
        onClose={() => settle(false)}
        ariaLabelledBy="confirm-dialog-title"
        panelClassName="w-full max-w-md card-flat shadow-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-[#263D37]">
          <p
            className={`text-[10px] font-mono-tech uppercase tracking-widest font-semibold ${
              isDanger
                ? "text-[#B91C1C] dark:text-red-400"
                : "text-[#0F5C4D] dark:text-emerald-400"
            }`}
          >
            {isDanger ? "Confirmar eliminación" : "Confirmación"}
          </p>
          <h2
            id="confirm-dialog-title"
            className="text-base font-bold text-neutral-950 dark:text-white mt-0.5"
          >
            {options?.title}
          </h2>
        </div>

        {options?.description && (
          <div className="px-5 py-4 text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
            {options.description}
          </div>
        )}

        <div className="px-5 py-3 bg-neutral-50/70 dark:bg-[#0E1715]/50 border-t border-neutral-200 dark:border-[#263D37] flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => settle(false)}
            className="btn-secondary"
          >
            {options?.cancelLabel || "Cancelar"}
          </button>
          <button
            type="button"
            onClick={() => settle(true)}
            className={
              isDanger
                ? "inline-flex items-center justify-center gap-2 px-4 py-2 rounded-none bg-[#B91C1C] hover:bg-[#991B1B] active:bg-[#7F1D1D] text-white text-xs font-semibold tracking-wider uppercase transition"
                : "btn-primary"
            }
          >
            {options?.confirmLabel || "Confirmar"}
          </button>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error("useConfirm debe usarse dentro de ConfirmProvider");
  }
  return ctx;
}
