import { getCurrentPressScale } from "./press-physics";

export interface OriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface StoredOrigin {
  rect: OriginRect;
  targetKey: string;
  timestamp: number;
}

let pendingOrigin: StoredOrigin | null = null;

/**
 * Normalizes a DOMRect that may currently be slightly depressed by press-physics
 * so origin expansion begins from the element's true resting bounds.
 */
export function compensateRectForScale(rect: OriginRect, scale: number): OriginRect {
  const safeScale = scale > 0.1 && Number.isFinite(scale) ? scale : 1;
  if (Math.abs(safeScale - 1) < 0.001) {
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
  }
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const width = rect.width / safeScale;
  const height = rect.height / safeScale;
  return {
    left: cx - width / 2,
    top: cy - height / 2,
    width,
    height,
  };
}

/** Captures the clicked element's resting rect for Mac-style destination expansion. */
export function recordOrigin(el: HTMLElement | null, targetKey: string): void {
  if (!el || typeof window === "undefined") return;
  const raw = el.getBoundingClientRect();
  if (raw.width <= 0 || raw.height <= 0) return;
  const rect = compensateRectForScale(
    { left: raw.left, top: raw.top, width: raw.width, height: raw.height },
    getCurrentPressScale(el)
  );
  pendingOrigin = {
    rect,
    targetKey,
    timestamp: Date.now(),
  };
}

/** Consumes a previously recorded origin exactly once if it matches and hasn't expired. */
export function consumeOrigin(targetKey: string, maxAgeMs = 1500): OriginRect | null {
  if (!pendingOrigin) return null;
  const stored = pendingOrigin;
  pendingOrigin = null;
  if (stored.targetKey !== targetKey) return null;
  if (Date.now() - stored.timestamp > maxAgeMs) return null;
  return stored.rect;
}

/** Clears any pending origin (useful in tests or aborted navigations). */
export function clearOrigin(): void {
  pendingOrigin = null;
}

export interface OriginInitialTransform {
  x: number;
  y: number;
  scale: number;
  originX: number;
  originY: number;
}

/**
 * Computes Mac-style container expansion transform parameters mapping the
 * destination container rect back onto the clicked origin card center.
 */
export function computeOriginInitialTransform(
  originRect: OriginRect,
  targetRect: OriginRect
): OriginInitialTransform {
  const safeTargetWidth = Math.max(1, targetRect.width);
  const safeTargetHeight = Math.max(1, targetRect.height);

  const originCx = originRect.left + originRect.width / 2;
  const originCy = originRect.top + originRect.height / 2;

  const targetCx = targetRect.left + safeTargetWidth / 2;
  const targetCy = targetRect.top + safeTargetHeight / 2;

  const ratioX = originRect.width / safeTargetWidth;
  const ratioY = originRect.height / safeTargetHeight;
  const rawScale = Math.max(ratioX, ratioY);
  const scale = Math.min(1, Math.max(0.16, Number.isFinite(rawScale) ? rawScale : 0.92));

  return {
    x: originCx - targetCx,
    y: originCy - targetCy,
    scale,
    originX: safeTargetWidth / 2,
    originY: safeTargetHeight / 2,
  };
}
