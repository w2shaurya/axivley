import { quantile } from "@/lib/biomechanics/signal";
import type { Rep, Series } from "@/lib/biomechanics/types";
import type { AssessmentRulesConfig } from "./config";
import {
  finite, inRep, jump, observed, repMeasurements, samplesInRep, strongest, withheld, withinBand,
  type AssessmentInput, type RepMeasurement, type RuleOutcome,
} from "./measurements";

const bilateralId = "front_arm_raise_bilateral_elevation";
const heightId = "front_arm_raise_peak_elevation_difference";
const timingId = "front_arm_raise_peak_timing_offset";
const nearArmId = "side_arm_raise_near_arm_elevation";
const changeId = "side_arm_raise_trunk_change";

type ArmPair = { left: RepMeasurement; right: RepMeasurement };

function obscured(trace: Series | undefined, rep: Rep) {
  return trace?.reducedConfidenceMs.some(timestampMs => inRep(timestampMs, rep)) ?? false;
}

function showsWrist(trace: Series | undefined, rep: Rep) {
  const samples = samplesInRep(trace, rep, "raw");
  return samples.length > 0 && samples.every(point => finite(point.value)) && !obscured(trace, rep);
}

function armElevation(value: number, view: "bilateral" | "left" | "right", reducedConfidence: boolean,
  minimumReps: number): RuleOutcome {
  const bilateral = view === "bilateral";
  const title = bilateral ? "Bilateral arm elevation" : `Near-arm elevation · ${view}`;
  const description = bilateral ? "The two arm peaks were averaged within each complete rep."
    : `This side view follows your ${view} upper arm.`;
  return observed({
    id: bilateral ? bilateralId : nearArmId, category: "depth_range", severity: "neutral", title,
    detail: reducedConfidence ? `${description} Wrist visibility was reduced, so read the shoulder-to-elbow estimate with care.` : description,
    evidence: [{ metricLabel: "Median peak elevation", observedValue: value, unit: "°",
      ruleDescription: `At least ${minimumReps} reliable complete rep. The scale runs from 0° at your side to 180° overhead.` }],
    cue: "Raise and lower at an even pace so you can compare like-for-like reaches.",
  });
}

function armDifference(pairs: readonly ArmPair[], mode: "height" | "timing", threshold: number): RuleOutcome {
  const height = mode === "height";
  const id = height ? heightId : timingId;
  const peak = strongest(pairs.map(({ left, right }) => {
    const value = height ? left.value - right.value : left.timestampMs - right.timestampMs;
    const selectedArm = value >= 0 ? left : right;
    return { ...selectedArm, value, side: value >= 0 ? "left" : "right" };
  }), Math.abs);
  if (!peak) return withheld(id, "wrist_visibility", "A comparison needs a complete rep with both wrists visible throughout.");
  if (Math.abs(peak.value) <= threshold) return withinBand;
  const side = peak.side === "left" ? "Left" : "Right";
  const unit = height ? "°" : "ms";
  return observed({
    id, category: "symmetry", severity: "review", title: height ? `${side} arm reached higher` : `${side} arm peaked later`,
    detail: height ? "This is the largest difference in peak reach among reps with both wrists visible."
      : "This is the largest difference in peak timing among reps with both wrists visible.",
    evidence: [{ metricLabel: height ? "Peak elevation difference" : "Peak timing offset", observedValue: Math.abs(peak.value), unit,
      ruleDescription: `Review above ${threshold}${height ? "" : " "}${unit} between arms.` }],
    cue: height ? "Try an even pace and use a mirror to compare where each arm finishes."
      : "Try lifting and lowering both arms to the same steady count.",
    jumpTarget: jump(peak, `${peak.side} arm peak`),
  });
}

function frontArms(input: AssessmentInput, config: AssessmentRulesConfig): RuleOutcome[] {
  const leftTrace = input.analysis.series.find(trace => trace.id === "leftArmElevation");
  const rightTrace = input.analysis.series.find(trace => trace.id === "rightArmElevation");
  const rightPeaks = new Map(repMeasurements(input, "rightArmElevation", "°").map(peak => [peak.rep.repIndex, peak]));
  const pairs = repMeasurements(input, "leftArmElevation", "°").flatMap(left => {
    const right = rightPeaks.get(left.rep.repIndex);
    return right ? [{ left, right }] : [];
  });
  const value = quantile(pairs.map(({ left, right }) => (left.value + right.value) / 2));
  if (value === null) return [withheld(bilateralId), withheld(heightId), withheld(timingId)];
  const reduced = pairs.some(({ left }) => obscured(leftTrace, left.rep) || obscured(rightTrace, left.rep));
  const clean = pairs.filter(({ left }) => showsWrist(leftTrace, left.rep) && showsWrist(rightTrace, left.rep));
  return [
    armElevation(value, "bilateral", reduced, config.minimumCompleteReps),
    armDifference(clean, "height", config.armElevationDifferenceDeg),
    armDifference(clean, "timing", config.armTimingOffsetMs),
  ];
}

function reachTrunk(input: AssessmentInput, armPeaks: RepMeasurement[], threshold: number): RuleOutcome {
  if (input.analysis.facingDirection === "unknown") {
    return withheld(changeId, "unknown_facing", "A clear side profile is needed to tell forward from backward.");
  }
  const trace = input.analysis.series.find(entry => entry.id === "trunkChange" && entry.units === "°");
  const usable = new Set(repMeasurements(input, "trunkChange", "°").map(peak => peak.rep.repIndex));
  const valuesByTime = new Map(trace?.timestampsMs.map((time, index) => [time, trace.smoothed[index]]));
  const peak = strongest(armPeaks.flatMap(point => {
    const value = valuesByTime.get(point.timestampMs);
    return usable.has(point.rep.repIndex) && finite(value) ? [{ ...point, value }] : [];
  }), Math.abs);
  if (!peak) return withheld(changeId);
  if (Math.abs(peak.value) <= threshold) return withinBand;
  const backward = peak.value < 0;
  return observed({
    id: changeId, category: "compensation", severity: "review",
    title: backward ? "Backward lean at peak reach" : "Forward shift at peak reach",
    detail: "The trunk angle at your highest reach is compared with the neutral reference from this clip.",
    evidence: [{ metricLabel: "Trunk change from neutral", observedValue: peak.value, unit: "°",
      ruleDescription: `Review beyond ${threshold}° in either direction. Negative is backward.` }],
    cue: "Try a slower reach with your ribcage over your hips. Compare a smaller reach if that feels easier to repeat.",
    jumpTarget: jump(peak, "peak reach"),
  });
}

export function assessArmRaise(input: AssessmentInput, config: AssessmentRulesConfig): RuleOutcome[] {
  if (input.analysis.viewCheck.effectiveView === "front") return frontArms(input, config);
  const { measuredSide } = input.analysis;
  if (measuredSide === "none") return [withheld(nearArmId), withheld(changeId)];
  const traceId = `${measuredSide}ArmElevation`;
  const peaks = repMeasurements(input, traceId, "°");
  const trace = input.analysis.series.find(entry => entry.id === traceId);
  const value = quantile(peaks.map(peak => peak.value));
  return [
    value === null ? withheld(nearArmId) : armElevation(value, measuredSide,
      peaks.some(({ rep }) => obscured(trace, rep)), config.minimumCompleteReps),
    reachTrunk(input, peaks, config.armTrunkChangeDeg),
  ];
}
