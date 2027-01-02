import { describe, expect, it } from "vitest";
import { clampFloatingBounds, clampSize, clampWindowBounds, type Rect } from "../../desktop/electron/bounds";

const primary = { x: 100, y: 40, width: 1600, height: 900 };
const left = { x: -1500, y: 40, width: 1600, height: 900 };
const fallback = { x: 310, y: 110, width: 1180, height: 760 };
const min = { width: 360, height: 520 };
const small = { width: 180, height: 56 };
const large = { width: 540, height: 380 };
const corner = { x: 1392, y: 824, width: 284, height: 92 };

describe("dashboard bounds", () => {
  const restore = (saved?: Partial<Rect> | null, areas = [primary]) => clampWindowBounds(saved, areas, fallback, min);
  it("keeps a reachable negative origin and recenters after unplugging", () => {
    const saved = { x: -1200, y: 120, width: 800, height: 600 };
    expect(restore(saved, [primary, left])).toEqual(saved);
    expect(restore(saved)).toEqual({ x: 500, y: 190, width: 800, height: 600 });
    const spanning = { ...saved, width: 1800 };
    expect(restore(spanning, [primary, left])).toEqual(spanning);
    expect(restore({ ...saved, x: -4000, width: 3000, height: 1500 })).toEqual(primary);
  });
  it("requires 80 by 28 pixels of title bar on one display", () => {
    const edge = { x: 1620, y: 912, width: 600, height: 650 };
    expect(restore(edge)).toEqual(edge);
    for (const position of [{ x: 1621 }, { y: 913 }, { y: -500 }])
      expect(restore({ ...edge, ...position })).toEqual({ x: 600, y: 165, width: 600, height: 650 });
  });
  it("enforces minimum size and recovers from absent, incomplete and corrupt data", () => {
    expect(restore({ ...fallback, width: 50, height: 15 })).toEqual({ ...fallback, ...min });
    for (const saved of [null, undefined, {}, { ...fallback, x: NaN }, { ...fallback, height: Infinity }])
      expect(restore(saved)).toEqual(fallback);
    expect(restore(null, [])).toEqual(fallback);
  });
});

describe("floating bounds", () => {
  const restore = (saved?: Partial<Rect> | null, areas = [primary]) =>
    clampFloatingBounds(saved, areas, small, large, corner);
  it("clamps each dimension without changing a reachable position", () => {
    const saved = { x: -900, y: 42, width: 900, height: 2 };
    expect(restore(saved, [primary, left])).toEqual({ ...saved, width: 540, height: 56 });
    expect(clampSize(12, 500, small, large)).toEqual({ width: 180, height: 380 });
    expect(clampSize(284, 92, small, large)).toEqual({ width: 284, height: 92 });
    expect(clampSize(NaN, NaN, small, large)).toEqual(small);
  });
  it("returns an unreachable timer to the primary work area", () => {
    expect(restore({ ...corner, x: -900 })).toEqual(corner);
    for (const saved of [undefined, null, { ...corner, y: NaN }, { ...corner, width: Infinity }])
      expect(restore(saved)).toEqual(corner);
    expect(restore({ ...corner, x: -900, width: 540, height: 380 }))
      .toEqual({ x: 1160, y: 560, width: 540, height: 380 });
  });
});
