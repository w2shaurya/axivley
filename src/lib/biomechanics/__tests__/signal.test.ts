// @vitest-environment node
import { expect, test } from "vitest";
import { interpolateGaps, quantile, smoothSignal, windowLength } from "../signal";

const indices = Array.from({ length: 61 }, (_, i) => i);
const times = indices.map(i => Math.round(i * 1000 / 30));

test("chooses odd centered windows from sampling Hz", () => {
  expect([5, 15, 24, 30, 60].map(f => windowLength(f))).toEqual([5, 5, 9, 11, 23]);
});

test("matches all eleven quadratic Savitzky–Golay impulse coefficients at 30 Hz", () => {
  const filtered = smoothSignal(indices.map(i => Number(i === 30)), times, 30);
  [-36, 9, 44, 69, 84, 89, 84, 69, 44, 9, -36].forEach((n, i) => {
    expect(filtered[i + 25]).toBeCloseTo(n / 429, 12);
  });
});

test.each([0, 1, 2])("preserves order %i polynomials including boundaries", order => {
  const values = indices.map(i => 3 * i ** order - 8);
  const filtered = smoothSignal(values, times, 30);
  values.forEach((n, i) => expect(filtered[i]).toBeCloseTo(n, 9));
});

test("attenuates deterministic noise and leaves raw values intact", () => {
  const raw = indices.map(i => 20 + 5 * (-1) ** i);
  const filtered = smoothSignal(raw, times, 30);
  const mse = filtered.reduce<number>((sum, x) => sum + (x! - 20) ** 2, 0) / raw.length;
  expect(mse).toBeLessThan(25 / 4);
  expect(raw).toEqual(indices.map(i => 20 + 5 * (-1) ** i));
});

test("interpolates by elapsed time through 150 ms, preserving 151 ms and edge gaps", () => {
  const raw = [null, 0, null, null, 15, null, 20, null];
  const t = [0, 30, 60, 130, 180, 240, 331, 360];
  const expected = [null, 0, 3, 10, 15, null, 20, null];
  expect(interpolateGaps(raw, t)).toEqual(expected);
  expect(smoothSignal(raw, t, 30)).toEqual(expected);
  expect(raw[2]).toBeNull();
});

test("never smooths across a long gap or overwrites short segments", () => {
  const raw = indices.map(i => i < 20 ? 10 : i <= 30 ? null : 200);
  const smooth = smoothSignal(raw, times, 30);
  raw.forEach((v, i) => v === null ? expect(smooth[i]).toBeNull() : expect(smooth[i]).toBeCloseTo(v, 10));
  expect(smoothSignal([1, 4, 1], [0, 33, 67], 30)).toEqual([1, 4, 1]);
});

test("computes median and interpolated low percentile ignoring missing samples", () => {
  expect(quantile([null, 12, -5, 10, 4])).toBe(7);
  expect(quantile([10, 0, 50], 0.1)).toBe(2);
  expect(quantile([null])).toBeNull();
});
