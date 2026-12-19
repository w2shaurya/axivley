// @vitest-environment node
import { expect, test } from "vitest";
import { centers, fixture, motion, obscure, run } from "./fixtures";

test.each([false, true])("bilateral peaks 162° and 150° recover +12° and +200 ms, landscape=%s", landscape => {
  const result = run(fixture("arm-raise", "front", { landscape }));
  expect(result).toMatchObject({ completeRepCount: 3, assessmentStatus: "assessed", trackingSource: "bilateral" });
  const [left, right, delta, offset] = result.summaryMetrics;
  expect(result.series.map(s => s.id)).toEqual(["leftArmElevation", "rightArmElevation", "meanElevation"]);
  expect(delta.id).toBe("peakDifference");
  expect(offset).toMatchObject({ id: "peakTimingOffset", units: "ms", value: 200 });
  expect(delta.value).toBeCloseTo(12, 9);
  centers.forEach((c, i) => {
    const t = Math.round(c * 1000 / 30);
    expect(left.repValues[i].value).toBeCloseTo(162, 9);
    expect(right.repValues[i].value).toBeCloseTo(150, 9);
    expect(left.repValues[i].timestampMs).toBe(t + 200);
    expect(right.repValues[i].timestampMs).toBe(t);
    expect(delta.repValues[i].value).toBeCloseTo(12, 9);
    expect(offset.repValues[i].value).toBe(200);
  });
});

test("swapping anatomical arm traces reverses both deltas", () => {
  const clip = fixture("arm-raise", "front");
  for (const f of clip.frames) {
    if (!f.detected) continue;
    const p = f.landmarks;
    for (const j of [11, 13, 15]) [p[j], p[j + 1]] = [p[j + 1], p[j]];
  }
  const result = run(clip);
  expect(result.summaryMetrics[2].value).toBeCloseTo(-12, 9);
  expect(result.summaryMetrics[3].value).toBe(-200);
});

test.each(["left", "right"] as const)("selects visible %s arm, +20° and −15° changes relative to +5°", near => {
  const clip = fixture("arm-raise", "side", { near, facing: near, lean: i => 5 + (i < 105 ? 20 : -15) * motion(i) });
  obscure(clip, near === "left" ? [14, 16] : [13, 15]);
  const result = run(clip);
  expect(result).toMatchObject({ measuredSide: near, facingDirection: near, completeRepCount: 3 });
  expect(result.series.map(s => s.id)).toEqual([near + "ArmElevation", "trunkChange"]);
  expect(result.summaryMetrics.map(m => m.id)).toEqual([near + "ArmElevation", "trunkChange"]);
  const [arm, trunk] = result.summaryMetrics;
  expect(arm.value).toBeCloseTo(near === "left" ? 162 : 150, 9);
  expect(trunk.repValues[0].value).toBeCloseTo(20, 9);
  expect(trunk.repValues[1].value).toBeCloseTo(-15, 9);
  expect(trunk.value).toBeCloseTo(-15, 9);
  expect(result.series[1].raw[0]).toBeCloseTo(0, 10);
});

test("flags precisely the samples missing wrist confidence without removing elbow-based angles", () => {
  const clip = fixture("arm-raise", "front");
  obscure(clip, [15], 65, 68);
  const result = run(clip);
  expect(result.assessmentStatus).toBe("partial");
  expect(result.reasons).toContain("low_wrist_visibility");
  expect(result.series[0].reducedConfidenceMs).toEqual([2167, 2200, 2233]);
  expect(result.series[0].raw[66]).toBeCloseTo(162, 9);
  expect(result.completeRepCount).toBe(3);
});

test("unknown facing suppresses signed change while retaining elevation", () => {
  const clip = fixture("arm-raise", "side");
  obscure(clip, [0, 31, 32]);
  const result = run(clip);
  expect(result).toMatchObject({ facingDirection: "unknown", assessmentStatus: "partial", completeRepCount: 3 });
  expect(result.reasons).toContain("unknown_facing");
  expect(result.series[1].raw.every(v => v === null)).toBe(true);
  expect(result.summaryMetrics[1]).toMatchObject({ status: "unavailable", value: null });
});
