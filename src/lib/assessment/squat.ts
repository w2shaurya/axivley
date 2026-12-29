/** Turns Axivley's squat measurements into view-specific observations and withheld categories. */

import { positionDescription, positionEvidence, positionRecurrence } from "./front-squat";
import type { FrontSquatReview } from "./types";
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

/**
 * Review each knee independently. Jump to the largest inward crossing and retain a limitation for
 * an unmeasured side.
 */
function medialKnees({ knees }: FrontSquatReview): RuleOutcome {
  const sides = ["left", "right"] as const;
  const counts = sides.map(side => positionRecurrence(knees[side], side));
  const measured = sides.filter(side => knees[side].peak);
  if (!measured.length) return withheld(kneeId, "missing_metric", undefined, counts);
  const crossings = sides.flatMap(side => {
    const trigger = knees[side].trigger;
    return trigger ? [{ ...trigger, side }] : [];
  });
  const peak = crossings.sort((a, b) => b.offsetPct - a.offsetPct || a.repIndex - b.repIndex || a.timestampMs - b.timestampMs)[0];
  const missing = sides.find(side => !knees[side].peak);
  const detail = crossings.length ? crossings.map(event => positionDescription(event.side, event)).join(" ")
    : `${missing ? "The measured knee stayed" : "Both measured knees stayed"} within the review range during the measured part of the squat.`;
  const compare = crossings.every(event => event.change.status === "available");
  return observed({
    id: kneeId, category: peak ? "alignment" : "consistency", severity: peak ? "review" : "neutral",
    title: peak ? "Knee position inside the ankle" : "Knee position within the review range",
    detail, evidence: measured.flatMap(side => positionEvidence(side, knees[side])),
    cue: !peak ? "Keep the same stance and pace when comparing another set."
      : compare ? "Replay the squat and compare where your knee sits relative to your ankle while standing and at the marked frame."
      : "Replay the marked frame to see where your knee sits relative to your ankle.",
    jumpTarget: peak ? { repIndex: peak.repIndex, timestampMs: peak.timestampMs, label: `Rep ${peak.repIndex} ${peak.side} knee offset` } : undefined,
    recurrence: counts,
  }, missing ? { id: kneeId, reason: "missing_metric", detail: `The ${missing} knee had no reliable peak in a complete rep.` } : undefined);
}

/**
 * Use the signed positional peak for the review and report the largest change from standing at its
 * own time.
 */
function lateralHip({ hip }: FrontSquatReview): RuleOutcome {
  const counts = [positionRecurrence(hip, "overall")];
  if (!hip.peak) return withheld(hipId, "missing_metric", undefined, counts);
  const peak = hip.trigger;
  if (!peak) return withinBand(hipId, hip.thresholdPct, counts[0]);
  const side = peak.offsetPct > 0 ? "left" : "right";
  const evidence = positionEvidence("hip", hip);
  if (hip.maxExcursion) {
    const { repIndex, timestampMs, changePp } = hip.maxExcursion;
    evidence.push({ metricLabel: "Largest hip excursion from standing", observedValue: changePp, unit: "pp",
      ruleDescription: "Largest change from standing in either direction. This has its own measured time.",
      sample: { repIndex, timestampMs } });
  }
  return observed({
    id: hipId, category: "alignment", severity: "review", title: `Hip position ${side} of the ankle midpoint`,
    detail: positionDescription("hip", peak), evidence,
    cue: peak.change.status === "available" ? "Compare the center of your hips while standing and at the marked frame."
      : "Replay the marked frame to see where your hips sit relative to your ankles.",
    jumpTarget: { repIndex: peak.repIndex, timestampMs: peak.timestampMs, label: `Rep ${peak.repIndex} hip offset` },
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

/**
 * Review front offsets in percent of neutral pelvic width or side angles in degrees and depth
 * variation in percentage points. Use only eligible complete reps.
 */
export function assessSquat(input: AssessmentInput, config: AssessmentRulesConfig, front?: FrontSquatReview): RuleOutcome[] {
  return front
    ? [medialKnees(front), lateralHip(front)]
    : [kneeFlexion(input, config), squatTrunk(input, config.forwardSquatLeanDeg), depthConsistency(input, config)];
}
