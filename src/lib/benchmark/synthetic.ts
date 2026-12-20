import { evaluatePoseQuality } from "@/lib/pose/quality";
import { buildPoseExport } from "./exportPose";
import type { BenchmarkCase } from "./manifest";
import { buildBenchmarkReport, runBenchmarkCase } from "./run";
import { centers, fixture, motion } from "./synthetic-pose";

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
  // Boundaries on the fixture's known, unfiltered trajectory at the neutral return band.
  return centers.map(center => ({ startMs: ms(center - leadingFrames), peakOrBottomMs: ms(center), endMs: ms(center + trailingFrames) }));
}

export function syntheticBenchmarkCases() {
  const squatReps = referenceReps(25, 26);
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

export function runSyntheticBenchmark() {
  return buildBenchmarkReport(syntheticBenchmarkCases().map(({ entry, pose }) => runBenchmarkCase(entry, pose)));
}
