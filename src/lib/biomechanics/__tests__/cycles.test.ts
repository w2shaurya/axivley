// @vitest-environment node
import { expect, test } from "vitest";
import { defaultConfig } from "../config";
import { detectCycles, neutralIndices, refineSquatBoundaries } from "../cycles";
import type { Sample, Series } from "../types";

function cycles(trace: Sample[]) {
  return detectCycles(trace, trace.map((_, i) => i * 100), 0, defaultConfig.squatPct, defaultConfig);
}

const wave = [0, 0, 0, 1, 2, 3, 4, 6, 12, 25, 18, 8, 4, 3, 2, 1, 0, 0, 0];

function refine(smoothed: Sample[], raw = smoothed, timestampsMs = smoothed.map((_, i) => i * 100)) {
  const drop: Series = { id: "hipDrop", label: "Hip drop", units: "%", raw, smoothed, timestampsMs, reducedConfidenceMs: [] };
  const confirmed = detectCycles(smoothed, timestampsMs, 0, defaultConfig.squatPct, defaultConfig, raw);
  const refined = refineSquatBoundaries(confirmed, drop, defaultConfig);
  return { confirmed, refined };
}

test("refines only the boundaries of a confirmed squat at the nearest settled samples", () => {
  const { confirmed, refined } = refine(wave);
  expect(confirmed[0]).toMatchObject({ startMs: 700, endMs: 1200, durationMs: 500 });
  expect(refined).toEqual([{ ...confirmed[0], startMs: 100, endMs: 1700, durationMs: 1600 }]);
  expect(confirmed[0].startMs).toBe(700);
});

test("standing jitter and preparation outside the nearest neutral window stay outside the rep", () => {
  const values = [3, 2, 0.1, -0.1, 0.1, ...wave.slice(3, -3), 0.2, 0, 0.1, 1, 3];
  expect(refine(values).refined[0]).toMatchObject({ startMs: 300, endMs: 1900 });
});

test("falls back independently at a missing raw sample and at a discontinuous timestamp", () => {
  const raw: Sample[] = [...wave];
  raw[4] = null;
  const times = wave.map((_, i) => i * 100 + (i >= 15 ? 200 : 0));
  expect(refine(wave, raw).refined[0]).toMatchObject({ startMs: 700, endMs: 1700 });
  expect(refine(wave, wave, times).refined[0]).toMatchObject({ startMs: 100, endMs: 1200 });
});

test("keeps confirmed times when neutral is absent or the movement is partial", () => {
  for (const trace of [wave.slice(3, -3), [...wave.slice(0, 12), 7], [3, 3, 3, ...wave.slice(3, -3), 3, 3, 3]]) {
    const { confirmed, refined } = refine(trace);
    expect(confirmed).toHaveLength(1);
    expect(refined).toEqual(confirmed);
  }
});

test("adjacent reps cannot claim the same neutral sample", () => {
  const { confirmed, refined } = refine([...wave, ...wave.slice(3)]);
  expect(refined).toHaveLength(2);
  expect(refined[0].endMs).toBe(confirmed[0].endMs);
  expect(refined[1].startMs).toBe(confirmed[1].startMs);
  expect(refined[0].endMs).toBeLessThan(refined[1].startMs);
});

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
