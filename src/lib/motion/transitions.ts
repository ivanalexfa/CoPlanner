export const DURATION = {
  exit: 0.14,
  enter: 0.21,
  move: 0.32,
} as const;

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_TACTILE = [0.2, 0.9, 0.3, 1.12] as const;

/** Sliding active indicators (tabs, segmented controls, sidebar rail). */
export const SPRING_LAYOUT = {
  type: "spring",
  stiffness: 460,
  damping: 38,
  mass: 1,
} as const;

/** Modals, popovers, mobile drawer, and bottom sheets. */
export const SPRING_PANEL = {
  type: "spring",
  stiffness: 440,
  damping: 36,
  mass: 1,
} as const;

/** Mac-style origin expansion from clicked card to destination view. */
export const SPRING_ORIGIN = {
  type: "spring",
  visualDuration: 0.32,
  bounce: 0.08,
} as const;

/** Subtle micro-rebound reserved for selection pops and toggles. */
export const SPRING_POP = {
  type: "spring",
  stiffness: 540,
  damping: 20,
  mass: 1,
} as const;

/** Critically-damped spring for rolling integer counters. */
export const SPRING_NUMBER = {
  stiffness: 240,
  damping: 30,
  mass: 1,
} as const;

/** Floating top-center toasts. */
export const SPRING_TOAST = {
  type: "spring",
  stiffness: 440,
  damping: 34,
  mass: 1,
} as const;

/** Snap-back spring after incomplete swipe-to-dismiss gestures. */
export const SPRING_SHEET_SNAP = {
  type: "spring",
  stiffness: 520,
  damping: 42,
  mass: 1,
} as const;

/** Accessible fallback for prefers-reduced-motion: reduce. */
export const REDUCED_FADE = {
  duration: 0.15,
  ease: "linear",
} as const;

export type ToastDurationVariant = "success" | "error" | "info";

export const TOAST_DURATIONS = {
  successShort: 4000,
  successDetailed: 6000,
  info: 8000,
  error: null,
} as const;

/**
 * WCAG 2.2.1 reading durations:
 * - errors persist until explicitly dismissed (`null`)
 * - informational notices stay 8 s
 * - success stays 4 s (6 s with a description line)
 */
export function getToastDurationMs(
  variant: ToastDurationVariant,
  hasDescription: boolean
): number | null {
  if (variant === "error") return TOAST_DURATIONS.error;
  if (variant === "info") return TOAST_DURATIONS.info;
  return hasDescription
    ? TOAST_DURATIONS.successDetailed
    : TOAST_DURATIONS.successShort;
}
