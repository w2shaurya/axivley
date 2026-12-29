/** Checks Axivley's arm angles, signed comparisons and single-side tracking across missing landmarks. */

// @vitest-environment node
import { expect, test } from "vitest";
import { defaultConfig } from "../config";
import { detectCycles } from "../cycles";
import { centers, fixture, motion, obscure, run, setVisibility } from "./fixtures";

test.each(["front", "side"] as const)("keeps confirmed %s arm intervals without squat refinement", view => {
  const result = run(fixture("arm-raise", view));
  const trace = result.series.find(series => series.id === (view === "front" ? "meanElevation" : "rightArmElevation"))!;
  const confirmed = detectCycles(trace.smoothed, trace.timestampsMs, 0, defaultConfig.armDeg, defaultConfig, trace.raw);
  expect(confirmed).toHaveLength(3);
  expect(result.reps).toEqual(confirmed);
});

test("single-arm fallback does not stitch a left-only cycle to a right-only cycle", () => {
  const input = fixture("arm-raise", "front", { count: 210 });
  for (const { frameIndex, landmarks } of input.frames) {
    const still = frameIndex < 105 ? 1 : 0;
    const shoulder = landmarks[11 + still];
    landmarks[13 + still].x = shoulder.x;
    landmarks[13 + still].y = shoulder.y + 100 / input.clip.heightPx;
    if (frameIndex >= 48 && frameIndex <= 71) landmarks[14].x = -0.01;
  }
  obscure(input, [13], 138, 162);
  const result = run(input);
  expect(result).toMatchObject({ trackingSource: "left", countEligible: true, completeRepCount: 1 });
  expect(result.reps).toMatchObject([{ status: "complete", peakOrBottomMs: 2200 }]);
});

test.each([false, true])("bilateral peaks 162° and 150° recover +12° and +200 ms, landscape=%s", landscape => {
  const result = run(fixture("arm-raise", "front", { landscape }));
  expect(result).toMatchObject({ completeRepCount: 3, assessmentStatus: "assessed", trackingSource: "bilateral" });
  const [left, right, delta, offset] = result.summaryMetrics;
  expect(result.series.map(s => s.id)).toEqual(["leftArmElevation", "rightArmElevation", "meanElevation",
    "leftArmTorsoRelativeAngle", "rightArmTorsoRelativeAngle"]);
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
    for (const j of [13, 15]) {
      const horizontal = p[11].x - p[12].x, vertical = p[11].y - p[12].y;
      const [left, right] = [p[j], p[j + 1]];
      p[j] = { ...right, x: right.x + horizontal, y: right.y + vertical };
      p[j + 1] = { ...left, x: left.x - horizontal, y: left.y - vertical };
    }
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
  expect(result.series.map(s => s.id)).toEqual([near + "ArmElevation", "trunkChange", near + "ArmTorsoRelativeAngle"]);
  expect(result.summaryMetrics.map(m => m.id)).toEqual([near + "ArmElevation", "trunkChange", near + "ArmTorsoRelativeAngle"]);
  const [arm, trunk] = result.summaryMetrics;
  expect(arm.value).toBeCloseTo(near === "left" ? 162 : 150, 9);
  expect(trunk.repValues[0].value).toBeCloseTo(20, 9);
  expect(trunk.repValues[1].value).toBeCloseTo(-15, 9);
  expect(trunk.value).toBeCloseTo(-15, 9);
  expect(result.series[1].raw[0]).toBeCloseTo(0, 10);
});

test("rigid image-plane rotation changes elevation from vertical and preserves the torso angle", () => {
  const clip = fixture("arm-raise", "side", { lean: () => 0 });
  const before = run(clip);
  const { widthPx, heightPx } = clip.clip;
  const radians = Math.PI / 9;
  for (const { landmarks } of clip.frames) for (const point of landmarks) {
    const x = (point.x - 0.5) * widthPx, y = (point.y - 0.3) * heightPx;
    point.x = 0.5 + (x * Math.cos(radians) - y * Math.sin(radians)) / widthPx;
    point.y = 0.3 + (x * Math.sin(radians) + y * Math.cos(radians)) / heightPx;
  }
  const after = run(clip);
  expect(after.series[0].raw[60]).toBeCloseTo(before.series[0].raw[60]! + 20, 8);
  const torso = after.series.find(({ id }) => id === "rightArmTorsoRelativeAngle")!;
  const original = before.series.find(({ id }) => id === torso.id)!;
  torso.raw.forEach((value, index) => expect(value).toBeCloseTo(original.raw[index]!, 5));
});

test("short hip gaps interpolate and longer gaps withhold only the affected torso-relative peaks", () => {
  const clip = fixture("arm-raise", "front");
  obscure(clip, [23], 60, 62);
  obscure(clip, [23], 145, 155);
  const result = run(clip);
  const torso = result.series.find(({ id }) => id === "leftArmTorsoRelativeAngle")!;
  expect(torso.raw[60]).toBeNull();
  expect(torso.smoothed[60]).not.toBeNull();
  expect(torso.smoothed[150]).toBeNull();
  expect(result.summaryMetrics.find(({ id }) => id === torso.id)?.repValues.map(({ value }) => value === null))
    .toEqual([false, true, false]);
  expect(result.summaryMetrics[0].status).toBe("available");
  expect(result.completeRepCount).toBe(3);
});

test("guards zero and near-zero arm and torso vectors independently", () => {
  const clip = fixture("arm-raise", "side");
  const hip = clip.frames[60].landmarks, arm = clip.frames[61].landmarks;
  hip[24] = { ...hip[12], x: hip[12].x + 1e-10 };
  arm[14] = { ...arm[12] };
  const result = run(clip);
  expect(result.series[0].raw[60]).not.toBeNull();
  expect(result.series[0].raw[61]).toBeNull();
  expect(result.series.find(({ id }) => id === "rightArmTorsoRelativeAngle")?.raw.slice(60, 62)).toEqual([null, null]);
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
test("bounds smoothed elevation before selecting the peak of an overhead plateau", () => {
  const input = fixture("arm-raise", "front", { count: 100 });
  for (const { frameIndex, landmarks } of input.frames) {
    const degrees = Math.max(0, 180 - 6 * Math.max(0, 40 - frameIndex, frameIndex - 50));
    for (const side of [0, 1]) {
      const shoulder = landmarks[11 + side];
      landmarks[13 + side].x = shoulder.x + 100 * Math.sin(degrees * Math.PI / 180) / input.clip.widthPx;
      landmarks[13 + side].y = shoulder.y + 100 * Math.cos(degrees * Math.PI / 180) / input.clip.heightPx;
    }
  }
  const result = run(input);
  expect(result.completeRepCount).toBe(1);
  expect(result.summaryMetrics.find(metric => metric.id === "leftArmElevation")?.value).toBe(180);
  expect(result.reps[0].peakOrBottomMs).toBe(1500);
});

test("clamps only bounded traces and selects an observed peak near a missing overhead frame", () => {
  const input = fixture("arm-raise", "side");
  for (const { frameIndex, landmarks } of input.frames) {
    if (frameIndex === 60) landmarks[14].visibility = 0.1;
    if (frameIndex === 290) {
      const shoulder = landmarks[12];
      landmarks[14].x = shoulder.x - 0.001;
    }
  }
  const result = run(input);
  const arm = result.series.find(trace => trace.id === "rightArmElevation")!;
  expect(arm.raw[60]).toBeNull();
  expect(arm.smoothed[60]).not.toBeNull();
  expect(arm.smoothed.filter(value => value !== null).every(value => value >= 0 && value <= 180)).toBe(true);
  expect(arm.raw[290]).toBeGreaterThan(0);
  expect(result.summaryMetrics[0].repValues[0].timestampMs).not.toBe(2000);
});

test("side arm raises still use elbow and wrist visibility to choose the arm", () => {
  const input = fixture("arm-raise", "side");
  setVisibility(input, [11, 13, 15, 23, 25, 27], 0.90);
  setVisibility(input, [12, 14, 16, 24, 26, 28], 0.96);
  expect(run(input).measuredSide).toBe("right");
  for (const index of [14, 16]) {
    setVisibility(input, [14, 16], 0.96);
    setVisibility(input, [index], 0.25);
    expect(run(input)).toMatchObject({ measuredSide: "left", movementQuality: { scope: { kind: "arm-raise" },
      trackingQualityClass: index === 14 ? "usable" : "caution" } });
  }
});
