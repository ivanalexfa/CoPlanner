/**
 * Global delegated tactile press physics adapted from K-Test's `peso.ts`
 * and calibrated for CoPlanner's architectural aesthetic:
 *
 * - Responds immediately on pointerdown / Enter / Space with weighted depression.
 * - Uses individual CSS `scale`, `translate`, and `filter` properties so it never
 *   collides with Framer/Motion `transform` values or layout flow.
 * - Sub-stepped spring integration ensures stability & full interruptibility.
 * - Cancels cleanly if the pointer drifts >10px outside the target (resumes if back).
 * - Excludes rich-text editors (TipTap/ProseMirror), @dnd-kit cards, form inputs,
 *   inline links, and tall containers (>240px) so editing/dragging stay glitch-free.
 * - Respects `prefers-reduced-motion: reduce` (brightness dip only, zero scale/lift).
 */

export type PressLevel = "cell" | "button" | "row";

const SCALE: Record<PressLevel, number> = {
  cell: 0.93,
  button: 0.965,
  row: 0.988,
};

const DARKEN = 0.05;
const LIFT_PX = 2;
const HYSTERESIS_PX = 10;
const MIN_PRESS_MS = 65;

const SPRING_DOWN = { stiffness: 900, damping: 58 };
const SPRING_UP = { stiffness: 540, damping: 24 };
const SPRING_LIFT = { stiffness: 440, damping: 34 };

const TARGET_SELECTOR =
  'button, a[href], summary, [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="checkbox"], [role="menuitem"], [data-press]';

const EXCLUDED_ANCESTOR_SELECTOR =
  '[data-no-press], .ProseMirror, [contenteditable="true"], [data-dnd-sortable]';

interface Channel {
  x: number;
  v: number;
  target: number;
  stiffness: number;
  damping: number;
}

interface PressState {
  el: HTMLElement;
  press: Channel;
  lift: Channel;
  scaleTarget: number;
  baseScale: number;
  idle: boolean;
}

const states = new WeakMap<HTMLElement, PressState>();
const activeStates = new Set<PressState>();
let rafId = 0;
let lastFrameTime = 0;

interface ActivePress {
  state: PressState;
  level: PressLevel;
  startedAt: number;
  outside: boolean;
  pointerId: number | "keyboard";
  pendingTimer?: ReturnType<typeof setTimeout>;
}

let currentPress: ActivePress | null = null;

function isReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isFinePointer(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export function classifyPressDimensions(
  width: number,
  height: number,
  explicitHint?: string
): PressLevel | null {
  if (explicitHint === "cell") return "cell";
  if (explicitHint === "row" || explicitHint === "card") return "row";
  if (explicitHint === "button") return "button";
  if (width === 0 || height === 0) return null;
  if (height > 240) return null;
  if (width <= 52 && height <= 52) return "cell";
  if (width >= 220 && height >= 56) return "row";
  return "button";
}

export function classifyPressLevel(el: HTMLElement): PressLevel | null {
  const hint = el.dataset.press;
  if (hint === "cell" || hint === "row" || hint === "card" || hint === "button") {
    return classifyPressDimensions(0, 0, hint);
  }
  const rect = el.getBoundingClientRect();
  return classifyPressDimensions(rect.width, rect.height);
}

function getState(el: HTMLElement): PressState {
  let state = states.get(el);
  if (!state) {
    state = {
      el,
      press: { x: 0, v: 0, target: 0, ...SPRING_DOWN },
      lift: { x: 0, v: 0, target: 0, ...SPRING_LIFT },
      scaleTarget: SCALE.button,
      baseScale: 1,
      idle: true,
    };
    states.set(el, state);
  }
  return state;
}

/** Current live scale factor so origin-expansion captures the un-pressed rest rect. */
export function getCurrentPressScale(el: HTMLElement): number {
  const state = states.get(el);
  if (!state || state.idle) return 1;
  return 1 - (1 - state.scaleTarget) * state.press.x;
}

function render(state: PressState): void {
  const { el } = state;
  const reduced = isReducedMotion();
  const p = state.press.x;
  const s = reduced ? 1 : 1 - (1 - state.scaleTarget) * p;
  el.style.scale = Math.abs(s - 1) < 0.0004 ? "" : String(s * state.baseScale);

  const darken = Math.min(1, Math.max(0, p)) * DARKEN;
  el.style.filter = darken < 0.0015 ? "" : `brightness(${1 - darken})`;

  const l = reduced ? 0 : state.lift.x;
  el.style.translate = Math.abs(l) < 0.02 ? "" : `0 ${(-LIFT_PX * l).toFixed(2)}px`;
}

function isAtRest(c: Channel): boolean {
  return Math.abs(c.x - c.target) < 0.0008 && Math.abs(c.v) < 0.01;
}

function stepChannel(c: Channel, dt: number): void {
  const MAX_STEP = 0.004;
  let remaining = dt;
  while (remaining > 0) {
    const h = Math.min(remaining, MAX_STEP);
    const accel = c.stiffness * (c.target - c.x) - c.damping * c.v;
    c.v += accel * h;
    c.x += c.v * h;
    remaining -= h;
  }
}

function tick(now: number): void {
  const dt = Math.min(0.032, Math.max(0.001, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  for (const state of Array.from(activeStates)) {
    stepChannel(state.press, dt);
    stepChannel(state.lift, dt);

    const pressDone = isAtRest(state.press);
    const liftDone = isAtRest(state.lift);
    if (pressDone) {
      state.press.x = state.press.target;
      state.press.v = 0;
    }
    if (liftDone) {
      state.lift.x = state.lift.target;
      state.lift.v = 0;
    }

    render(state);

    if (pressDone && liftDone && state.press.target === 0 && state.lift.target === 0) {
      state.idle = true;
      state.baseScale = 1;
      state.el.style.scale = "";
      state.el.style.translate = "";
      state.el.style.filter = "";
      activeStates.delete(state);
    }
  }

  if (activeStates.size > 0) {
    rafId = requestAnimationFrame(tick);
  } else {
    rafId = 0;
  }
}

function wake(state: PressState): void {
  state.idle = false;
  activeStates.add(state);
  if (!rafId) {
    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }
}

function captureBaseScale(el: HTMLElement): number {
  const raw = getComputedStyle(el).scale;
  if (!raw || raw === "none") return 1;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function pressDown(el: HTMLElement, level: PressLevel): PressState {
  const state = getState(el);
  if (state.idle) {
    state.baseScale = captureBaseScale(el);
  }
  state.scaleTarget = SCALE[level];
  state.press.target = 1;
  state.press.stiffness = SPRING_DOWN.stiffness;
  state.press.damping = SPRING_DOWN.damping;
  wake(state);
  return state;
}

function release(state: PressState): void {
  state.press.target = 0;
  state.press.stiffness = SPRING_UP.stiffness;
  state.press.damping = SPRING_UP.damping;
  wake(state);
}

function findPressable(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const candidate = target.closest<HTMLElement>(TARGET_SELECTOR);
  if (!candidate) return null;
  if (candidate.closest(EXCLUDED_ANCESTOR_SELECTOR)) return null;
  if (
    candidate.tagName === "INPUT" ||
    candidate.tagName === "TEXTAREA" ||
    candidate.tagName === "SELECT"
  ) {
    return null;
  }
  if (
    (candidate as HTMLButtonElement).disabled ||
    candidate.getAttribute("aria-disabled") === "true"
  ) {
    return null;
  }
  const display = getComputedStyle(candidate).display;
  if (display === "inline" || display === "contents") return null;
  return candidate;
}

function finishCurrentPress(): void {
  const active = currentPress;
  if (!active) return;
  currentPress = null;
  if (active.pendingTimer) {
    clearTimeout(active.pendingTimer);
  }
  if (active.outside) return;
  const remaining = MIN_PRESS_MS - (performance.now() - active.startedAt);
  if (remaining > 0) {
    active.pendingTimer = setTimeout(() => release(active.state), remaining);
  } else {
    release(active.state);
  }
}

function isInsideWithHysteresis(el: HTMLElement, x: number, y: number): boolean {
  const rect = el.getBoundingClientRect();
  return (
    x >= rect.left - HYSTERESIS_PX &&
    x <= rect.right + HYSTERESIS_PX &&
    y >= rect.top - HYSTERESIS_PX &&
    y <= rect.bottom + HYSTERESIS_PX
  );
}

function onPointerDown(ev: PointerEvent): void {
  if (!ev.isPrimary || (ev.pointerType === "mouse" && ev.button !== 0)) return;
  const el = findPressable(ev.target);
  if (!el) return;
  const level = classifyPressLevel(el);
  if (!level) return;
  if (currentPress) finishCurrentPress();
  currentPress = {
    state: pressDown(el, level),
    level,
    startedAt: performance.now(),
    outside: false,
    pointerId: ev.pointerId,
  };
}

function onPointerMove(ev: PointerEvent): void {
  const active = currentPress;
  if (!active || active.pointerId !== ev.pointerId) return;
  const outside = !isInsideWithHysteresis(active.state.el, ev.clientX, ev.clientY);
  if (outside && !active.outside) {
    active.outside = true;
    release(active.state);
  } else if (!outside && active.outside) {
    active.outside = false;
    pressDown(active.state.el, active.level);
  }
}

function onPointerUp(ev: PointerEvent): void {
  if (currentPress && currentPress.pointerId === ev.pointerId) {
    finishCurrentPress();
  }
}

function onKeyDown(ev: KeyboardEvent): void {
  if (ev.repeat || ev.altKey || ev.ctrlKey || ev.metaKey) return;
  const isEnter = ev.key === "Enter";
  if (!isEnter && ev.key !== " ") return;
  const el = findPressable(ev.target);
  if (!el || el !== document.activeElement) return;
  const isLink = el.tagName === "A";
  if (
    isEnter &&
    !(
      isLink ||
      el.tagName === "BUTTON" ||
      el.tagName === "SUMMARY" ||
      el.getAttribute("role") === "button"
    )
  ) {
    return;
  }
  if (!isEnter && isLink) return;
  const level = classifyPressLevel(el);
  if (!level) return;
  if (currentPress) finishCurrentPress();
  currentPress = {
    state: pressDown(el, level),
    level,
    startedAt: performance.now(),
    outside: false,
    pointerId: "keyboard",
  };
}

function onKeyUp(ev: KeyboardEvent): void {
  if (
    currentPress?.pointerId === "keyboard" &&
    (ev.key === "Enter" || ev.key === " ")
  ) {
    finishCurrentPress();
  }
}

function onFocusOut(): void {
  if (currentPress?.pointerId === "keyboard") {
    finishCurrentPress();
  }
}

function onPointerOver(ev: PointerEvent): void {
  if (ev.pointerType !== "mouse" || !isFinePointer() || isReducedMotion()) return;
  if (!(ev.target instanceof Element)) return;
  const el = ev.target.closest<HTMLElement>('[data-press="card"]');
  if (!el || el.closest(EXCLUDED_ANCESTOR_SELECTOR)) return;
  const state = getState(el);
  state.lift.target = 1;
  state.lift.stiffness = SPRING_LIFT.stiffness;
  state.lift.damping = SPRING_LIFT.damping;
  wake(state);
}

function onPointerOut(ev: PointerEvent): void {
  if (ev.pointerType !== "mouse") return;
  if (!(ev.target instanceof Element)) return;
  const el = ev.target.closest<HTMLElement>('[data-press="card"]');
  if (!el) return;
  const related = ev.relatedTarget as Node | null;
  if (related && el.contains(related)) return;
  const state = states.get(el);
  if (!state) return;
  state.lift.target = 0;
  state.lift.stiffness = SPRING_LIFT.stiffness;
  state.lift.damping = SPRING_LIFT.damping;
  wake(state);
}

export function initPressPhysics(): () => void {
  if (typeof document === "undefined") return () => undefined;
  const opts = { capture: true, passive: true } as const;
  document.addEventListener("pointerdown", onPointerDown, opts);
  document.addEventListener("pointermove", onPointerMove, opts);
  document.addEventListener("pointerup", onPointerUp, opts);
  document.addEventListener("pointercancel", onPointerUp, opts);
  document.addEventListener("keydown", onKeyDown, opts);
  document.addEventListener("keyup", onKeyUp, opts);
  document.addEventListener("focusout", onFocusOut, opts);
  document.addEventListener("pointerover", onPointerOver, opts);
  document.addEventListener("pointerout", onPointerOut, opts);

  return () => {
    document.removeEventListener("pointerdown", onPointerDown, opts);
    document.removeEventListener("pointermove", onPointerMove, opts);
    document.removeEventListener("pointerup", onPointerUp, opts);
    document.removeEventListener("pointercancel", onPointerUp, opts);
    document.removeEventListener("keydown", onKeyDown, opts);
    document.removeEventListener("keyup", onKeyUp, opts);
    document.removeEventListener("focusout", onFocusOut, opts);
    document.removeEventListener("pointerover", onPointerOver, opts);
    document.removeEventListener("pointerout", onPointerOut, opts);
    if (currentPress?.pendingTimer) {
      clearTimeout(currentPress.pendingTimer);
    }
    currentPress = null;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    activeStates.clear();
  };
}
