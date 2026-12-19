// @vitest-environment node
import { expect, test } from "vitest";
import { defaultConfig } from "../config";
import { detectCycles, neutralIndices } from "../cycles";
import type { Sample } from "../types";

function cycles(trace: Sample[]) {
  return detectCycles(trace, trace.map((_, i) => i * 100), 0, defaultConfig.squatPct, defaultConfig);
}

test("low-percentile neutral samples replace an unstable opening", () => {
  const raw = [110, 120, 150, 125, 110, 100, 100, 100, 100];
  expect(neutralIndices(raw, raw.map((_, i) => 100 * i), 5, defaultConfig)).toEqual([5, 6, 7, 8]);
});

test("hysteresis, pauses, plateau midpoint and inclusive 500 ms minimum", () => {
  expect(cycles([0, 5, 6, 12, 30, 30, 30, 9, 11, 12, 5, 0])).toEqual([
    { repIndex: 1, startMs: 200, peakOrBottomMs: 500, endMs: 1000, durationMs: 800, peakValue: 30, status: "complete" },
  ]);
  expect(cycles([0, 6, 12, 16, 16, 9, 5])).toHaveLength(1);
  expect(cycles([0, 6, 12, 16, 9, 5])).toEqual([]);
});

test("ignores jitter and excursions beginning within debounce interval", () => {
  expect(cycles([0, 4, 6, 8, 11, 7, 0])).toEqual([]);
  const wave = [6, 14, 18, 13, 7, 0];
  expect(cycles([0, ...wave, ...wave, 0, 0, ...wave]).map(r => r.startMs)).toEqual([100, 1500]);
});

test("partial across a gap cannot resume until neutral is observed again", () => {
  expect(cycles([0, 7, 12, 15, 21, 19, 16, null, 18, 18, 21, 19, 18, 14, 5])).toEqual([
    { repIndex: 1, startMs: 100, peakOrBottomMs: 400, endMs: 600, durationMs: 500, peakValue: 21, status: "partial" },
  ]);
});

test("uses the supplied irregular timestamps and subtracts an arm baseline only for thresholds", () => {
  const times = [0, 80, 150, 205, 330, 464, 601];
  const reps = detectCycles([20, 36, 56, 70, 65, 40, 35], times, 20, defaultConfig.armDeg, defaultConfig);
  expect(reps[0]).toMatchObject({ startMs: 80, peakOrBottomMs: 205, endMs: 601, durationMs: 521, peakValue: 70 });
});
