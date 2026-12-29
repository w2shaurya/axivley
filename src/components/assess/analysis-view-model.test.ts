/**
 * Checks Axivley's chart grouping, missing samples, nearest-time ties, rep boundaries and evidence
 * markers.
 */

import { describe, expect, it } from "vitest";
import { fixture, frontReviewFixture, obscure, run } from "@/lib/biomechanics/__tests__/fixtures";
import { chartEvents, activeRepIndex, buildChartGroups, clampTimestamp, formatMeasurement, groupReviewHighlights, nearestChartRow } from "./analysis-view-model";

describe("analysis view model", () => {
  it("groups degrees and percentages and preserves exact sample alignment and null gaps", () => {
    const clip = fixture("squat", "side");
    obscure(clip, [26], 59, 62);
    obscure(clip, [26], 145, 155);
    const result = run(clip);
    const [angles, percentages] = buildChartGroups(result.series);
    expect(angles.unit).toBe("°");
    expect(angles.series.map(({ id }) => id)).toEqual(["kneeFlexion", "trunkInclination"]);
    expect(percentages.unit).toBe("%");
    expect(percentages.series.map(({ id }) => id)).toEqual(["hipDrop"]);
    expect(angles.rows.map((row) => row.timestampMs)).toEqual(clip.frames.map((frame) => frame.timestampMs));
    expect(angles.rows[60]).toMatchObject({ timestampMs: 2000, "kneeFlexion-raw": null });
    expect(angles.rows[60]["kneeFlexion-smoothed"]).toBeNull();
    expect(result.series.find(trace => trace.id === "kneeFlexion")?.smoothed[60]).toBeGreaterThan(90);
    expect(angles.rows[150]).toMatchObject({ timestampMs: 5000, "kneeFlexion-raw": null, "kneeFlexion-smoothed": null });
    expect(percentages.rows[150]).toHaveProperty("hipDrop-smoothed", result.series[0].smoothed[150]);
  });

  it("keeps neutral changes and gaps in the percentage-point group", () => {
    const clip = fixture("squat", "front");
    obscure(clip, [25], 55, 65);
    const [percent, change] = buildChartGroups(run(clip).series);
    expect(percent.unit).toBe("%");
    expect(change.unit).toBe("pp");
    expect(change.series.map(({ id }) => id)).toEqual(["leftKneeInwardChange", "rightKneeInwardChange", "hipLateralExcursion"]);
    expect(change.rows[60]).toMatchObject({ timestampMs: 2000, "leftKneeInwardChange-raw": null, "leftKneeInwardChange-smoothed": null });
    expect(change.rows[60]["rightKneeInwardChange-smoothed"]).toBeCloseTo(15, 9);
    expect(change.rows[60]).not.toHaveProperty("leftKneeOffset-raw");
    expect(percent.rows[60]).not.toHaveProperty("leftKneeInwardChange-raw");
  });

  it("uses inclusive rep boundaries and leaves the spaces between reps inactive", () => {
    const { reps } = run(fixture("squat", "side"));
    const [first, second] = reps;
    expect(activeRepIndex(reps, first.startMs - 1)).toBeNull();
    expect(activeRepIndex(reps, first.startMs)).toBe(first.repIndex);
    expect(activeRepIndex(reps, first.endMs)).toBe(first.repIndex);
    expect(activeRepIndex(reps, first.endMs + 1)).toBeNull();
    expect(activeRepIndex(reps, second.peakOrBottomMs)).toBe(second.repIndex);
    expect(activeRepIndex([], 0)).toBeNull();
  });

  it("finds the closest exact sample on an uneven timeline", () => {
    const rows = [0, 33, 67, 100].map((timestampMs) => ({ timestampMs }));
    expect(nearestChartRow(rows, 50)?.timestampMs).toBe(33);
    expect(nearestChartRow(rows, 51)?.timestampMs).toBe(67);
    expect(nearestChartRow(rows, -1)?.timestampMs).toBe(0);
    expect(nearestChartRow(rows, 101)?.timestampMs).toBe(100);
    expect(nearestChartRow([], 10)).toBeUndefined();
  });

  it("clamps valid seek requests without substituting a timestamp for invalid input", () => {
    expect(clampTimestamp(-2, 1000)).toBe(0);
    expect(clampTimestamp(333, 1000)).toBe(333);
    expect(clampTimestamp(1300, 1000)).toBe(1000);
    expect(clampTimestamp(NaN, 1000)).toBeNull();
    expect(clampTimestamp(333, Infinity)).toBeNull();
    expect(clampTimestamp(333, 0)).toBeNull();
  });

  it("groups only adjacent samples from the same review highlight series", () => {
    const highlights = [
      { seriesId: "left", frameIndex: 4, timestampMs: 133, value: 12 },
      { seriesId: "left", frameIndex: 5, timestampMs: 167, value: 15 },
      { seriesId: "right", frameIndex: 5, timestampMs: 167, value: 16 },
      { seriesId: "left", frameIndex: 7, timestampMs: 233, value: 13 },
    ];
    expect(groupReviewHighlights(highlights)).toEqual([
      { seriesId: "left", frameIndex: 4, startMs: 133, endMs: 167 },
      { seriesId: "right", frameIndex: 5, startMs: 167, endMs: 167 },
      { seriesId: "left", frameIndex: 7, startMs: 233, endMs: 233 },
    ]);
    expect(formatMeasurement(0, "°")).toBe("0.0°");
    expect(formatMeasurement(14, "%")).toBe("14.0%");
    expect(formatMeasurement(4, "pp")).toBe("+4.0\u00a0pp");
    expect(formatMeasurement(150, "ms")).toBe("150\u00a0ms");
    expect(formatMeasurement(null, "%")).toBe("Unavailable");
    expect(formatMeasurement(NaN, "°")).toBe("Unavailable");
  });
});

it("marks the positional peak and maximum excursion at their actual sample times", async () => {
  const { reviewExtraction } = await import("@/lib/investigation/review-extraction");
  const { assessment, analysis } = reviewExtraction(frontReviewFixture());
  const [positions, changes] = buildChartGroups(analysis.series);
  expect(chartEvents(assessment.frontSquat!, "%").map(event => event.timestampMs)).toEqual([2000, 1800]);
  expect(chartEvents(assessment.frontSquat!, "pp").map(event => event.timestampMs)).toEqual([2000, 1800, 5400]);
  expect(positions.rows[54]["hipDisplacement-smoothed"]).toBeCloseTo(13);
  expect(changes.rows[54]["hipLateralExcursion-smoothed"]).toBeCloseTo(1);
  expect(changes.rows[162]["hipLateralExcursion-smoothed"]).toBeCloseTo(-4);
});
