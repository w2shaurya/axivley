import type { AssessmentRulesConfig } from "./config";
import {
  evidenceSample, finite, jump, metric, observed, recurrence, repMeasurements, samplesInRep, strongest, withheld, withinBand,
  type AssessmentInput, type RepMeasurement, type RuleOutcome,
} from "./measurements";

const kneeId = "front_squat_knee_medial_offset";
const hipId = "front_squat_lateral_hip_shift";
const flexionId = "side_squat_knee_flexion_range";
const leanId = "side_squat_forward_trunk_inclination";
const depthId = "side_squat_depth_consistency";

function medialKnees(input: AssessmentInput, threshold: number): RuleOutcome {
  const knees = (["left", "right"] as const).map(side => ({ side, points: repMeasurements(input, `${side}KneeOffset`, "%") }));
  const counts = knees.map(({ side, points }) => recurrence(input, points, { scope: side, unit: "%", threshold }));
  const peaks = knees.flatMap(({ side, points }) => {
    const strongestOffset = strongest(points);
    return strongestOffset ? [{ ...strongestOffset, side }] : [];
  });
  if (!peaks.length) return withheld(kneeId, "missing_metric", undefined, counts);
  const crossings = peaks.filter(peak => peak.value > threshold);
  const peak = strongest(crossings);
  const singleSide = peaks.length === 1 ? peaks[0].side : undefined;
  const sides = crossings.length === 2 ? "Both knees" : `The ${peak?.side} knee`;
  const reference = crossings.length === 2 ? "their ankles" : "its ankle";
  return observed({
    id: kneeId,
    category: peak ? "alignment" : "consistency",
    severity: peak ? "review" : "neutral",
    title: peak ? "Medial knee offset" : "Knee offset within the review band",
    detail: peak
      ? `${sides} measured more than ${threshold}% of neutral pelvic width inward from ${reference} during the eligible squat phase.`
      : `Knee offset stayed within the review band ${singleSide ? `for the measured ${singleSide} knee` : "on both sides"} during the eligible squat phase.`,
    evidence: peaks.map(({ side, value }) => ({
      metricLabel: `${side === "left" ? "Left" : "Right"} peak medial offset`, observedValue: value, unit: "%",
      ruleDescription: `Review above ${threshold}% of neutral pelvic width inward from the ankle during the eligible squat phase.`,
    })),
    cue: peak ? "Try guiding your knees toward the middle toes as you lower and stand." : "Keep the same stance and pace when comparing another set.",
    jumpTarget: peak ? jump(peak, `${peak.side} knee offset`) : undefined,
    recurrence: counts,
  }, singleSide ? {
    id: kneeId, reason: "missing_metric", detail: `The ${singleSide === "left" ? "right" : "left"} knee had no reliable peak in a complete rep.`,
  } : undefined);
}

function lateralHip(input: AssessmentInput, threshold: number): RuleOutcome {
  const points = repMeasurements(input, "hipDisplacement", "%");
  const counts = [recurrence(input, points, { scope: "overall", unit: "%", threshold, magnitude: Math.abs })];
  const peak = strongest(points, Math.abs);
  if (!peak) return withheld(hipId, "missing_metric", undefined, counts);
  const magnitude = Math.abs(peak.value);
  if (magnitude <= threshold) return withinBand;
  const side = peak.value > 0 ? "left" : "right";
  return observed({
    id: hipId, category: "alignment", severity: "review", title: `Hip offset toward your ${side}`,
    detail: `At the marked frame, your hip midpoint was to the ${side} of the midpoint between your ankles.`,
    evidence: [{ metricLabel: "Largest hip offset from ankle midpoint", observedValue: magnitude, unit: "%",
      ruleDescription: `Review above ${threshold}% of neutral pelvic width in either direction.` }],
    cue: "Check where your hips line up over your ankles in your starting stance.", jumpTarget: jump(peak, "hip offset"),
    recurrence: counts,
  });
}

function kneeFlexion(input: AssessmentInput, { moderateKneeFlexionDeg, deepKneeFlexionDeg }: AssessmentRulesConfig): RuleOutcome {
  const counts = recurrence(input, repMeasurements(input, "kneeFlexion", "°"), { scope: "overall", unit: "°" });
  if (counts.status === "unavailable") return withheld(flexionId, "missing_metric", undefined, [counts]);
  const value = counts.medianValue;
  const band = value < moderateKneeFlexionDeg ? "Shallow" : value < deepKneeFlexionDeg ? "Moderate" : "Deep";
  return observed({
    id: flexionId, category: "depth_range", severity: "neutral", title: `${band} projected knee flexion`,
    detail: "This band describes how much the measured knee bent in the side view.",
    evidence: [{ metricLabel: "Median peak knee flexion", observedValue: value, unit: "°",
      ruleDescription: `Shallow below ${moderateKneeFlexionDeg}°, moderate from ${moderateKneeFlexionDeg}° to below ${deepKneeFlexionDeg}°, deep from ${deepKneeFlexionDeg}°.` }],
    cue: "Use a range you can repeat at the same pace when comparing clips.",
    recurrence: [counts],
  });
}

function squatTrunk(input: AssessmentInput, threshold: number): RuleOutcome {
  if (input.analysis.facingDirection === "unknown") {
    return withheld(leanId, "unknown_facing", "A clear side profile is needed to tell forward from backward.",
      [recurrence(input, [], { scope: "overall", unit: "°", threshold })]);
  }
  const trace = input.analysis.series.find(series => series.id === "trunkInclination" && series.units === "°");
  const observedTimes = new Set(trace?.timestampsMs.filter((_, i) => trace.raw[i] !== null));
  const forwardPeaks = repMeasurements(input, "trunkInclination", "°").flatMap(({ rep }) => {
    const samples = samplesInRep(trace, rep, "smoothed");
    if (!samples.every((point): point is RepMeasurement => finite(point.value))) return [];
    return strongest(samples.filter(point => observedTimes.has(point.timestampMs))) ?? [];
  });
  const peak = strongest(forwardPeaks);
  const counts = recurrence(input, forwardPeaks, { scope: "overall", unit: "°", threshold });
  if (!peak || counts.status === "unavailable") return withheld(leanId, "missing_metric", undefined, [counts]);
  const median = counts.medianValue;
  const review = median > threshold;
  return observed({
    id: leanId, category: "compensation", severity: review ? "review" : "neutral",
    title: review ? "Pronounced forward trunk inclination" : "Projected trunk inclination",
    detail: "The reading uses each rep’s most forward trunk angle. Body proportions and stance affect how this looks.",
    evidence: [
      { metricLabel: "Median of the most forward trunk angles", observedValue: median, unit: "°",
        ruleDescription: `Review when this median is above ${threshold}°. Upright is 0° and forward is positive.` },
      { metricLabel: "Peak forward trunk angle", observedValue: peak.value, unit: "°",
        ruleDescription: "Most forward sample across eligible reps.", sample: evidenceSample(peak) },
    ],
    cue: review ? "Watch the marked frame and try a slower descent to compare how your chest and hips move."
      : "Keep your stance and camera position consistent when comparing sets.",
    jumpTarget: review ? jump(peak, "peak forward trunk angle") : undefined,
    recurrence: [counts],
  });
}

function depthConsistency(input: AssessmentInput, config: AssessmentRulesConfig): RuleOutcome {
  if (input.reps.length < config.minimumDepthReps) {
    return withheld(depthId, "too_few_reps", "Record at least two complete reps to compare depth.");
  }
  const range = metric(input.analysis, "depthRange", "pp")?.value;
  const sd = metric(input.analysis, "depthSD", "pp")?.value;
  const depths = repMeasurements(input, "hipDrop", "%");
  const shallowest = strongest(depths, value => -value), deepest = strongest(depths);
  if (!shallowest || !deepest || depths.length < config.minimumDepthReps || !finite(range) || !finite(sd)) {
    return withheld(depthId, "missing_metric", "Depth comparison needs at least two reliable complete depths.");
  }
  const review = range > config.depthRangePp;
  return observed({
    id: depthId, category: "consistency", severity: review ? "review" : "neutral",
    title: review ? "Depth varied between reps" : "Steady depth across reps",
    detail: "Depth here is peak hip drop relative to your standing hip-to-ankle span.",
    evidence: [
      { metricLabel: "Depth range", observedValue: range, unit: "pp", ruleDescription: `Review above ${config.depthRangePp} pp.` },
      { metricLabel: "Depth standard deviation", observedValue: sd, unit: "pp", ruleDescription: "Population standard deviation across reliable complete reps." },
      { metricLabel: "Shallowest rep", observedValue: shallowest.value, unit: "%", ruleDescription: "Peak hip drop in this rep.", sample: evidenceSample(shallowest) },
      { metricLabel: "Deepest rep", observedValue: deepest.value, unit: "%", ruleDescription: "Peak hip drop in this rep.", sample: evidenceSample(deepest) },
    ],
    cue: review ? "Try the same descent pace and a brief pause at the bottom of each rep." : "Keep that pace when you record another set.",
  });
}

export function assessSquat(input: AssessmentInput, config: AssessmentRulesConfig): RuleOutcome[] {
  return input.analysis.viewCheck.effectiveView === "front"
    ? [medialKnees(input, config.medialKneeOffsetPct), lateralHip(input, config.lateralHipOffsetPct)]
    : [kneeFlexion(input, config), squatTrunk(input, config.forwardSquatLeanDeg), depthConsistency(input, config)];
}
