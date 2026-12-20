// @vitest-environment node
import { expect, test } from "vitest";
import { wideStanceSquat } from "@/lib/benchmark/synthetic";
import { defaultConfig } from "../config";
import { centers, fixture, obscure, run } from "./fixtures";

test.each([false, true])("3 front squats, +15% right medial, +10% anatomical-left, mirrored=%s", mirror => {
  const result = run(fixture("squat", "front", { mirror, shift: 12 }));
  expect(result).toMatchObject({ assessmentStatus: "assessed", completeRepCount: 3, measuredSide: "none",
    trackingSource: "bilateral", facingDirection: "unknown", viewCheck: { status: "matched", effectiveView: "front" } });
  expect(result.viewCheck.shoulderRatio).toBeCloseTo(160 / 240, 10);
  expect(result.viewCheck.hipRatio).toBeCloseTo(0.5, 10);
  expect(result.reps).toHaveLength(3);
  result.reps.forEach((rep, i) => {
    const c = centers[i], ms = (frame: number) => Math.round(frame * 1000 / 30);
    expect(rep).toMatchObject({ status: "complete", repIndex: i + 1, peakOrBottomMs: ms(c) });
    expect(Math.abs(rep.startMs - ms(c - 25))).toBeLessThanOrEqual(34);
    expect(Math.abs(rep.endMs - ms(c + 26))).toBeLessThanOrEqual(34);
    expect(rep.durationMs).toBe(rep.endMs - rep.startMs);
    expect(rep.peakValue).toBeCloseTo(30, 9);
  });
  expect(result.series.map(s => s.id)).toEqual(["hipDrop", "leftKneeOffset", "rightKneeOffset", "hipDisplacement"]);
  expect(result.summaryMetrics.map(m => m.id)).toEqual(["leftKneeOffset", "rightKneeOffset", "hipDisplacement"]);
  result.summaryMetrics.forEach((metric, i) => {
    expect(metric.value).toBeCloseTo([0, 15, 10][i], 9);
    metric.repValues.forEach(v => expect(v.value).toBeCloseTo([0, 15, 10][i], 9));
  });
  expect(result.highlights.some(h => h.frameIndex === 60 && h.timestampMs === 2000)).toBe(true);
  expect(result.highlights.every(h => h.seriesId === "rightKneeOffset" && h.value > 10)).toBe(true);
});

test.each([-15, 15] as const)("wide stance keeps full traces and gates peaks and highlights at depth offset %d", depthOffset => {
  const clip = wideStanceSquat(depthOffset);
  const result = run(clip);
  const comparison = run(clip, { ...defaultConfig, kneeOffsetMinHipDropPct: 0 });
  expect(result.configVersion).toBe("8.1");
  expect(result.series).toEqual(comparison.series);
  expect(result.reps).toEqual(comparison.reps);
  const [hipDrop, ...knees] = result.series.slice(0, 3);
  for (const knee of knees) {
    expect(knee.raw[0]).toBeCloseTo(27.5);
    expect(knee.smoothed[60]).toBeCloseTo(depthOffset);
    expect(result.summaryMetrics.find(metric => metric.id === knee.id)?.value).toBeCloseTo(depthOffset);
  }
  expect(result.highlights.length > 0).toBe(depthOffset > 0);
  expect(result.highlights.every(h => hipDrop.smoothed[h.frameIndex]! >= 12)).toBe(true);
});

test("an unresolved knee gap withholds only the affected loaded peak", () => {
  const clip = wideStanceSquat(15);
  obscure(clip, [25], 56, 65);
  obscure(clip, [26], 81, 90);
  const result = run(clip);
  const [left, right] = result.summaryMetrics;
  expect(left.repValues[0].value).toBeNull();
  expect(right.repValues[0].value).toBeCloseTo(15);
  const firstRep = result.reps[0];
  expect(result.highlights.some(h => h.seriesId === left.id && h.timestampMs <= firstRep.endMs)).toBe(false);
  expect(result.highlights.some(h => h.seriesId === right.id && h.timestampMs <= firstRep.endMs)).toBe(true);
});

test("lateral knee and anatomical-right displacement stay negative with configurable highlights", () => {
  const clip = fixture("squat", "front", { shift: -12 });
  const frame = clip.frames[60];
  if (frame.detected) frame.landmarks[25].x += 12 / clip.clip.widthPx;
  const result = run(clip, { ...defaultConfig, medialHighlightPct: 16, configVersion: "custom" });
  expect(result.configVersion).toBe("custom");
  expect(result.series[1].raw[60]).toBeCloseTo(-10, 9);
  expect(result.summaryMetrics[2].value).toBeCloseTo(-10, 9);
  expect(result.highlights).toEqual([]);
});

test.each(["right", "left"] as const)("3 side squats facing %s recover 95° knee and +30° lean", facing => {
  const result = run(fixture("squat", "side", { facing, near: facing, landscape: facing === "left" }));
  expect(result).toMatchObject({ assessmentStatus: "assessed", completeRepCount: 3, measuredSide: facing,
    facingDirection: facing, trackingSource: facing });
  expect(result.series.map(s => s.id)).toEqual(["hipDrop", "kneeFlexion", "trunkInclination"]);
  result.series.forEach((s, i) => {
    expect(s.raw[0]).toBeCloseTo(0, 5);
    for (const frame of centers) {
      expect(s.raw[frame]).toBeCloseTo([30, 95, 30][i], 5);
      expect(s.smoothed[frame]).toBeCloseTo([30, 95, 30][i], 5);
    }
  });
  expect(result.summaryMetrics.map(m => m.id)).toEqual(["kneeFlexion", "trunkInclination", "hipDrop", "depthRange", "depthSD"]);
  result.summaryMetrics.forEach((m, i) => expect(m.value).toBeCloseTo([95, 30, 30, 0, 0][i], 5));
});

test("near side alone controls drop and timing despite far leg occlusion and displaced far hip", () => {
  const clip = fixture("squat", "side");
  const before = run(clip);
  obscure(clip, [25, 27]);
  obscure(clip, [23], 42, 74);
  for (const f of clip.frames) if (f.detected) f.landmarks[23].y += 15 / 1920;
  const after = run(clip);
  expect(after.completeRepCount).toBe(3);
  expect(after.reps).toEqual(before.reps);
  expect(after.series[0]).toEqual(before.series[0]);
  expect(after.reasons).toContain("low_visibility");
});

test("summaries use complete-rep median, range and population SD in percentage points", () => {
  const clip = fixture("squat", "side", { depth: i => i < 105 ? 80 : i < 195 ? 120 : 200 });
  const metrics = run(clip).summaryMetrics;
  expect(metrics[2].value).toBeCloseTo(30, 9);
  expect(metrics[3].value).toBeCloseTo(30, 9);
  expect(metrics[4].value).toBeCloseTo(Math.sqrt(1400 / 9), 9);
  expect(metrics[4].units).toBe("pp");
});

test("the last partial stays navigable but cannot change medians or depth consistency", () => {
  const result = run(fixture("squat", "side", { count: 241, depth: i => i < 105 ? 80 : i < 195 ? 120 : 200 }));
  expect(result.completeRepCount).toBe(2);
  expect(result.reps[2]).toMatchObject({ status: "partial", endMs: 8000 });
  expect(result.summaryMetrics[2].value).toBeCloseTo(25);
  expect(result.summaryMetrics[3].value).toBeCloseTo(10);
  expect(result.summaryMetrics[4].value).toBeCloseTo(5);
  expect(result.reasons).toContain("partial_rep");
});

test("one complete rep has no depth spread and a backward trunk lean stays negative", () => {
  const clip = fixture("squat", "side", { count: 110, facing: "left", lean: () => -25 });
  const result = run(clip);
  expect(result.completeRepCount).toBe(1);
  expect(result.summaryMetrics[1].value).toBeCloseTo(-25, 9);
  expect(result.summaryMetrics.slice(3).every(m => m.status === "unavailable" && m.value === null)).toBe(true);
});
