/** Defines Axivley's generated benchmark cases and expected outcomes for regression checks. */

import { evaluatePoseQuality } from "@/lib/pose/quality";
import { buildPoseExport } from "./exportPose";
import { events, type BenchmarkCase } from "./manifest";
import { buildBenchmarkReport, runBenchmarkCase, type BenchmarkReport } from "./run";
import { centers, fixture, motion, motionRadiusFrames } from "./synthetic-pose";

/**
 * Vary the knee offset from standing to the requested depth value in percent of pelvic width.
 * Positive points inward.
 */
export function wideStanceSquat(depthOffset: -15 | 15) {
  const input = fixture("squat", "front");
  for (const frame of input.frames) {
    if (!frame.detected) continue;
    const transition = Math.max(0, Math.min(1, (motion(frame.frameIndex) - 0.19) / 0.16));
    const offset = 27.5 + (depthOffset - 27.5) * transition;
    for (const [index, direction] of [[0, 1], [1, -1]]) {
      const ankleX = 540 + 80 * direction;
      frame.landmarks[27 + index].x = ankleX / input.clip.widthPx;
      frame.landmarks[25 + index].x = (ankleX - direction * offset * 1.2) / input.clip.widthPx;
    }
  }
  return input;
}

function referenceReps(leadingFrames: number, trailingFrames: number) {
  const ms = (frame: number) => Math.round(frame * 1000 / 30);
  // Squats use the full motion envelope. Arm raises use the neutral return band.
  return centers.map(center => ({ startMs: ms(center - leadingFrames), peakOrBottomMs: ms(center), endMs: ms(center + trailingFrames) }));
}

/** Pair generated pose exports with known view, count and timing expectations. */
export function syntheticBenchmarkCases() {
  const squatReps = referenceReps(motionRadiusFrames, motionRadiusFrames);
  const wide = wideStanceSquat(-15), loaded = wideStanceSquat(15), side = fixture("squat", "side");
  const frontRaise = fixture("arm-raise", "front"), sideRaise = fixture("arm-raise", "side");
  const oblique = fixture("squat", "front");
  for (const frame of oblique.frames) {
    if (!frame.detected) continue;
    frame.landmarks[11].x = 595 / oblique.clip.widthPx;
    frame.landmarks[12].x = 485 / oblique.clip.widthPx;
  }
  const sideRefs = { expectedMeasuredSide: "right", expectedFacingDirection: "right" } as const;
  const items = [
    [wide, { clipId: "SYN_WIDE_STANCE", requestedProtocol: "squat-front", expectedEffectiveProtocol: "squat-front",
      expectedViewStatus: "matched", completeRepCount: 3, reps: squatReps, tags: ["wide_stance", "clean"] }],
    [loaded, { clipId: "SYN_LOADED_MEDIAL", requestedProtocol: "squat-front", expectedEffectiveProtocol: "squat-front",
      expectedViewStatus: "matched", completeRepCount: 3, reps: squatReps, tags: ["clean"] }],
    [side, { clipId: "SYN_SIDE_SQUAT", requestedProtocol: "squat-side", expectedEffectiveProtocol: "squat-side",
      expectedViewStatus: "matched", completeRepCount: 3, reps: squatReps, tags: ["clean"], ...sideRefs }],
    [side, { clipId: "SYN_SIDE_SQUAT", requestedProtocol: "squat-front", expectedEffectiveProtocol: "squat-side",
      expectedViewStatus: "adapted", completeRepCount: 3, reps: squatReps, tags: ["opposite_view"], ...sideRefs }],
    [wide, { clipId: "SYN_WIDE_STANCE", requestedProtocol: "squat-side", expectedEffectiveProtocol: "squat-front",
      expectedViewStatus: "adapted", completeRepCount: 3, reps: squatReps, tags: ["wide_stance", "opposite_view"] }],
    [oblique, { clipId: "SYN_OBLIQUE_SQUAT", requestedProtocol: "squat-front", expectedEffectiveProtocol: null,
      expectedViewStatus: "uncertain", completeRepCount: 3, reps: squatReps, tags: ["uncertain_view"] }],
    [fixture("squat", "front", { motion: () => 0 }), { clipId: "SYN_STATIC", requestedProtocol: "squat-front",
      expectedEffectiveProtocol: "squat-front", expectedViewStatus: "matched", completeRepCount: 0, reps: [], tags: ["static"] }],
    [frontRaise, { clipId: "SYN_FRONT_RAISE", requestedProtocol: "raise-front",
      expectedEffectiveProtocol: "raise-front", expectedViewStatus: "matched", completeRepCount: 3, tags: ["clean"] }],
    [sideRaise, { clipId: "SYN_SIDE_RAISE", requestedProtocol: "raise-side",
      expectedEffectiveProtocol: "raise-side", expectedViewStatus: "matched", completeRepCount: 3,
      reps: referenceReps(27, 28), tags: ["clean"], ...sideRefs }],
    [frontRaise, { clipId: "SYN_FRONT_RAISE", requestedProtocol: "raise-side", expectedEffectiveProtocol: null,
      expectedViewStatus: "conflict", completeRepCount: null, tags: ["opposite_view"] }],
    [sideRaise, { clipId: "SYN_SIDE_RAISE", requestedProtocol: "raise-front", expectedEffectiveProtocol: null,
      expectedViewStatus: "conflict", completeRepCount: null, tags: ["opposite_view"] }],
  ] satisfies [ReturnType<typeof fixture>, Omit<BenchmarkCase, "posePath">][];

  return items.map(([input, entry]) => ({
    entry: { ...entry, posePath: `${entry.clipId}.json` } satisfies BenchmarkCase,
    pose: buildPoseExport(input, evaluatePoseQuality(input)),
  }));
}

function fixtureFailures(clip: BenchmarkReport["clips"][number], entry: BenchmarkCase) {
  if (clip.outcome === "failed") return ["pipeline"];
  const failures = [];
  if (clip.clipId !== entry.clipId || clip.requestedProtocol !== entry.requestedProtocol) failures.push("case identity");
  if (clip.viewCheck.status !== entry.expectedViewStatus) failures.push("view status");
  if (clip.effectiveProtocol !== entry.expectedEffectiveProtocol) failures.push("effective protocol");
  if (entry.expectedMeasuredSide !== undefined && clip.measuredSide !== entry.expectedMeasuredSide) failures.push("measured side");
  if (entry.expectedFacingDirection !== undefined && clip.facingDirection !== entry.expectedFacingDirection) failures.push("facing direction");
  if (entry.completeRepCount !== undefined && clip.completeRepCount !== entry.completeRepCount) failures.push("rep count");
  if (entry.expectedViewStatus === "conflict" && (clip.assessmentStatus !== "capture_guidance_only" ||
    clip.countEligible || clip.reps.length || clip.summaryMetrics.length || clip.reviewObservations.length ||
    clip.highlightCounts.total || Object.keys(clip.highlightCounts.bySeries).length)) failures.push("arm conflict gating");
  if (entry.reps != null) {
    const timing = clip.timing;
    if (!timing || !clip.timingCovered || timing.unmatchedExpected !== 0 || timing.unmatchedPredicted !== 0 ||
      timing.pairs.length !== entry.reps.length ||
      timing.pairs.some(pair => pair.temporalIou !== 1 || events.some(event => pair.errors[event].errorMs !== 0))) {
      failures.push("exact event timing");
    }
  }
  return failures;
}

/**
 * Reject changes in fixture coverage or expected outcomes, including exact event times where
 * specified.
 */
export function verifySyntheticBenchmark(report: BenchmarkReport, expectations: readonly BenchmarkCase[]) {
  if (report.clips.length !== expectations.length) throw new Error("Synthetic benchmark case count differed from fixtures.");
  const failures = report.clips.flatMap((clip, index) =>
    fixtureFailures(clip, expectations[index]).map(failure => `case ${index + 1} ${failure}`));
  if (failures.length) throw new Error(`Synthetic benchmark failed: ${failures.join(", ")}.`);
}

/** Score the generated cases and verify their expectations before returning the report. */
export function runSyntheticBenchmark() {
  const fixtures = syntheticBenchmarkCases();
  const report = buildBenchmarkReport(fixtures.map(({ entry, pose }) => runBenchmarkCase(entry, pose)));
  verifySyntheticBenchmark(report, fixtures.map(({ entry }) => entry));
  return report;
}
