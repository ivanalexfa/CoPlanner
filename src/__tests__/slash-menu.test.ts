import { describe, expect, it } from "vitest";
import { computeSlashMenuPosition } from "@/components/editor/types";

describe("computeSlashMenuPosition", () => {
  const viewport = { width: 1280, height: 800 };

  it("opens below the anchor when there is enough space underneath", () => {
    const pos = computeSlashMenuPosition(
      { top: 300, bottom: 324, left: 240 },
      viewport
    );
    expect(pos.placement).toBe("bottom");
    expect(pos.top).toBe(330);
    expect(pos.left).toBe(240);
    expect(pos.maxHeight).toBe(320);
  });

  it("flips above the anchor when near the bottom of the viewport", () => {
    const pos = computeSlashMenuPosition(
      { top: 700, bottom: 724, left: 200 },
      viewport
    );
    expect(pos.placement).toBe("top");
    expect(pos.maxHeight).toBe(320);
    expect(pos.top).toBe(374);
    expect(pos.top + pos.maxHeight).toBeLessThanOrEqual(700);
    expect(pos.top).toBeGreaterThanOrEqual(12);
  });

  it("clamps horizontal position inside the right edge of the viewport", () => {
    const pos = computeSlashMenuPosition(
      { top: 200, bottom: 224, left: 1200 },
      viewport
    );
    expect(pos.left).toBe(1280 - 288 - 12);
  });

  it("clamps degenerate or out-of-bounds negative anchors safely into the viewport", () => {
    const pos = computeSlashMenuPosition(
      { top: -120, bottom: -100, left: -80 },
      viewport
    );
    expect(pos.placement).toBe("bottom");
    expect(pos.top).toBe(12);
    expect(pos.left).toBe(12);
  });

  it("shrinks maxHeight safely on short viewports without overflowing", () => {
    const shortViewport = { width: 1280, height: 260 };
    const pos = computeSlashMenuPosition(
      { top: 120, bottom: 140, left: 200 },
      shortViewport
    );
    expect(pos.maxHeight).toBeGreaterThan(0);
    expect(pos.maxHeight).toBeLessThanOrEqual(shortViewport.height - 24);
    expect(pos.top).toBeGreaterThanOrEqual(12);
    expect(pos.top + pos.maxHeight).toBeLessThanOrEqual(shortViewport.height - 12);

    const tinyViewport = { width: 320, height: 100 };
    const tinyPos = computeSlashMenuPosition(
      { top: 50, bottom: 60, left: 10 },
      tinyViewport
    );
    expect(tinyPos.maxHeight).toBe(76);
    expect(tinyPos.top).toBe(12);
    expect(tinyPos.left).toBe(12);
  });
});
