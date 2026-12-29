/**
 * Checks Axivley's History comparisons across protocols, versions, measurement definitions and
 * missing values.
 */

import { expect, it } from "vitest";
import { buildLongitudinalSeries, compareTwoSessions, filterSessionsByProtocol } from "./compare";
import { savedMetric, savedSession } from "./history-fixture.test-support";

it("isolates protocols and creates chronological, single-unit series with explicit null gaps", () => {
  const first = savedSession("first");
  const gap = savedSession("gap", {
    savedAtIso: "2026-12-18T12:10:00.000Z", summaryMetrics: [savedMetric(null)],
  });
  const last = savedSession("last", {
    savedAtIso: "2026-12-18T12:20:00.000Z", summaryMetrics: [savedMetric(44), savedMetric(30, "%", "depth")],
  });
  const wrongView = savedSession("wrong-view", {}, "squat-front");
  const wrongMovement = savedSession("wrong-movement", {}, "raise-side");
  const sessions = [wrongView, last, wrongMovement, gap, first];
  expect(filterSessionsByProtocol(sessions, "squat-side")).toEqual([last, gap, first]);
  const trend = buildLongitudinalSeries(sessions, "squat-side");
  expect(trend.plottableSessionCount).toBe(2);
  expect(trend.groups.map(({ unit }) => unit)).toEqual(["°", "%"]);
  expect(trend.groups[0].rows.map(({ sessionId }) => sessionId)).toEqual(["first", "gap", "last"]);
  expect(trend.groups[0].rows.map(({ values }) => values.metric0)).toEqual([40, null, 44]);
  expect(trend.groups[1].rows.map(({ values }) => values.metric0)).toEqual([25, null, 30]);
});

it("separates incompatible metric definitions and surfaces side, version and status differences", () => {
  const first = savedSession("first");
  const second = savedSession("second", {
    measuredSide: "right", configVersion: "3a.2", rulesVersion: "4.2",
    summaryMetrics: [{ ...savedMetric(20), convention: "Positive toward the camera." }],
    analysisStatus: "partial", assessmentStatus: "limited",
  });
  const trend = buildLongitudinalSeries([first, second], "squat-side");
  expect(trend.groups[0].series).toHaveLength(2);
  expect(trend.groups[0].rows.map(({ values }) => Object.values(values))).toEqual([[40, null], [null, 20]]);
  expect(trend.caveats.join(" ")).toMatch(/measured side.*configuration version.*rules version.*partial.*limited.*definitions/i);
  const compared = compareTwoSessions(first, second);
  expect(compared.status).toBe("compared");
  if (compared.status !== "compared") throw new Error("Expected comparable protocols");
  expect(compared.metrics[0]).toMatchObject({ delta: null, definitionChanged: true });
  expect(compared.caveats.join(" ")).toMatch(/measured side.*configuration version.*rules version.*partial.*limited.*definitions/i);
});

it("reports signed differences, exact units, rep counts, timings and observation label changes", () => {
  const first = savedSession("first");
  const second = savedSession("second", {
    measuredSide: "right", configVersion: "3a.2", assessmentStatus: "limited",
    summaryMetrics: [savedMetric(46.4), savedMetric(21.8, "%", "depth"), savedMetric(null, "ms", "offset")],
    completeRepCount: 2, partialRepCount: 1,
    reps: [
      { repIndex: 1, startMs: 0, peakOrBottomMs: 400, endMs: 800, durationMs: 800, status: "complete" },
      { repIndex: 2, startMs: 1000, peakOrBottomMs: 1450, endMs: 1900, durationMs: 900, status: "complete" },
      { repIndex: 3, startMs: 1900, peakOrBottomMs: 1950, endMs: 1990, durationMs: 90, status: "partial" },
    ],
    observations: [{ ...first.observations[0], severity: "review" }],
  });
  const result = compareTwoSessions(first, second);
  if (result.status !== "compared") throw new Error("Expected comparable protocols");
  expect(result.metrics[0].baseline?.units).toBe("°");
  expect(result.metrics[0].delta).toBeCloseTo(6.4, 10);
  expect(result.metrics[1].comparison?.units).toBe("%");
  expect(result.metrics[1].delta).toBeCloseTo(-3.2, 10);
  expect(result.metrics[2].delta).toBeNull();
  expect(result).toMatchObject({
    completeRepDelta: 1, partialRepDelta: 1, repTiming: { baseline: 1000, comparison: 850, delta: -150 },
    observationChanges: [{ baseline: "neutral", comparison: "review" }],
  });
  expect(result.caveats.join(" ")).toMatch(/measured side.*configuration version.*limited/i);
});

it("rejects different views, movements and repeated session IDs", () => {
  const first = savedSession("first");
  expect(compareTwoSessions(first, savedSession("second", {}, "squat-front"))).toEqual({ status: "protocol_mismatch" });
  expect(compareTwoSessions(first, savedSession("second", {}, "raise-side"))).toEqual({ status: "protocol_mismatch" });
  expect(compareTwoSessions(first, first)).toEqual({ status: "same_session" });
});

it("preserves unavailable rep counts and reports omitted observations without suggesting a score change", () => {
  const first = savedSession("first");
  const captureOnly = savedSession("second", {
    assessmentStatus: "capture_guidance_only", analysisStatus: "unable_to_assess", summaryMetrics: [], observations: [],
    completeRepCount: null, reps: [],
  });
  const result = compareTwoSessions(first, captureOnly);
  if (result.status !== "compared") throw new Error("Expected comparable protocols");
  expect(result.completeRepDelta).toBeNull();
  expect(result.repTiming.delta).toBeNull();
  expect(result.observationChanges[0]).toMatchObject({ baseline: "neutral", comparison: null });
  expect(result.caveats.join(" ")).toMatch(/capture guidance only/i);
});

it("compares compatible 8.5 and 8.6 metrics with version and side caveats despite global caution", () => {
  const first = savedSession("first", { configVersion: "8.5", rulesVersion: "8.5" });
  const second = savedSession("second", { configVersion: "8.6", rulesVersion: "8.6", qualityStatus: "caution", measuredSide: "right" });
  const comparison = compareTwoSessions(first, second);
  expect(comparison).toMatchObject({ status: "compared", metrics: expect.arrayContaining([expect.objectContaining({ delta: 0 })]),
    caveats: expect.arrayContaining([expect.stringMatching(/Measured side differs/),
      expect.stringMatching(/configuration version differs/), expect.stringMatching(/rules version differs/)]) });
});
