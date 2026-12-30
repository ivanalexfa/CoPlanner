"use client";

import React, { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { animate, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import {
  computeOriginInitialTransform,
  consumeOrigin,
  type OriginRect,
} from "@/lib/motion/origin";
import { DURATION, EASE_OUT, REDUCED_FADE, SPRING_ORIGIN } from "@/lib/motion/transitions";

/**
 * Waits two animation frames so heavy first-paint pages finish layout before
 * starting a spring animation (adapted from K-Test's `despuesDelPrimerCuadro`).
 */
function afterFirstPaint(fn: () => void): () => void {
  let second = 0;
  const first = requestAnimationFrame(() => {
    second = requestAnimationFrame(fn);
  });
  return () => {
    cancelAnimationFrame(first);
    cancelAnimationFrame(second);
  };
}

/**
 * Clears all inline animation styles once settled so `position: sticky`
 * descendants inside workspace routes are never trapped inside a transformed
 * containing block.
 */
function clearInlineStyles(el: HTMLElement | null): void {
  if (!el) return;
  el.style.transform = "";
  el.style.transformOrigin = "";
  el.style.opacity = "";
  el.style.boxShadow = "";
  el.style.willChange = "";
}

export default function WorkspaceTemplate({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const reduced = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const originRef = useRef<OriginRect | null | undefined>(undefined);

  if (originRef.current === undefined) {
    originRef.current = consumeOrigin(pathname);
  }

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const origin = originRef.current;
    let controls: AnimationPlaybackControls | null = null;
    let cancelPaint: (() => void) | null = null;

    if (reduced) {
      el.style.opacity = "0";
      controls = animate(el, { opacity: 1 }, {
        ...REDUCED_FADE,
        onComplete: () => clearInlineStyles(el),
      });
    } else if (origin) {
      const targetRect = el.getBoundingClientRect();
      const initial = computeOriginInitialTransform(origin, {
        left: targetRect.left,
        top: targetRect.top,
        width: targetRect.width || window.innerWidth,
        height: targetRect.height || window.innerHeight,
      });

      el.style.willChange = "transform, opacity";
      el.style.transformOrigin = `${initial.originX}px ${initial.originY}px`;
      el.style.transform = `translate3d(${initial.x}px, ${initial.y}px, 0) scale(${initial.scale})`;
      el.style.opacity = "0.55";
      el.style.boxShadow = "0 20px 50px rgba(14, 23, 21, 0.22)";

      cancelPaint = afterFirstPaint(() => {
        controls = animate(
          el,
          {
            transform: "translate3d(0px, 0px, 0px) scale(1)",
            opacity: 1,
          },
          {
            ...SPRING_ORIGIN,
            onComplete: () => clearInlineStyles(el),
          }
        );
      });
    } else {
      el.style.willChange = "transform, opacity";
      el.style.opacity = "0";
      el.style.transform = "translate3d(0px, 6px, 0px)";
      controls = animate(
        el,
        {
          transform: "translate3d(0px, 0px, 0px)",
          opacity: 1,
        },
        {
          duration: DURATION.enter,
          ease: EASE_OUT,
          onComplete: () => clearInlineStyles(el),
        }
      );
    }

    return () => {
      cancelPaint?.();
      controls?.stop();
      clearInlineStyles(el);
    };
  }, [pathname, reduced]);

  return (
    <div ref={containerRef} className="min-w-0">
      {children}
    </div>
  );
}
