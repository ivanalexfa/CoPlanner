"use client";

import React, { useEffect } from "react";
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  m,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import { initPressPhysics } from "./press-physics";
import {
  DURATION,
  EASE_OUT,
  REDUCED_FADE,
  SPRING_LAYOUT,
  SPRING_NUMBER,
  SPRING_POP,
} from "./transitions";

const loadFeatures = () => import("./features").then((mod) => mod.default);

/**
 * Single workspace-wide Motion runtime (`LazyMotion strict`) plus global
 * delegated tactile press physics.
 */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    return initPressPhysics();
  }, []);

  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/**
 * Shared-element `layoutId` gliding highlight adapted from K-Test's `FondoActivo`.
 * Parent button must be `relative` (plus `isolate` for `variant="fill"`).
 */
export function ActiveIndicator({
  id,
  variant = "fill",
  className = "",
}: {
  id: string;
  variant?: "fill" | "underline" | "rail";
  className?: string;
}) {
  const reduced = useReducedMotion();
  const variantClasses =
    variant === "underline"
      ? "pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#0F5C4D] dark:bg-emerald-400"
      : variant === "rail"
        ? "pointer-events-none absolute left-0 top-1 bottom-1 w-[2px] bg-[#0F5C4D] dark:bg-emerald-400"
        : "pointer-events-none absolute inset-0 -z-10 bg-neutral-900/[0.09] dark:bg-white/[0.12]";

  return (
    <m.span
      layoutId={id}
      aria-hidden="true"
      transition={reduced ? REDUCED_FADE : SPRING_LAYOUT}
      className={`${variantClasses} ${className}`}
    />
  );
}

/**
 * Critically-damped rolling integer counter adapted from K-Test's `NumeroRodante`.
 */
export function RollingNumber({
  value,
  from,
  className = "",
}: {
  value: number;
  from?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const spring = useSpring(reduced ? value : (from ?? value), SPRING_NUMBER);
  const rounded = useTransform(spring, (v) => String(Math.round(v)));

  useEffect(() => {
    if (reduced) spring.jump(value);
    else spring.set(value);
  }, [value, reduced, spring]);

  return <m.span className={`tabular-nums ${className}`}>{rounded}</m.span>;
}

/**
 * Subtle micro-rebound when a selection toggles active (adapted from K-Test's `Golpe`).
 */
export function TactilePop({
  active,
  from = 0.86,
  className = "",
  children,
}: {
  active: boolean;
  from?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <m.span
      initial={false}
      animate={active && !reduced ? { scale: [from, 1] } : { scale: 1 }}
      transition={reduced ? { duration: 0 } : SPRING_POP}
      className={`inline-flex ${className}`}
    >
      {children}
    </m.span>
  );
}

/**
 * Directional tab/view panel transition (`exit: 140ms`, `enter: 210ms`).
 * Degrades to a clean 150ms opacity fade when reduced motion is enabled.
 */
export function TabPanelSlide({
  panelKey,
  direction = 0,
  className = "",
  children,
}: {
  panelKey: string;
  direction?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const dir = direction === 0 ? 0 : direction > 0 ? 1 : -1;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.div
        key={panelKey}
        initial={reduced ? { opacity: 0 } : { opacity: 0, x: dir * 16 }}
        animate={
          reduced
            ? { opacity: 1, transition: REDUCED_FADE }
            : {
                opacity: 1,
                x: 0,
                transition: { duration: DURATION.enter, ease: EASE_OUT },
              }
        }
        exit={
          reduced
            ? { opacity: 0, transition: REDUCED_FADE }
            : {
                opacity: 0,
                x: -dir * 12,
                transition: { duration: DURATION.exit, ease: "easeIn" },
              }
        }
        className={className}
      >
        {children}
      </m.div>
    </AnimatePresence>
  );
}

/**
 * Wrapper for staggered grids/lists (non-blocking clicks).
 */
export function StaggerList({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={className}>{children}</div>;
}

/**
 * Individual staggered item capped at index 7 (max ~245ms total delay).
 */
export function StaggerItem({
  index,
  className = "",
  children,
}: {
  index: number;
  className?: string;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const delay = reduced ? 0 : Math.min(Math.max(0, index), 7) * 0.035;

  return (
    <m.div
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={
        reduced
          ? REDUCED_FADE
          : { duration: 0.22, ease: EASE_OUT, delay }
      }
      className={className}
    >
      {children}
    </m.div>
  );
}

/**
 * GPU-composited progress bar using `scaleX` from left origin (no layout width thrashing).
 */
export function GpuProgressBar({
  progress,
  className = "h-1.5 bg-neutral-100 dark:bg-[#1C2E29] rounded-none overflow-hidden",
  barClassName = "h-full w-full bg-[#0F5C4D] dark:bg-emerald-500",
}: {
  progress: number;
  className?: string;
  barClassName?: string;
}) {
  const reduced = useReducedMotion();
  const clamped = Math.min(100, Math.max(0, Number.isFinite(progress) ? progress : 0));

  return (
    <div className={className}>
      <m.div
        initial={false}
        animate={{ scaleX: clamped / 100 }}
        transition={reduced ? { duration: 0 } : SPRING_LAYOUT}
        style={{ transformOrigin: "left center" }}
        className={barClassName}
      />
    </div>
  );
}

/**
 * Smooth collapsible container for forms, filter bars, and inline property editors.
 */
export function CollapseSection({
  open,
  className = "",
  children,
}: {
  open: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div
          key="collapse"
          initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
          animate={
            reduced
              ? { opacity: 1, transition: REDUCED_FADE }
              : {
                  height: "auto",
                  opacity: 1,
                  transition: {
                    height: { duration: DURATION.enter, ease: EASE_OUT },
                    opacity: { duration: 0.16, ease: "easeOut" },
                  },
                }
          }
          exit={
            reduced
              ? { opacity: 0, transition: REDUCED_FADE }
              : {
                  height: 0,
                  opacity: 0,
                  transition: {
                    height: { duration: DURATION.exit, ease: "easeIn" },
                    opacity: { duration: 0.1, ease: "easeIn" },
                  },
                }
          }
          className={`overflow-hidden ${className}`}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}
