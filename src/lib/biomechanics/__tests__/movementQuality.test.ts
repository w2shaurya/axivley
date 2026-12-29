/** Checks Axivley's joint-specific support, coverage thresholds and missing standing references. */

// @vitest-environment node
import { expect, test } from "vitest";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { evaluateChainSupport } from "../movementQuality";
import { fixture, obscure, run, setVisibility } from "./fixtures";

test.each([12, 24, 26, 28])("sustained loss of required joint %i despite high mean visibility", index => {
  const input = fixture("squat", "side");
  obscure(input, [index], 55, 65);
  const { analysis, assessment, quality } = reviewExtraction(input);
  expect(quality.qualityStatus).toBe("usable");
  expect(analysis).toMatchObject({ measuredSide: "right", assessmentStatus: "partial",
    movementQuality: { trackingQualityClass: "caution", reasons: ["required_chain_gap"],
      scope: { kind: "squat-side", chain: { supportedFrameCount: 291, maxUnsupportedGapMs: 334 } } } });
  expect(assessment.status).toBe("limited");
  if (index !== 24) {
    expect(analysis.completeRepCount).toBe(3);
    expect(analysis.summaryMetrics[index === 12 ? 1 : 0].repValues[0].value).toBeNull();
    expect(analysis.summaryMetrics[2].status).toBe("available");
  }
});

test.each([[5, "usable"], [6, "caution"]] as const)("intermittent loss in %i of 100 frames", (count, status) => {
  const input = fixture("squat", "front", { count: 100 });
  for (let i = 1; i <= count; i++) obscure(input, [i % 2 ? 25 : 26], i * 10, i * 10 + 1);
  const { movementQuality } = run(input);
  expect(movementQuality).toMatchObject({ trackingQualityClass: status,
    scope: { kind: "squat-front", chain: { requiredLandmarkIndices: [11, 12, 23, 24, 25, 26, 27, 28],
      supportRatio: (100 - count) / 100 } } });
});

test.each([299, 300])("trailing unsupported run uses clip duration at %i ms", gap => {
  const input = fixture("squat", "side");
  obscure(input, [26], 295);
  input.clip.durationS = (input.frames[295].timestampMs + gap) / 1000;
  expect(run(input).movementQuality).toMatchObject({ trackingQualityClass: gap === 300 ? "caution" : "usable",
    scope: { chain: { maxUnsupportedGapMs: gap } } });
});

test("a missing knee limits knee evidence while retaining depth and trunk", () => {
  const input = fixture("squat", "side");
  obscure(input, [26]);
  const { analysis, assessment } = reviewExtraction(input);
  expect(analysis).toMatchObject({ measuredSide: "right", completeRepCount: 3, assessmentStatus: "partial" });
  expect(analysis.movementQuality.reasons).toEqual(["required_joint_low_visibility", "required_chain_low_coverage", "required_chain_gap"]);
  expect(analysis.summaryMetrics.map(m => m.status)).toEqual(["unavailable", "available", "available", "available", "available"]);
  expect(assessment.observations.map(o => o.id)).toEqual(["side_squat_forward_trunk_inclination", "side_squat_depth_consistency"]);
});

test("selected hip trace needs at least 80 percent raw coverage", () => {
  const input = fixture("squat", "side", { count: 100 });
  obscure(input, [24], 30, 50);
  expect(run(input).countEligible).toBe(true);
  obscure(input, [24], 50, 51);
  expect(run(input)).toMatchObject({ countEligible: false, movementQuality: { trackingQualityClass: "unusable",
    reasons: expect.arrayContaining(["insufficient_trace"]) } });
});

test("ankle out of frame blocks an unsupported standing reference", () => {
  const input = fixture("squat", "side");
  for (const frame of input.frames) frame.landmarks[28].x = -0.01;
  const { analysis, assessment } = reviewExtraction(input);
  expect(analysis).toMatchObject({ measuredSide: "right", countEligible: false, summaryMetrics: [],
    movementQuality: { reliabilityStatus: "unusable", reasons: expect.arrayContaining(["frame_edge", "invalid_baseline"]) } });
  expect(assessment.status).toBe("capture_guidance_only");
});

test("missing facing cues leave the selected chain and unsigned measurements intact", () => {
  const input = fixture("squat", "side");
  obscure(input, [0, 31, 32]);
  const { analysis, assessment } = reviewExtraction(input);
  expect(analysis).toMatchObject({ facingDirection: "unknown", reasons: ["unknown_facing"],
    movementQuality: { reliabilityStatus: "usable", trackingQualityClass: "usable" } });
  expect(analysis.summaryMetrics.map(m => m.status)).toEqual(["available", "unavailable", "available", "available", "available"]);
  expect(assessment.suppressedCategories).toContainEqual(expect.objectContaining({ reason: "unknown_facing" }));
  expect(assessment.status).toBe("limited");
});

test("both low-scoring sides with a visible torso withhold side measurement", () => {
  const input = fixture("squat", "side");
  setVisibility(input, [11, 12, 23, 24], 0.6);
  setVisibility(input, [25, 26, 27, 28], 0.1);
  expect(run(input)).toMatchObject({ measuredSide: "none", movementQuality: { trackingQualityClass: "unusable" } });
});

test("raw support counts misses and excludes cropped samples from the detected-frame mean", () => {
  const input = fixture("squat", "side", { count: 5 });
  const values = [0.4999, 0.5, 0.5001, 1, 1];
  for (const frame of input.frames) frame.landmarks[26].visibility = values[frame.frameIndex];
  input.frames[3].landmarks[26].x = 1.01;
  input.frames[4] = { frameIndex: 4, timestampMs: 133, detected: false, landmarks: [] };
  const support = evaluateChainSupport(input, [26], 0.5);
  expect(support.landmarkSupport[0]).toEqual({ landmarkIndex: 26, meanVisibility: 1.5 / 4,
    supportedFrameCount: 2, supportRatio: 0.4, maxUnsupportedGapMs: 67 });
  expect(evaluateChainSupport(input, [26], 0.5001).supportedFrameCount).toBe(1);
});

test.each([999, 1000])("global detection gap at %i ms controls counting independently of visibility", gap => {
  const input = fixture("squat", "front");
  for (let i = 271; i < input.frames.length; i++) {
    input.frames[i] = { frameIndex: i, timestampMs: input.frames[i].timestampMs, detected: false, landmarks: [] };
  }
  input.clip.durationS = (input.frames[271].timestampMs + gap) / 1000;
  const { quality, analysis } = reviewExtraction(input);
  expect(quality.maxGapMs).toBe(gap);
  expect(analysis.countEligible).toBe(gap < 1000);
  expect(analysis.movementQuality.trackingQualityClass).toBe(gap < 1000 ? "caution" : "unusable");
  expect(analysis.movementQuality.reasons).toEqual(expect.arrayContaining(["detection_gap", "low_coverage"]));
});

test("count-only tracking uses one fixed supported pair without granting view-specific eligibility", () => {
  const input = fixture("squat", "side");
  obscure(input, [23, 25, 27]);
  const { analysis, assessment } = reviewExtraction(input);
  expect(analysis).toMatchObject({ countEligible: true, completeRepCount: 3, measuredSide: "none", summaryMetrics: [],
    movementQuality: { trackingQualityClass: "usable", reliabilityStatus: "unusable", reasons: ["uncertain_view"],
      scope: { kind: "squat-count-only", source: "right", chain: { requiredLandmarkIndices: [24, 28] } } } });
  expect(assessment.status).toBe("capture_guidance_only");
});
