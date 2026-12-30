import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { getToastDurationMs } from "@/lib/motion/transitions";
import {
  clearOrigin,
  compensateRectForScale,
  computeOriginInitialTransform,
  consumeOrigin,
} from "@/lib/motion/origin";
import { classifyPressDimensions } from "@/lib/motion/press-physics";

describe("motion/transitions — WCAG toast durations", () => {
  it("persists error toasts until manually dismissed", () => {
    expect(getToastDurationMs("error", false)).toBeNull();
    expect(getToastDurationMs("error", true)).toBeNull();
  });

  it("keeps info toasts visible for 8 seconds", () => {
    expect(getToastDurationMs("info", false)).toBe(8000);
    expect(getToastDurationMs("info", true)).toBe(8000);
  });

  it("uses 4s for short success and 6s when a description is present", () => {
    expect(getToastDurationMs("success", false)).toBe(4000);
    expect(getToastDurationMs("success", true)).toBe(6000);
  });
});

describe("motion/origin — scale compensation & transform math", () => {
  beforeEach(() => {
    clearOrigin();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearOrigin();
  });

  it("compensates a depressed rect back to its resting center and size", () => {
    const rest = compensateRectForScale(
      { left: 10, top: 20, width: 96, height: 48 },
      0.96
    );
    expect(rest.width).toBeCloseTo(100, 3);
    expect(rest.height).toBeCloseTo(50, 3);
    // Center stays invariant
    expect(rest.left + rest.width / 2).toBeCloseTo(10 + 48, 3);
    expect(rest.top + rest.height / 2).toBeCloseTo(20 + 24, 3);
  });

  it("returns original rect unchanged when scale is 1 or invalid", () => {
    const raw = { left: 12, top: 24, width: 200, height: 100 };
    expect(compensateRectForScale(raw, 1)).toEqual(raw);
    expect(compensateRectForScale(raw, 0)).toEqual(raw);
  });

  it("computes clamped Mac-style origin transform parameters", () => {
    const t = computeOriginInitialTransform(
      { left: 100, top: 100, width: 200, height: 150 },
      { left: 0, top: 0, width: 1000, height: 800 }
    );
    expect(t.scale).toBeCloseTo(0.2, 3);
    expect(t.x).toBeCloseTo(200 - 500, 3);
    expect(t.y).toBeCloseTo(175 - 400, 3);
    expect(t.originX).toBe(500);
    expect(t.originY).toBe(400);

    const tiny = computeOriginInitialTransform(
      { left: 0, top: 0, width: 10, height: 10 },
      { left: 0, top: 0, width: 2000, height: 1000 }
    );
    expect(tiny.scale).toBe(0.16);
  });

  it("returns null from consumeOrigin when empty", () => {
    expect(consumeOrigin("/proyectos/123")).toBeNull();
  });
});

describe("motion/press-physics — element level classification", () => {
  it("respects explicit data-press hints", () => {
    expect(classifyPressDimensions(0, 0, "cell")).toBe("cell");
    expect(classifyPressDimensions(0, 0, "button")).toBe("button");
    expect(classifyPressDimensions(0, 0, "row")).toBe("row");
    expect(classifyPressDimensions(0, 0, "card")).toBe("row");
  });

  it("classifies elements by size and skips zero-size or very tall containers", () => {
    expect(classifyPressDimensions(0, 40)).toBeNull();
    expect(classifyPressDimensions(300, 300)).toBeNull();
    expect(classifyPressDimensions(40, 40)).toBe("cell");
    expect(classifyPressDimensions(120, 36)).toBe("button");
    expect(classifyPressDimensions(260, 80)).toBe("row");
  });
});
