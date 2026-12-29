/** Checks Axivley's side selection when visibility ties or alternates between legs. */

// @vitest-environment node
import { expect, test } from "vitest";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { selectSide } from "../viewCheck";
import { fixture, obscure, run, setVisibility } from "./fixtures";

const left = [11, 13, 15, 23, 25, 27], right = [12, 14, 16, 24, 26, 28];

test.each([[15], [25], [15, 25], [13, 15, 25, 27]].map(indices => ({ indices })))(
  "far-side loss $indices preserves the entire movement review", ({ indices }) => {
    const input = fixture("squat", "side");
    const control = reviewExtraction(input);
    obscure(input, indices);
    const { quality, analysis, assessment } = reviewExtraction(input);
    expect(quality.reasons).toContain("low_visibility");
    expect(analysis).toEqual(control.analysis);
    expect(assessment).toEqual(control.assessment);
    expect(assessment).toMatchObject({ status: "assessed", captureGuidance: [] });
  });

test.each(["left", "right"] as const)("near %s wrist or elbow alone cannot flip a squat", near => {
  const input = fixture("squat", "side", { near, facing: near });
  const [a, b] = near === "left" ? [left, right] : [right, left];
  setVisibility(input, a, 0.96);
  setVisibility(input, b, 0.90);
  const control = reviewExtraction(input);
  expect(control.analysis).toMatchObject({ measuredSide: near, facingDirection: near, completeRepCount: 3 });
  for (const indices of [[a[2]], [a[1]], [a[1], a[2]]]) {
    setVisibility(input, a, 0.96);
    setVisibility(input, indices, 0.25);
    const { analysis, assessment } = reviewExtraction(input);
    expect(analysis).toEqual(control.analysis);
    expect(assessment).toEqual(control.assessment);
    expect(selectSide(input.frames, 0.5, "arm-raise-side")).toBe(near === "left" ? "right" : "left");
  }
});

test("a well-tracked tie blocks measurement independently of tracking quality", () => {
  const input = fixture("squat", "side");
  setVisibility(input, left.concat(right), 0.9);
  obscure(input, [15]);
  expect(run(input)).toMatchObject({ measuredSide: "none", countEligible: false, reasons: ["no_measured_side"],
    movementQuality: { reliabilityStatus: "unusable", trackingQualityClass: "usable" } });
});

test("side scores use inclusive visibility and the existing epsilon tolerance", () => {
  const input = fixture("squat", "side", { count: 1 });
  const side = () => selectSide(input.frames, 0.5, "squat-side");
  setVisibility(input, left, 0.4);
  setVisibility(input, right, 0.49);
  expect(side()).toBe("none");
  setVisibility(input, right, 0.5);
  expect(side()).toBe("right");
  setVisibility(input, left, 0.5 + Number.EPSILON / 2);
  expect(side()).toBe("none");
  setVisibility(input, left, 0.5 + Number.EPSILON);
  expect(side()).toBe("left");
});

test("alternating leg support cannot create one continuous knee or hip trace", () => {
  const input = fixture("squat", "side", { count: 300 });
  setVisibility(input, left.concat(right), 1);
  for (const frame of input.frames) frame.landmarks[frame.frameIndex % 2 ? 25 : 26].visibility = 0;
  expect(run(input)).toMatchObject({ measuredSide: "none", countEligible: false });
  input.frames[0].landmarks[26].visibility = 1;
  const analysis = run(input);
  expect(analysis).toMatchObject({ measuredSide: "right", trackingSource: "right", assessmentStatus: "partial" });
  expect(analysis.series[1].raw.filter(x => x === null)).toHaveLength(149);
  for (const frame of input.frames) frame.landmarks[frame.frameIndex % 2 ? 23 : 24].visibility = 0;
  expect(run(input)).toMatchObject({ countEligible: false, completeRepCount: null });
});
