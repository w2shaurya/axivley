import { quantile } from "@/lib/biomechanics/signal";
import type { Side } from "@/lib/biomechanics/types";
import type { AssessmentRulesConfig } from "./config";
import {
  finite, inRep, jump, metric, observed, repMeasurements, samplesInRep, strongest, withheld, withinBand,
  type AssessmentInput, type RepMeasurement, type RuleOutcome,
} from "./measurements";

const kneeId = "front_squat_knee_medial_offset";
const hipId = "front_squat_lateral_hip_shift";
const flexionId = "side_squat_knee_flexion_range";
const leanId = "side_squat_forward_trunk_inclination";
const depthId = "side_squat_depth_consistency";

function kneePeak(input: AssessmentInput, side: Side) {
  const seriesId = `${side}KneeOffset`;
  const peaks = repMeasurements(input, seriesId, "%");
  const highlights = input.analysis.highlights.filter(frame => frame.seriesId === seriesId && finite(frame.value));
  const eligibleHighlights = peaks.flatMap(({ rep }) => highlights.flatMap(({ timestampMs, value }) =>
    inRep(timestampMs, rep) ? [{ rep, timestampMs, value }] : []));
  const peak = strongest([...peaks, ...eligibleHighlights]);
  return peak && { ...peak, side };
}

function medialKnees(input: AssessmentInput, threshold: number): RuleOutcome {
  const peaks = [kneePeak(input, "left"), kneePeak(input, "right")].filter(peak => peak !== undefined);
  if (!peaks.length) return withheld(kneeId);
  const crossings = peaks.filter(peak => peak.value > threshold);
  const peak = strongest(crossings);
  const singleSide = peaks.length === 1 ? peaks[0].side : undefined;
  const sides = crossings.length === 2 ? "Both knees" : `The ${peak?.side} knee`;
  return observed({
    id: kneeId,
    category: peak ? "alignment" : "consistency",
    severity: peak ? "review" : "neutral",
    title: peak ? "Inward knee tracking" : "Knee offset within the review band",
    detail: peak
      ? `${sides} crossed the inward review threshold. Stance width can affect the reading near standing.`
      : `Peak inward offset stayed within the review band ${singleSide ? `for the measured ${singleSide} knee` : "on both sides"}.`,
    evidence: peaks.map(({ side, value }) => ({
      metricLabel: `${side === "left" ? "Left" : "Right"} peak medial offset`, observedValue: value, unit: "%",
      ruleDescription: `Review above ${threshold}% of baseline pelvic width. Positive is inward.`,
    })),
    cue: peak ? "Try guiding your knees toward the middle toes as you lower and stand." : "Keep the same stance and pace when comparing another set.",
    jumpTarget: peak ? jump(peak, `${peak.side} knee offset`) : undefined,
  }, singleSide ? {
    id: kneeId, reason: "missing_metric", detail: `The ${singleSide === "left" ? "right" : "left"} knee had no reliable peak in a complete rep.`,
  } : undefined);
}

function lateralHip(input: AssessmentInput, threshold: number): RuleOutcome {
  const peak = strongest(repMeasurements(input, "hipDisplacement", "%"), Math.abs);
  if (!peak) return withheld(hipId);
  const magnitude = Math.abs(peak.value);
  if (magnitude <= threshold) return withinBand;
  const side = peak.value > 0 ? "left" : "right";
  return observed({
    id: hipId, category: "alignment", severity: "review", title: `Hip shift toward your ${side}`,
    detail: `Your hip midpoint shifted toward your ${side} relative to the midpoint between your ankles.`,
    evidence: [{ metricLabel: "Largest hip shift", observedValue: magnitude, unit: "%",
      ruleDescription: `Review above ${threshold}% of baseline pelvic width in either direction.` }],
    cue: "Try keeping pressure even under both feet as you lower and stand.", jumpTarget: jump(peak, "hip shift"),
  });
}

function kneeFlexion(input: AssessmentInput, { moderateKneeFlexionDeg, deepKneeFlexionDeg }: AssessmentRulesConfig): RuleOutcome {
  const value = quantile(repMeasurements(input, "kneeFlexion", "°").map(entry => entry.value));
  if (value === null) return withheld(flexionId);
  const band = value < moderateKneeFlexionDeg ? "Shallow" : value < deepKneeFlexionDeg ? "Moderate" : "Deep";
  return observed({
    id: flexionId, category: "depth_range", severity: "neutral", title: `${band} projected knee flexion`,
    detail: "This band describes how much the measured knee bent in the side view.",
    evidence: [{ metricLabel: "Median peak knee flexion", observedValue: value, unit: "°",
      ruleDescription: `Shallow below ${moderateKneeFlexionDeg}°, moderate from ${moderateKneeFlexionDeg}° to below ${deepKneeFlexionDeg}°, deep from ${deepKneeFlexionDeg}°.` }],
    cue: "Use a range you can repeat at the same pace when comparing clips.",
  });
}

function squatTrunk(input: AssessmentInput, threshold: number): RuleOutcome {
  if (input.analysis.facingDirection === "unknown") {
    return withheld(leanId, "unknown_facing", "A clear side profile is needed to tell forward from backward.");
  }
  const trace = input.analysis.series.find(series => series.id === "trunkInclination" && series.units === "°");
  const forwardPeaks = repMeasurements(input, "trunkInclination", "°").flatMap(({ rep }) => {
    const samples = samplesInRep(trace, rep, "smoothed");
    if (!samples.every((point): point is RepMeasurement => finite(point.value))) return [];
    return strongest(samples) ?? [];
  });
  const peak = strongest(forwardPeaks);
  const median = quantile(forwardPeaks.map(point => point.value));
  if (!peak || median === null) return withheld(leanId);
  const review = median > threshold;
  return observed({
    id: leanId, category: "compensation", severity: review ? "review" : "neutral",
    title: review ? "Pronounced forward trunk inclination" : "Projected trunk inclination",
    detail: "The reading uses each rep’s most forward trunk angle. Body proportions and stance affect how this looks.",
    evidence: [{ metricLabel: "Median most-forward trunk angle", observedValue: median, unit: "°",
      ruleDescription: `Review above ${threshold}°. Upright is 0° and forward is positive.` }],
    cue: review ? "Watch the rep bottom and try a slower descent to compare how your chest and hips move."
      : "Keep your stance and camera position consistent when comparing sets.",
    jumpTarget: review ? jump({ ...peak, timestampMs: peak.rep.peakOrBottomMs }, "bottom") : undefined,
  });
}

function depthConsistency(input: AssessmentInput, config: AssessmentRulesConfig): RuleOutcome {
  if (input.reps.length < config.minimumDepthReps) {
    return withheld(depthId, "too_few_reps", "Record at least two complete reps to compare depth.");
  }
  const range = metric(input.analysis, "depthRange", "pp")?.value;
  const sd = metric(input.analysis, "depthSD", "pp")?.value;
  if (repMeasurements(input, "hipDrop", "%").length < config.minimumDepthReps || !finite(range) || !finite(sd)) {
    return withheld(depthId, "missing_metric", "Depth comparison needs at least two reliable complete depths.");
  }
  const review = range > config.depthRangePp || sd > config.depthSdPp;
  return observed({
    id: depthId, category: "consistency", severity: review ? "review" : "neutral",
    title: review ? "Depth varied between reps" : "Steady depth across reps",
    detail: "Depth here is peak hip drop relative to your standing hip-to-ankle span.",
    evidence: [
      { metricLabel: "Depth range", observedValue: range, unit: "pp", ruleDescription: `Review above ${config.depthRangePp} pp.` },
      { metricLabel: "Depth standard deviation", observedValue: sd, unit: "pp", ruleDescription: `Review above ${config.depthSdPp} pp.` },
    ],
    cue: review ? "Try the same descent pace and a brief pause at the bottom of each rep." : "Keep that pace when you record another set.",
  });
}

export function assessSquat(input: AssessmentInput, config: AssessmentRulesConfig): RuleOutcome[] {
  return input.analysis.requestedView === "front"
    ? [medialKnees(input, config.medialKneeOffsetPct), lateralHip(input, config.lateralHipShiftPct)]
    : [kneeFlexion(input, config), squatTrunk(input, config.forwardSquatLeanDeg), depthConsistency(input, config)];
}
