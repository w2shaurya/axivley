/** Checks Axivley's front squat thresholds, same-frame changes and independent hip excursion times. */

import { expect, it } from "vitest";
import { frontReviewFixture, frontSquatOffsets, motion, obscure, run } from "../../biomechanics/__tests__/fixtures";
import { evaluatePoseQuality } from "../../pose/quality";
import { assessMovementAnalysis } from "../assess";
import { positionDescription } from "../front-squat";

function review(clip = frontReviewFixture(), analysis = run(clip)) {
  return assessMovementAnalysis(analysis, evaluatePoseQuality(clip));
}

it("keeps one crossing above a 9.5% median and independent hip events", () => {
  const result = review();
  const { knees, hip } = result.frontSquat!;
  expect(knees.right).toMatchObject({ eligibleReps: 3, crossingReps: 1, thresholdPct: 10,
    medianOffsetPct: expect.closeTo(9.5), trigger: { repIndex: 1, timestampMs: 2000, offsetPct: expect.closeTo(10.8),
      change: { changePp: expect.closeTo(10.8) } } });
  expect(result.observations[0]).toMatchObject({ severity: "review", jumpTarget: { timestampMs: 2000 } });
  expect(hip.trigger).toMatchObject({ repIndex: 1, timestampMs: 1800, offsetPct: expect.closeTo(13),
    change: { changePp: expect.closeTo(1) } });
  expect(hip.maxExcursion).toMatchObject({ repIndex: 2, timestampMs: 5400, changePp: expect.closeTo(-4) });
});

it.each([[13, 1], [13, -1], [-13, 1], [-13, -1]])("uses the change sign for hip direction at %i%% and %i pp", (offsetPct, changePp) => {
  const text = positionDescription("hip", { repIndex: 1, timestampMs: 1800, offsetPct, change: { status: "available", changePp } });
  expect(text).toContain(offsetPct > 0 ? "to the left" : "to the right");
  expect(text).toContain(changePp > 0 ? "farther left" : "farther right");
});

it("describes a temporary inward interval only at the measured peak", () => {
  const clip = frontSquatOffsets({ knee: i => 25 - 13 * motion(i) + 7 * motion(i - 12) });
  const analysis = run(clip);
  const trace = analysis.series.find(item => item.id === "rightKneeOffset")!.smoothed;
  expect(trace[72]).toBeGreaterThan(trace[60]!);
  const result = review(clip, analysis);
  expect(result.frontSquat!.knees.right.trigger!.change.changePp).toBeLessThan(0);
  expect(result.observations[0].detail).toContain("inside your ankle and farther outward");
  expect(result.observations[0].detail).not.toMatch(/never|no inward|throughout/);
});

it("withholds a mismatched sample and keeps positional review when standing is missing", () => {
  const clip = frontReviewFixture();
  const analysis = run(clip);
  analysis.summaryMetrics.find(m => m.id === "hipChangeAtOffsetPeak")!.repValues[0].timestampMs = 1801;
  expect(review(clip, analysis).frontSquat!.hip.trigger!.change).toMatchObject({ reason: "timestamp_mismatch" });
  obscure(clip, [26], 0, 15);
  const result = review(clip);
  expect(result.frontSquat!.knees.right.trigger!.change).toMatchObject({ reason: "missing_reference" });
  expect(result.observations[0].detail).toContain("comparison with standing was unavailable");
});

it("keeps a small hip excursion descriptive and a supported position when standing is unavailable", () => {
  const clip = frontSquatOffsets({ hip: i => 12 + 0.5 * motion(i) });
  const hip = review(clip).frontSquat!.hip;
  expect(hip.trigger?.offsetPct).toBeCloseTo(12.5);
  expect(hip.maxExcursion?.changePp).toBeCloseTo(0.5);
  obscure(clip, [27], 1, 15);
  const missing = review(clip).frontSquat!.hip;
  expect(missing.trigger?.change).toMatchObject({ reason: "missing_reference" });
  expect(missing.maxExcursion).toBeNull();
});
