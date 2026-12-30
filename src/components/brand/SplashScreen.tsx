"use client";

import React, { useEffect, useRef, useState } from "react";
import CoPlannerLogo from "./CoPlannerLogo";

/**
 * Animación de entrada al abrir CoPlanner (una vez por sesión del navegador):
 *   1. Aparecen y encajan las piezas geométricas del monograma "Co".
 *   2. El logotipo se expande y se escribe "Planner" como en un teclado.
 *   3. Sale la línea divisoria y se escribe "PROYECTOS · BITÁCORA".
 *   4. Se ocultan el lema y "Planner" igual que al quitar el cursor del logo.
 *   5. El monograma "Co" se encoge y vuela hacia su posición en el Sidebar (o se desvanece en login/móvil).
 *
 * Un clic o una tecla la adelantan en cualquier momento.
 */
const SPLASH_KEY = "coplanner.splash";
const TAGLINE = "Proyectos · Bitácora";
const BASE_HEIGHT = 26;
const SCALE = 2.2;
const FLIGHT_MS = 750;

let initialSplashDecision: boolean | null = null;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function getShouldRunSplash(): boolean {
  if (typeof window === "undefined") return false;
  if (initialSplashDecision !== null) return initialSplashDecision;
  try {
    initialSplashDecision = !reducedMotion() && !sessionStorage.getItem(SPLASH_KEY);
  } catch {
    initialSplashDecision = false;
  }
  return initialSplashDecision;
}

type FlightState =
  | {
      from: { x: number; y: number };
      to: { x: number; y: number };
      targetScale: number;
      go: boolean;
    }
  | { away: true }
  | null;

export default function SplashScreen() {
  const [visible, setVisible] = useState(false);
  const [entered, setEntered] = useState(false);
  const [collapsed, setCollapsed] = useState(true);
  const [showTagline, setShowTagline] = useState(false);
  const [typed, setTyped] = useState(0);
  const [closing, setClosing] = useState(false);
  const [flight, setFlight] = useState<FlightState>(null);
  const [fading, setFading] = useState(false);

  const lockupRef = useRef<HTMLDivElement | null>(null);
  const skipRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!getShouldRunSplash()) {
      delete document.documentElement.dataset.splash;
      return;
    }

    try {
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      /* sin almacenamiento la animación puede repetirse al recargar */
    }
    document.documentElement.dataset.splash = "1";

    setVisible(true);
    setEntered(false);
    setCollapsed(true);
    setShowTagline(false);
    setTyped(0);
    setClosing(false);
    setFlight(null);
    setFading(false);

    let alive = true;
    let finished = false;
    let skipped = false;

    const skipNow = new Promise<void>((resolve) => {
      skipRef.current = () => {
        skipped = true;
        resolve();
      };
    });

    const step = (ms: number) =>
      skipped ? Promise.resolve() : Promise.race([sleep(ms), skipNow]);

    const finish = () => {
      finished = true;
      initialSplashDecision = false;
      delete document.documentElement.dataset.splash;
      if (alive) setVisible(false);
    };

    (async () => {
      await sleep(60);
      if (!alive) return;
      // 1. Aparecen y encajan C + o
      setEntered(true);
      await step(850);
      if (!alive) return;

      // 2. Se expande y escribe "Planner"
      if (!skipped) {
        setCollapsed(false);
        await step(900);
        if (!alive) return;
      }

      // 3. Divisor vertical y lema
      if (!skipped) {
        setShowTagline(true);
        await step(220);
        for (let n = 1; n <= TAGLINE.length && alive && !skipped; n++) {
          setTyped(n);
          await sleep(36);
        }
        if (!alive) return;
        setTyped(TAGLINE.length);
        await step(650);
        if (!alive) return;
      }

      // 4. Se ocultan el lema y "Planner" igual que al quitar el cursor del logo
      setClosing(true);
      setShowTagline(false);
      setCollapsed(true);
      await step(540);
      if (!alive) return;

      // 5. Vuelo al logo del Sidebar o desvanecimiento
      const target = document.querySelector("[data-nav-logo]") as HTMLElement | null;
      const to = target?.getBoundingClientRect();
      const now = lockupRef.current?.getBoundingClientRect();

      if (target && to && now && to.width > 0 && to.height > 0) {
        const targetScale = to.height / BASE_HEIGHT;
        setFlight({
          from: { x: now.left, y: now.top },
          to: { x: to.left, y: to.top },
          targetScale,
          go: false,
        });
        await sleep(30);
        if (!alive) return;
        setFlight((f) => (f && "from" in f ? { ...f, go: true } : f));
        setFading(true);
        await sleep(FLIGHT_MS + 40);
      } else {
        setFading(true);
        setFlight({ away: true });
        await sleep(550);
      }

      finish();
    })();

    const onKey = () => skipRef.current?.();
    window.addEventListener("keydown", onKey);

    return () => {
      alive = false;
      window.removeEventListener("keydown", onKey);
      if (finished || !getShouldRunSplash()) {
        delete document.documentElement.dataset.splash;
      }
    };
  }, []);

  if (!visible) return null;

  let lockupStyle: React.CSSProperties = {
    transform: `scale(${SCALE})`,
    transformOrigin: "center",
  };

  if (flight && "from" in flight) {
    const pos = flight.go ? flight.to : flight.from;
    lockupStyle = {
      position: "fixed",
      left: pos.x,
      top: pos.y,
      transformOrigin: "top left",
      transform: `scale(${flight.go ? flight.targetScale : SCALE})`,
      transition: flight.go
        ? `left ${FLIGHT_MS}ms cubic-bezier(.65,0,.25,1), top ${FLIGHT_MS}ms cubic-bezier(.65,0,.25,1), transform ${FLIGHT_MS}ms cubic-bezier(.65,0,.25,1)`
        : "none",
    };
  } else if (flight && "away" in flight) {
    lockupStyle = {
      ...lockupStyle,
      transform: `scale(${SCALE * 0.9})`,
      opacity: 0,
      transition: "transform 500ms ease-in, opacity 500ms ease-in",
    };
  }

  const isFlyingToNav = Boolean(flight && "from" in flight && flight.go);
  const hideTagline = !showTagline || closing || isFlyingToNav;
  const fastTaglineExit = closing || isFlyingToNav;

  return (
    <div
      className="fixed inset-0 z-[100] cursor-default select-none"
      onClick={() => skipRef.current?.()}
      role="presentation"
      aria-hidden="true"
    >
      <div
        className="cp-splash-backdrop absolute inset-0 transition-opacity duration-500 ease-out"
        style={{ opacity: fading ? 0 : 1 }}
      />
      <div className="absolute inset-0 flex items-center justify-center">
        <div
          ref={lockupRef}
          className="flex items-center"
          style={lockupStyle}
        >
          <CoPlannerLogo
            animated
            entered={entered}
            collapsed={collapsed}
            height={BASE_HEIGHT}
          />
          <div
            className="flex items-center h-[14px] mt-[4px] border-l border-neutral-300/80 dark:border-[#263D37] overflow-hidden whitespace-nowrap"
            style={{
              maxWidth: !hideTagline ? 220 : 0,
              marginLeft: !hideTagline ? 10 : 0,
              paddingLeft: !hideTagline ? 12 : 0,
              opacity: !hideTagline ? 1 : 0,
              transition: fastTaglineExit
                ? "max-width 250ms ease-out, margin 250ms ease-out, padding 250ms ease-out, opacity 200ms ease-out"
                : "max-width 600ms cubic-bezier(.4,0,.2,1), margin 600ms cubic-bezier(.4,0,.2,1), padding 600ms cubic-bezier(.4,0,.2,1), opacity 300ms ease-out",
            }}
          >
            <span className="text-[9px] leading-none tracking-[0.2em] uppercase font-mono-tech text-neutral-500 dark:text-neutral-400 font-medium">
              {TAGLINE.slice(0, typed)}
              <span className="opacity-0">{TAGLINE.slice(typed)}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
