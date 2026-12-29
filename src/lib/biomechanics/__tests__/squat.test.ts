/**
 * Checks Axivley's squat depth, standing references, offset signs and eligibility at missing
 * samples.
 */

// @vitest-environment node
import { expect, test, vi } from "vitest";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { wideStanceSquat } from "@/lib/benchmark/synthetic";
import { buildPoseExport } from "@/lib/benchmark/exportPose";
import { parsePoseExport } from "@/lib/benchmark/readPose";
import { motionRadiusFrames } from "@/lib/benchmark/synthetic-pose";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import { defaultConfig } from "../config";
import * as cycles from "../cycles";
import { squat } from "../squat";
import type { Context, PixelFrame } from "../types";
import { centers, fixture, frontSquatOffsets, motion, obscure, run } from "./fixtures";

test.each(["front", "side"] as const)("preserves %s squat measurements, highlights and assessments after refinement", view => {
  const clip = view === "front"
    ? frontSquatOffsets({ hip: i => i >= 24 && i <= 31 ? 35 : 12 * motion(i), knee: i => 15 * motion(i) })
    : fixture("squat", "side");
  const refined = reviewExtraction(clip);
  const original = vi.spyOn(cycles, "refineSquatBoundaries").mockImplementation(reps => [...reps]);
  try {
    const confirmed = reviewExtraction(clip);
    const { analysis, assessment } = refined;
    expect(analysis.completeRepCount).toBe(3);
    expect(analysis.reps[0].startMs).toBeLessThan(confirmed.analysis.reps[0].startMs);
    expect(analysis.reps[0].endMs).toBeGreaterThan(confirmed.analysis.reps[0].endMs);
    expect(analysis.reps.map(rep => rep.peakOrBottomMs)).toEqual(confirmed.analysis.reps.map(rep => rep.peakOrBottomMs));
    expect(analysis.summaryMetrics).toEqual(confirmed.analysis.summaryMetrics);
    expect(analysis.highlights).toEqual(confirmed.analysis.highlights);
    expect(assessment.observations.length).toBeGreaterThan(0);
    expect(assessment).toEqual(confirmed.assessment);
    if (view === "front") {
      expect(analysis.highlights.length).toBeGreaterThan(0);
      expect(analysis.summaryMetrics.find(metric => metric.id === "hipDisplacement")?.repValues[0].value).toBeCloseTo(12);
    }
  } finally {
    original.mockRestore();
  }
});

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
    expect(rep.startMs).toBe(ms(c - motionRadiusFrames));
    expect(rep.endMs).toBe(ms(c + motionRadiusFrames));
    expect(rep.durationMs).toBe(rep.endMs - rep.startMs);
    expect(rep.peakValue).toBeCloseTo(30, 9);
  });
  expect(result.series.map(s => s.id)).toEqual(["hipDrop", "leftKneeOffset", "rightKneeOffset", "hipDisplacement",
    "leftKneeInwardChange", "rightKneeInwardChange", "hipLateralExcursion"]);
  expect(result.summaryMetrics.map(m => m.id)).toEqual(["leftKneeOffset", "rightKneeOffset", "hipDisplacement",
    "leftKneeInwardChange", "rightKneeInwardChange", "hipNeutralAlignment", "hipLateralExcursion", "leftKneeNeutralAlignment", "rightKneeNeutralAlignment", "hipChangeAtOffsetPeak"]);
  result.summaryMetrics.slice(0, 3).forEach((metric, i) => {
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
  expect(result.configVersion).toBe("8.6");
  expect(result.series).toEqual(comparison.series);
  expect(result.reps).toEqual(comparison.reps);
  const [hipDrop, ...knees] = result.series.slice(0, 3);
  for (const knee of knees) {
    expect(knee.raw[0]).toBeCloseTo(27.5);
    expect(knee.smoothed[60]).toBeCloseTo(depthOffset);
    expect(result.summaryMetrics.find(metric => metric.id === knee.id)?.value).toBeCloseTo(depthOffset);
  }
  expect(result.highlights.length > 0).toBe(depthOffset > 0);
  expect(result.highlights.every(h => hipDrop.smoothed[h.frameIndex]! >= 15)).toBe(true);
});

test("an unresolved knee gap withholds both affected peaks only within the eligible squat phase", () => {
  const clip = wideStanceSquat(15);
  obscure(clip, [25], 56, 65);
  obscure(clip, [26], 81, 90);
  const result = run(clip);
  const [left, right, , leftChange, rightChange] = result.summaryMetrics;
  expect(left.repValues[0].value).toBeNull();
  expect(right.repValues[0].value).toBeCloseTo(15);
  expect(leftChange.repValues[0]).toMatchObject({ value: null, timestampMs: null });
  expect(leftChange.status).toBe("partial");
  expect(rightChange.repValues[0].value).toBeCloseTo(-12.5);
  const firstRep = result.reps[0];
  expect(result.highlights.some(h => h.seriesId === left.id && h.timestampMs <= firstRep.endMs)).toBe(false);
  expect(result.highlights.some(h => h.seriesId === right.id && h.timestampMs <= firstRep.endMs)).toBe(true);
});

test.each([false, true])("constant knee and hip positions have zero excursion with mirrored image %s", mirror => {
  const result = run(frontSquatOffsets({ mirror, knee: () => 15, hip: () => 12 }));
  const { series, summaryMetrics } = result;
  for (const id of ["leftKneeOffset", "rightKneeOffset"]) {
    expect(summaryMetrics.find(metric => metric.id === id)?.value).toBeCloseTo(15, 9);
  }
  for (const id of ["leftKneeInwardChange", "rightKneeInwardChange", "hipLateralExcursion"]) {
    const trace = series.find(trace => trace.id === id)!;
    expect(trace.units).toBe("pp");
    expect(trace.raw.every(value => value === 0)).toBe(true);
    expect(trace.smoothed.every(value => value === 0)).toBe(true);
    expect(summaryMetrics.find(metric => metric.id === id)?.value).toBe(0);
  }
  expect(summaryMetrics.find(metric => metric.id === "hipDisplacement")?.value).toBeCloseTo(12, 9);
  const alignment = summaryMetrics.find(metric => metric.id === "hipNeutralAlignment")!;
  expect(alignment).toMatchObject({ status: "available", units: "%" });
  expect(alignment.value).toBeCloseTo(12, 9);
  expect(alignment.repValues.every(({ value, timestampMs }) => value === alignment.value && timestampMs === null)).toBe(true);
});

test.each([10, 10.01])("applies the strict positional highlight threshold to %s%% knee offset", position => {
  const { summaryMetrics, highlights } = run(frontSquatOffsets({ knee: () => position }));
  expect(summaryMetrics.find(metric => metric.id === "leftKneeOffset")?.value).toBeCloseTo(position, 9);
  expect(highlights.length > 0).toBe(position > 10);
});

test.each([false, true])("knee change keeps both signs after the hip midpoint crosses an ankle, mirrored=%s", mirror => {
  const result = run(frontSquatOffsets({ mirror, hip: i => 80 * motion(i), knee: (i, side) => {
    const change = 13 * Math.min(1, 20 * motion(i));
    return side === "left" ? -5 + change : 5 - change;
  } }));
  for (const [side, sign] of [["left", 1], ["right", -1]] as const) {
    const offset = result.series.find(trace => trace.id === `${side}KneeOffset`)!;
    const change = result.series.find(trace => trace.id === `${side}KneeInwardChange`)!;
    const summary = result.summaryMetrics.find(metric => metric.id === change.id)!;
    expect(offset.raw[0]).toBeCloseTo(-5 * sign, 9);
    expect(offset.raw[60]).toBeCloseTo(8 * sign, 9);
    expect(change.raw[0]).toBe(0);
    expect(change.raw[60]).toBeCloseTo(13 * sign, 9);
    expect(change.smoothed[60]).toBeCloseTo(13 * sign, 9);
    expect(summary.value).toBeCloseTo(13 * sign, 9);
    for (const peak of summary.repValues) expect(peak.value).toBeCloseTo(13 * sign, 9);
  }
  expect(result.highlights).toEqual([]);
});

test("the knee change uses the observed neutral median and aggregates only available complete rep peaks", () => {
  const clip = frontSquatOffsets({ knee: i => {
    if (i < 15) return i - 12; // Median neutral offset is -5%.
    const amplitude = i < 105 ? 6 : i < 195 ? 10 : 25;
    return -5 + amplitude * motion(i);
  } });
  clip.frames.splice(241);
  clip.clip.sampledFrameCount = clip.frames.length;
  const result = run(clip);
  const change = result.series.find(trace => trace.id === "leftKneeInwardChange")!;
  const metric = result.summaryMetrics.find(metric => metric.id === change.id)!;
  expect(change.raw[0]).toBeCloseTo(-7, 9);
  expect(change.raw[14]).toBeCloseTo(7, 9);
  expect(change.smoothed[7]).toBeCloseTo(0, 9);
  expect(result.reps.map(rep => rep.status)).toEqual(["complete", "complete", "partial"]);
  expect(metric.value).toBeCloseTo(8, 9);
  metric.repValues.forEach(({ value }, i) => expect(value).toBeCloseTo([6, 10, 25][i], 9));
});

test.each([0, 1])("a knee with %i reliable neutral samples retains absolute offset only", count => {
  const clip = frontSquatOffsets({ knee: () => 15 });
  obscure(clip, [25], count, 15);
  const result = run(clip);
  expect(result.summaryMetrics.find(metric => metric.id === "leftKneeOffset")?.value).toBeCloseTo(15, 9);
  const change = result.series.find(trace => trace.id === "leftKneeInwardChange")!;
  expect(change.raw.every(value => value === null) && change.smoothed.every(value => value === null)).toBe(true);
  expect(result.summaryMetrics.find(metric => metric.id === change.id)).toMatchObject({ status: "unavailable", value: null });
  expect(result.summaryMetrics.find(metric => metric.id === "rightKneeInwardChange")?.value).toBe(0);
});

test.each([0, 1e-7, Infinity])("an invalid neutral pelvic width (%s px) withholds front measures", width => {
  const frame = Array.from({ length: 33 }, (_, i) =>
    i === 23 ? { x: width, y: 50 } : { x: 0, y: i === 24 ? 50 : 100 }) satisfies PixelFrame;
  const ctx: Context = { frames: [frame, frame], timestampsMs: [0, 33], frameIndices: [0, 1], fps: 30,
    config: defaultConfig, facing: "unknown" };
  expect(squat(ctx, "bilateral", "measure")).toEqual({ error: "invalid_baseline" });
});

test.each([false, true])("hip excursion keeps anatomical sign and uses the moving ankle midpoint, mirrored=%s", mirror => {
  const alignment = 12;
  const clip = frontSquatOffsets({ mirror, hip: i => alignment + (i < 105 ? 8 : i < 195 ? -14 : 0) * motion(i),
    ankle: i => i >= 195 ? 5 * motion(i) : 0 });
  const result = run(clip);
  const change = result.series.find(trace => trace.id === "hipLateralExcursion")!;
  const offset = result.series.find(trace => trace.id === "hipDisplacement")!;
  const metric = result.summaryMetrics.find(metric => metric.id === change.id)!;
  expect(metric.value).toBeCloseTo(-5, 9);
  expect(result.summaryMetrics.find(metric => metric.id === offset.id)?.repValues[0].value).toBeCloseTo(20, 9);
  centers.forEach((frame, i) => {
    expect(offset.raw[frame]).toBeCloseTo([20, -2, 7][i], 9);
    expect(change.raw[frame]).toBeCloseTo([8, -14, -5][i], 9);
    expect(change.smoothed[frame]).toBeCloseTo([8, -14, -5][i], 9);
    expect(metric.repValues[i].value).toBeCloseTo([8, -14, -5][i], 9);
    expect(metric.repValues[i].timestampMs).toBe(frame * 1000 / 30);
  });
});

test("withholds hip alignment and excursion when only one neutral ankle midpoint is observed", () => {
  const clip = frontSquatOffsets({ hip: () => 12 });
  obscure(clip, [27], 1, 15);
  const { summaryMetrics } = run(clip);
  expect(summaryMetrics.find(metric => metric.id === "hipDisplacement")?.value).toBeCloseTo(12, 9);
  for (const id of ["hipNeutralAlignment", "hipLateralExcursion"]) {
    const metric = summaryMetrics.find(metric => metric.id === id)!;
    expect(metric).toMatchObject({ status: "unavailable", value: null });
    expect(metric.repValues.every(({ value, timestampMs }) => value === null && timestampMs === null)).toBe(true);
  }
});

test("an unresolved ankle gap within a rep withholds hip offset and excursion peaks", () => {
  const clip = frontSquatOffsets({ hip: i => 12 + 8 * motion(i) });
  obscure(clip, [27], 56, 65);
  const { summaryMetrics } = run(clip);
  for (const [id, value] of [["hipDisplacement", 20], ["hipLateralExcursion", 8]] as const) {
    const metric = summaryMetrics.find(metric => metric.id === id)!;
    expect(metric.status).toBe("partial");
    expect(metric.repValues[0]).toMatchObject({ value: null, timestampMs: null });
    expect(metric.value).toBeCloseTo(value, 9);
  }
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
  expect(evaluatePoseQuality(clip).reasons).toContain("low_visibility");
  expect(after.reasons).toEqual([]);
  expect(after.assessmentStatus).toBe("assessed");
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
test("counts from the supported leg when a high-confidence ankle is out of frame", () => {
  const input = fixture("squat", "front");
  for (const { landmarks } of input.frames) {
    landmarks[28].x = -0.01;
    landmarks[28].visibility = 1;
  }
  const result = run(input);
  expect(result.completeRepCount).toBe(3);
  expect(result.summaryMetrics.find(metric => metric.id === "leftKneeOffset")?.status).toBe("available");
  for (const id of ["rightKneeOffset", "hipDisplacement"]) {
    expect(result.summaryMetrics.find(metric => metric.id === id)?.value).toBeNull();
  }
  expect(result.highlights.some(point => point.seriesId === "rightKneeOffset")).toBe(false);
  expect(parsePoseExport(buildPoseExport(input, evaluatePoseQuality(input))).frames[0].landmarks[28].x).toBe(-0.01);
});

test("withholds a standing reference when both ankles are out of frame", () => {
  const input = fixture("squat", "front");
  for (const { landmarks } of input.frames) {
    landmarks[27].y = 1.01;
    landmarks[28].y = 1.01;
  }
  expect(run(input)).toMatchObject({ countEligible: false, summaryMetrics: [], reasons: expect.arrayContaining(["invalid_baseline"]) });
});

test("keeps profile counts when the near knee leaves the image", () => {
  const input = fixture("squat", "side");
  // Keep the near ankle and hip supported so the counting reference is intact.
  for (const frame of input.frames.slice(55, 65)) frame.landmarks[26].y = -0.01;
  const result = run(input);
  expect(result).toMatchObject({ measuredSide: "right", completeRepCount: 3 });
  expect(result.summaryMetrics.find(metric => metric.id === "kneeFlexion")?.repValues[0].value).toBeNull();
});

test("includes the exact filtered 15% hip drop boundary", () => {
  const clip = fixture("squat", "front", { depth: () => 60 });
  const result = run(clip);
  const drop = result.series.find(trace => trace.id === "hipDrop")!;
  const peak = Math.max(...drop.smoothed.filter((value): value is number => value !== null));
  expect(peak).toBeCloseTo(15, 10);
  const at = run(clip, { ...defaultConfig, kneeOffsetMinHipDropPct: peak });
  const above = run(clip, { ...defaultConfig, kneeOffsetMinHipDropPct: peak + 0.00001 });
  expect(at.summaryMetrics.find(m => m.id === "rightKneeOffset")?.value).not.toBeNull();
  expect(above.summaryMetrics.find(m => m.id === "rightKneeOffset")?.value).toBeNull();
});
