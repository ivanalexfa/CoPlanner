"use client";

import React, { useEffect, useRef } from "react";

interface CoPlannerLogoProps {
  collapsed?: boolean;
  animated?: boolean;
  speed?: "normal" | "fast";
  entered?: boolean;
  height?: number;
  className?: string;
}

const WORD = "Planner";
const WORD_X = 33.5;
const WORD_Y = 27;
const FONT_SIZE = 24;
const FULL_VB_W = 120;
const COMPACT_VB_W = 32;
const VB_H = 32;
const FALLBACK_WIDTHS = [0, 14, 20, 33, 46, 59, 72, 82];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

interface AnimState {
  n: number;
  vbW: number;
  lastVbW?: number;
  curA: number;
  curG: number;
  cx: number;
  widths: number[];
  raf: number;
  run: number;
  busy: boolean;
  last: number;
  prev: number;
  ready: boolean;
  wantCollapsed: boolean;
  shownCollapsed: boolean;
  wake?: () => void;
  sync?: () => void;
}

/**
 * Logotipo escalable de CoPlanner: dos trazos geométricos puros (C + o)
 * que se leen nítidos desde favicon 16×16 y forman directamente las letras "Co"
 * integradas con el namemark "Planner".
 * Con `animated` activo, el monograma entra ensamblándose y "Planner" se escribe
 * con efecto máquina de escribir al pasar de `collapsed={true}` a `collapsed={false}`.
 */
export default function CoPlannerLogo({
  collapsed = false,
  animated = false,
  speed = "normal",
  entered = true,
  height = 28,
  className = "",
}: CoPlannerLogoProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const textRef = useRef<SVGTextElement | null>(null);
  const measRef = useRef<SVGTextElement | null>(null);
  const curRef = useRef<SVGRectElement | null>(null);
  const animRef = useRef<AnimState | null>(null);

  if (animated && animRef.current === null) {
    const startCollapsed = collapsed;
    const startN = startCollapsed ? 0 : WORD.length;
    const startVbW = startCollapsed ? COMPACT_VB_W : FULL_VB_W;
    animRef.current = {
      n: startN,
      vbW: startVbW,
      curA: 0,
      curG: 0,
      cx: WORD_X + FALLBACK_WIDTHS[startN],
      widths: FALLBACK_WIDTHS,
      raf: 0,
      run: 0,
      busy: false,
      last: 0,
      prev: 0,
      ready: false,
      wantCollapsed: collapsed,
      shownCollapsed: startCollapsed,
    };
  }

  useEffect(() => {
    if (!animated) return;
    const s = animRef.current;
    if (!s) return;
    let alive = true;

    const draw = (now: number) => {
      const dt = Math.min(50, now - (s.prev || now));
      s.prev = now;
      const k = (f: number) => 1 - Math.pow(1 - f, dt / 16.7 || 1);

      s.curA += (s.curG - s.curA) * k(0.22);

      const w = s.widths[s.n] ?? 0;
      const expandedVbW = Math.max(
        COMPACT_VB_W,
        WORD_X + (s.widths[WORD.length] ?? FALLBACK_WIDTHS[WORD.length]) + 4
      );
      const targetVbW =
        s.n === 0 && s.curG === 0 && s.wantCollapsed
          ? COMPACT_VB_W
          : s.n === WORD.length && s.curG === 0 && !s.wantCollapsed
            ? expandedVbW
            : Math.max(COMPACT_VB_W, WORD_X + w + 5);

      s.vbW += (targetVbW - s.vbW) * k(targetVbW > s.vbW ? 0.24 : 0.16);

      const targetCx = WORD_X + w + 1.5;
      s.cx = targetCx > s.cx || !s.cx ? targetCx : s.cx + (targetCx - s.cx) * k(0.35);

      const svg = svgRef.current;
      const txt = textRef.current;
      const cur = curRef.current;

      if (txt) {
        txt.textContent = WORD.slice(0, s.n);
      }
      if (cur) {
        const blink = now - s.last < 420 || Math.floor(now / 530) % 2 === 0;
        cur.setAttribute("x", String(s.cx));
        cur.setAttribute("opacity", String(s.curA * (blink ? 1 : 0)));
      }
      if (svg) {
        const vb = Math.round(s.vbW * 100) / 100;
        if (vb !== s.lastVbW) {
          s.lastVbW = vb;
          svg.setAttribute("viewBox", `0 0 ${vb} ${VB_H}`);
          svg.setAttribute("width", String((vb * height) / VB_H));
        }
      }

      const settled =
        !s.busy &&
        Math.abs(s.curG - s.curA) < 0.004 &&
        Math.abs(targetVbW - s.vbW) < 0.08 &&
        Math.abs(targetCx - s.cx) < 0.08;

      if (settled) {
        s.curA = s.curG;
        s.vbW = targetVbW;
        s.cx = targetCx;
        if (svg) {
          const vb = Math.round(s.vbW * 100) / 100;
          if (vb !== s.lastVbW) {
            s.lastVbW = vb;
            svg.setAttribute("viewBox", `0 0 ${vb} ${VB_H}`);
            svg.setAttribute("width", String((vb * height) / VB_H));
          }
        }
        if (cur) {
          cur.setAttribute("opacity", String(s.curA));
        }
        s.raf = 0;
        s.prev = 0;
      } else if (alive) {
        s.raf = requestAnimationFrame(draw);
      }
    };

    s.wake = () => {
      if (!s.raf && alive) {
        s.raf = requestAnimationFrame(draw);
      }
    };

    const setStep = (n: number) => {
      s.n = n;
      s.last = performance.now();
      s.wake?.();
    };

    const sync = async () => {
      const id = ++s.run;
      const ok = () => alive && id === s.run;
      const target = s.wantCollapsed;

      if (reducedMotion()) {
        const expandedVbW = Math.max(
          COMPACT_VB_W,
          WORD_X + (s.widths[WORD.length] ?? FALLBACK_WIDTHS[WORD.length]) + 4
        );
        s.n = target ? 0 : WORD.length;
        s.curG = 0;
        s.curA = 0;
        s.vbW = target ? COMPACT_VB_W : expandedVbW;
        s.shownCollapsed = target;
        s.busy = false;
        s.wake?.();
        return;
      }

      const isFast = speed === "fast";
      const eraseStep = isFast ? 26 : 45;
      const afterErase = isFast ? 50 : 110;
      const beforeType = isFast ? 35 : 140;
      const typeBase = isFast ? 40 : 70;
      const typeJitter = isFast ? 6 : 14;
      const afterType = isFast ? 120 : 160;

      s.busy = true;
      if (target) {
        s.curG = 1;
        s.last = performance.now();
        s.wake?.();
        for (let n = s.n - 1; n >= 0; n--) {
          await sleep(eraseStep);
          if (!ok()) return;
          setStep(n);
        }
        await sleep(afterErase);
        if (!ok()) return;
        s.curG = 0;
      } else {
        s.curG = 1;
        s.last = performance.now();
        s.wake?.();
        await sleep(beforeType);
        for (let n = s.n + 1; n <= WORD.length; n++) {
          if (!ok()) return;
          setStep(n);
          await sleep(typeBase + Math.random() * typeJitter);
        }
        await sleep(afterType);
        if (!ok()) return;
        s.curG = 0;
      }
      s.busy = false;
      s.shownCollapsed = target;
      s.wake?.();
    };

    s.sync = sync;

    (async () => {
      try {
        await document.fonts?.load(`600 ${FONT_SIZE}px 'Space Grotesk'`);
      } catch {
        /* sin la fuente web se usan los anchos aproximados */
      }
      if (!alive) return;
      try {
        const m = measRef.current;
        if (m) {
          const widths = [0];
          for (let i = 1; i <= WORD.length; i++) {
            m.textContent = WORD.slice(0, i);
            widths.push(m.getComputedTextLength());
          }
          if (widths[WORD.length] > 0) {
            s.widths = widths;
          }
        }
      } catch {
        /* conservar FALLBACK_WIDTHS */
      }
      s.ready = true;
      if (s.wantCollapsed !== s.shownCollapsed) {
        sync();
      } else {
        s.wake?.();
      }
    })();

    return () => {
      alive = false;
      if (s.raf) {
        cancelAnimationFrame(s.raf);
        s.raf = 0;
      }
    };
  }, [animated, height, speed]);

  useEffect(() => {
    if (!animated) return;
    const s = animRef.current;
    if (!s) return;
    s.wantCollapsed = collapsed;
    if (s.ready && (s.busy || s.shownCollapsed !== collapsed)) {
      s.sync?.();
    }
  }, [animated, collapsed]);

  useEffect(() => {
    if (!animated) return;
    animRef.current?.wake?.();
  }, [animated, height]);

  if (animated) {
    const startCollapsed = animRef.current?.shownCollapsed ?? collapsed;
    const initialVbW = startCollapsed ? COMPACT_VB_W : FULL_VB_W;
    return (
      <svg
        ref={svgRef}
        role="img"
        aria-label="CoPlanner"
        height={height}
        width={(initialVbW * height) / VB_H}
        viewBox={`0 0 ${initialVbW} ${VB_H}`}
        className={`block shrink-0 overflow-visible ${className}`}
      >
        <g>
          {/* Trazo 1: "C" arquitectónica */}
          <path
            d="M1 5H17V9.2H5.4V22.8H17V27H1Z"
            className="fill-[#0F5C4D] dark:fill-[#34D399]"
            style={{
              opacity: entered ? 1 : 0,
              transform: entered ? "translateX(0px)" : "translateX(-6px)",
              transition:
                "opacity 380ms cubic-bezier(.22,1,.36,1), transform 380ms cubic-bezier(.22,1,.36,1)",
            }}
          />
          {/* Trazo 2: módulo "o" geométrico que encaja en la C */}
          <path
            d="M14.5 11.5H29.5V27H14.5ZM18.7 15.7V22.8H25.3V15.7Z"
            fillRule="evenodd"
            className="fill-[#10B981] dark:fill-[#A7F3D0]"
            style={{
              opacity: entered ? 1 : 0,
              transform: entered ? "translateX(0px)" : "translateX(6px)",
              transition:
                "opacity 420ms cubic-bezier(.22,1,.36,1) 140ms, transform 420ms cubic-bezier(.22,1,.36,1) 140ms",
            }}
          />
        </g>
        <text
          ref={measRef}
          x="0"
          y="-200"
          visibility="hidden"
          fontFamily="'Space Grotesk', sans-serif"
          fontWeight="600"
          fontSize={FONT_SIZE}
          letterSpacing="-0.6"
        />
        <text
          ref={textRef}
          x={WORD_X}
          y={WORD_Y}
          fontFamily="'Space Grotesk', sans-serif"
          fontWeight="600"
          fontSize={FONT_SIZE}
          letterSpacing="-0.6"
          className="fill-neutral-950 dark:fill-white"
        >
          {startCollapsed ? "" : WORD}
        </text>
        <rect
          ref={curRef}
          y="7.5"
          width="2.2"
          height="19.5"
          opacity="0"
          className="fill-[#10B981] dark:fill-[#34D399]"
        />
      </svg>
    );
  }

  const monogram = (
    <g>
      {/* Trazo 1: "C" arquitectónica */}
      <path
        d="M1 5H17V9.2H5.4V22.8H17V27H1Z"
        className="fill-[#0F5C4D] dark:fill-[#34D399]"
      />
      {/* Trazo 2: módulo "o" geométrico que encaja en la C */}
      <path
        d="M14.5 11.5H29.5V27H14.5ZM18.7 15.7V22.8H25.3V15.7Z"
        fillRule="evenodd"
        className="fill-[#10B981] dark:fill-[#A7F3D0]"
      />
    </g>
  );

  if (collapsed) {
    return (
      <svg
        role="img"
        aria-label="CoPlanner"
        width={height}
        height={height}
        viewBox="0 0 32 32"
        className={`block shrink-0 ${className}`}
      >
        {monogram}
      </svg>
    );
  }

  return (
    <svg
      role="img"
      aria-label="CoPlanner"
      height={height}
      viewBox={`0 0 ${FULL_VB_W} ${VB_H}`}
      className={`block shrink-0 overflow-visible ${className}`}
    >
      {monogram}
      <text
        x="33.5"
        y="27"
        fontFamily="'Space Grotesk', sans-serif"
        fontWeight="600"
        fontSize="24"
        letterSpacing="-0.6"
        className="fill-neutral-950 dark:fill-white"
      >
        Planner
      </text>
    </svg>
  );
}
