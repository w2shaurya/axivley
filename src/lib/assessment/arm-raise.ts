/** Applies Axivley's arm raise rules to complete repetitions with supported landmarks. */

import type { Rep, Series } from "@/lib/biomechanics/types";
import type { AssessmentRulesConfig } from "./config";
import {
  finite, inRep, jump, observed, recurrence, repMeasurements, strongest, withheld, withinBand,
  type AssessmentInput, type RepMeasurement, type RuleOutcome,
} from "./measurements";
import type { RepRecurrence } from "./types";

const bilateralId = "front_arm_raise_bilateral_elevation";
const heightId = "front_arm_raise_peak_elevation_difference";
const timingId = "front_arm_raise_peak_timing_offset";
const nearArmId = "side_arm_raise_near_arm_elevation";
const changeId = "side_arm_raise_trunk_change";

type ArmPair = { left: RepMeasurement; right: RepMeasurement; pairedPeakTimesMs: { left: number; right: number } };

function obscured(trace: Series | undefined, rep: Rep) {
  return trace?.reducedConfidenceMs.some(timestampMs => inRep(timestampMs, rep)) ?? false;
}

function armElevation(counts: RepRecurrence, reducedConfidence: boolean,
  minimumReps: number): RuleOutcome {
  const bilateral = counts.scope === "paired";
  const id = bilateral ? bilateralId : nearArmId;
  if (counts.status === "unavailable") return withheld(id, "missing_metric", undefined, [counts]);
  const title = bilateral ? "Bilateral arm elevation from vertical" : `Near-arm elevation from vertical · ${counts.scope}`;
  const description = bilateral ? "The two arm peaks were averaged within each complete rep."
    : `This side view follows your ${counts.scope} upper arm.`;
  return observed({
    id, category: "depth_range", severity: "neutral", title,
    detail: reducedConfidence ? `${description} Wrist visibility was reduced, so read the shoulder-to-elbow estimate with care.` : description,
    evidence: [{ metricLabel: "Median peak elevation from vertical", observedValue: counts.medianValue, unit: "°",
      ruleDescription: `At least ${minimumReps} reliable complete rep. The scale runs from 0° at your side to 180° overhead.` }],
    cue: "Raise and lower at an even pace so you can compare like-for-like reaches.",
    recurrence: [counts],
  });
}

/** Keep the two peak times for paired evidence, even when the peaks occur on different frames. */
function armDifference(input: AssessmentInput, pairs: readonly ArmPair[], sideEligibleReps: NonNullable<RepRecurrence["sideEligibleReps"]>,
  mode: "height" | "timing", threshold: number): RuleOutcome {
  const height = mode === "height";
  const id = height ? heightId : timingId;
  const unit = height ? "°" : "ms";
  const points = pairs.map(({ left, right, pairedPeakTimesMs }) => {
    const value = height ? left.value - right.value : left.timestampMs - right.timestampMs;
    const selectedArm = value >= 0 ? left : right;
    return { ...selectedArm, value, side: value >= 0 ? "left" : "right", pairedPeakTimesMs };
  });
  const counts = recurrence(input, points, { scope: "paired", unit, threshold, magnitude: Math.abs, sideEligibleReps });
  const peak = strongest(points, Math.abs);
  if (!peak) return withheld(id, "wrist_visibility", "A comparison needs a reliable peak for each arm and both wrists visible throughout the same complete rep.", [counts]);
  if (Math.abs(peak.value) <= threshold) return withinBand(id, threshold, counts);
  const side = peak.side === "left" ? "Left" : "Right";
  return observed({
    id, category: "symmetry", severity: "review", title: height ? `${side} arm reached higher` : `${side} arm peaked later`,
    detail: height ? "This is the largest difference in peak reach among reps with both wrists visible."
      : "This is the largest difference in peak timing among reps with both wrists visible.",
    evidence: [{ metricLabel: height ? "Peak elevation difference from vertical" : "Peak timing offset", observedValue: Math.abs(peak.value), unit,
      ruleDescription: `Review above ${threshold}${height ? "" : " "}${unit} between arms.` }],
    cue: height ? "Try an even pace and use a mirror to compare where each arm finishes."
      : "Try lifting and lowering both arms to the same steady count.",
    jumpTarget: jump(peak, `${peak.side} arm peak`),
    recurrence: [counts],
  });
}

function frontArms(input: AssessmentInput, config: AssessmentRulesConfig): RuleOutcome[] {
  const leftTrace = input.analysis.series.find(trace => trace.id === "leftArmElevation");
  const rightTrace = input.analysis.series.find(trace => trace.id === "rightArmElevation");
  const leftPeaks = repMeasurements(input, "leftArmElevation", "°");
  const rightPeaks = new Map(repMeasurements(input, "rightArmElevation", "°").map(peak => [peak.rep.repIndex, peak]));
  const pairs = leftPeaks.flatMap((left): ArmPair[] => {
    const right = rightPeaks.get(left.rep.repIndex);
    return right ? [{ left, right, pairedPeakTimesMs: { left: left.timestampMs, right: right.timestampMs } }] : [];
  });
  const meanPeaks = pairs.map(({ left, right, pairedPeakTimesMs }) => ({
    rep: left.rep, value: (left.value + right.value) / 2,
    timestampMs: Math.max(left.timestampMs, right.timestampMs), pairedPeakTimesMs,
  }));
  const counts = recurrence(input, meanPeaks, { scope: "paired", unit: "°" });
  const reduced = pairs.some(({ left }) => obscured(leftTrace, left.rep) || obscured(rightTrace, left.rep));
  const support = input.analysis.armComparison;
  const eligible = new Set(support?.eligibleReps);
  const clean = pairs.filter(({ left }) => eligible.has(left.rep.repIndex));
  const sideEligibleReps = support?.sideEligibleReps ?? { left: 0, right: 0 };
  return [
    armElevation(counts, reduced, config.minimumCompleteReps),
    armDifference(input, clean, sideEligibleReps, "height", config.armElevationDifferenceDeg),
    armDifference(input, clean, sideEligibleReps, "timing", config.armTimingOffsetMs),
  ];
}

function reachTrunk(input: AssessmentInput, armPeaks: RepMeasurement[], threshold: number): RuleOutcome {
  const options = { scope: "overall", unit: "°", threshold, magnitude: Math.abs } as const;
  if (input.analysis.facingDirection === "unknown") {
    return withheld(changeId, "unknown_facing", "A clear side profile is needed to tell forward from backward.", [recurrence(input, [], options)]);
  }
  const trace = input.analysis.series.find(entry => entry.id === "trunkChange" && entry.units === "°");
  const usable = new Set(repMeasurements(input, "trunkChange", "°").map(peak => peak.rep.repIndex));
  const valuesByTime = new Map(trace?.timestampsMs.map((time, index) =>
    [time, trace.raw[index] === null ? null : trace.smoothed[index]]));
  const points = armPeaks.flatMap(point => {
    const value = valuesByTime.get(point.timestampMs);
    return usable.has(point.rep.repIndex) && finite(value) ? [{ ...point, value }] : [];
  });
  const counts = recurrence(input, points, options);
  const peak = strongest(points, Math.abs);
  if (!peak) return withheld(changeId, "missing_metric", undefined, [counts]);
  if (Math.abs(peak.value) <= threshold) return withinBand(changeId, threshold, counts);
  const backward = peak.value < 0;
  return observed({
    id: changeId, category: "compensation", severity: "review",
    title: backward ? "Backward lean at peak reach" : "Forward shift at peak reach",
    detail: "The trunk angle at your highest reach is compared with the neutral reference from this clip.",
    evidence: [{ metricLabel: "Trunk change from neutral at peak near-arm reach", observedValue: peak.value, unit: "°",
      ruleDescription: `Review beyond ${threshold}° in either direction. Negative is backward.` }],
    cue: "Try a slower reach with your ribcage over your hips. Compare a smaller reach if that feels easier to repeat.",
    jumpTarget: jump(peak, "peak reach"),
    recurrence: [counts],
  });
}

/**
 * Select rules by effective view. Front comparisons use signed left-minus-right degrees or
 * milliseconds, while side review uses trunk change in degrees.
 */
export function assessArmRaise(input: AssessmentInput, config: AssessmentRulesConfig): RuleOutcome[] {
  if (input.analysis.viewCheck.effectiveView === "front") return frontArms(input, config);
  const { measuredSide } = input.analysis;
  if (measuredSide === "none") return [withheld(nearArmId), withheld(changeId)];
  const traceId = `${measuredSide}ArmElevation`;
  const peaks = repMeasurements(input, traceId, "°");
  const trace = input.analysis.series.find(entry => entry.id === traceId);
  const counts = recurrence(input, peaks, { scope: measuredSide, unit: "°" });
  return [
    armElevation(counts, peaks.some(({ rep }) => obscured(trace, rep)), config.minimumCompleteReps),
    reachTrunk(input, peaks, config.armTrunkChangeDeg),
  ];
}
