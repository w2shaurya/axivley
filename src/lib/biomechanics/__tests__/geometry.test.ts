/** Checks Axivley's pixel conversion, image borders, angle signs and handling of degenerate vectors. */

// @vitest-environment node
import { describe, expect, test } from "vitest";
import { angleABC, toPixelPoint, verticalAngle } from "../geometry";

const origin = { x: 0, y: 0 };
const point = { x: 0.5, y: 0.25, z: 0, visibility: 0.5, presence: null };

describe("projected image geometry", () => {
  test.each([[1080, 1920], [1920, 1080]])("recovers 90° and 45° in %i × %i pixels", (width, height) => {
    const px = (x: number, y: number) => toPixelPoint({ ...point, x: x / width, y: y / height }, width, height)!;
    const a = px(100, 100), b = px(200, 200), c = px(300, 100);
    expect(angleABC(a, b, c)).toBeCloseTo(90, 10);
    expect(angleABC(a, b, px(200, 100))).toBeCloseTo(45, 10);
    expect(verticalAngle(b, c, "up")).toBeCloseTo(45, 10);
    expect(verticalAngle(b, c, "down")).toBeCloseTo(135, 10);
  });

  test("rejects low visibility, invalid dimensions and non-finite coordinates at the pixel boundary", () => {
    expect(toPixelPoint(point, 1080, 1920)).toEqual({ x: 540, y: 480 });
    for (const change of [{ x: NaN }, { y: Infinity }, { visibility: 0.49 }, { visibility: NaN }]) {
      expect(toPixelPoint({ ...point, ...change }, 1080, 1920)).toBeNull();
    }
    expect(toPixelPoint(point, 0, 1080)).toBeNull();
    expect(toPixelPoint(undefined, 1080, 1920)).toBeNull();
  });

  test("accepts the exact image borders and rejects any point beyond either axis", () => {
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      expect(toPixelPoint({ ...point, x, y }, 1080, 1920)).toEqual({ x: x * 1080, y: y * 1920 });
    }
    for (const [x, y] of [[-0.01, 0.5], [1.01, 0.5], [0.5, -0.01], [0.5, 1.01]]) {
      expect(toPixelPoint({ ...point, x, y, visibility: 1 }, 1080, 1920)).toBeNull();
    }
  });

  test("guards lengths below 1e−6 px and accepts the exact boundary", () => {
    expect(angleABC(origin, origin, point)).toBeNull();
    expect(angleABC(point, origin, { x: 0, y: 0.9e-6 })).toBeNull();
    expect(angleABC({ x: 1e-6, y: 0 }, origin, { x: 0, y: 1 })).toBe(90);
    expect(verticalAngle(point, point, "up")).toBeNull();
    expect(angleABC({ x: NaN, y: 2 }, origin, point)).toBeNull();
  });

  test("clamps rounding beyond the cosine domain at 0° and 180°", () => {
    const a = { x: 1, y: 6 };
    expect(37 / Math.hypot(1, 6) ** 2).toBeGreaterThan(1);
    expect(angleABC(a, origin, a)).toBe(0);
    expect(angleABC(a, origin, { x: -1, y: -6 })).toBe(180);
    expect(verticalAngle(origin, { x: 0, y: 1 }, "down")).toBe(0);
    expect(verticalAngle(origin, { x: 0, y: -1 }, "down")).toBe(180);
  });
});
