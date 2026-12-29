/** Builds Axivley's front squat evidence from live measurements or saved v8.5 summaries. */

import { defaultAssessmentRules, type AssessmentRulesConfig } from "./config";
import { finite, metric, recurrence, repMeasurements, strongest, type MeasurementInput, type RepMeasurement } from "./measurements";
import type { AssessmentEvidence, FrameChange, FrontSquatReview, PositionEvent, PositionReview, StandingReference } from "./types";

type Joint = "left" | "right" | "hip";

function reference(input: MeasurementInput, id: string): StandingReference {
  const value = metric(input.analysis, id, "%")?.value;
  if (finite(value)) return { status: "available", alignmentPct: value };
  const recorded = input.analysis.summaryMetrics.some(item => item.id === id);
  return { status: "unavailable", alignmentPct: null, reason: recorded ? "insufficient_reference" : "not_recorded" };
}

/**
 * Pair an offset with its change in percentage points only at the same millisecond. Legacy records
 * may omit the standing value.
 */
function frameChange(point: RepMeasurement, changes: RepMeasurement[], standing: StandingReference,
  legacy: boolean, recorded: boolean): FrameChange {
  if (standing.status === "unavailable" && !(legacy && standing.reason === "not_recorded")) {
    return { status: "unavailable", changePp: null, reason: "missing_reference" };
  }
  const change = changes.find(item => item.rep.repIndex === point.rep.repIndex);
  if (!change) return { status: "unavailable", changePp: null, reason: recorded ? "missing_sample" : "not_recorded" };
  if (change.timestampMs !== point.timestampMs) return { status: "unavailable", changePp: null, reason: "timestamp_mismatch" };
  return { status: "available", changePp: change.value };
}

/**
 * Count strict crossings per eligible rep. Rank hips by absolute offset and knees by inward
 * offset, preserving the signed peak.
 */
function position(input: MeasurementInput, joint: Joint, thresholdPct: number, legacy: boolean): PositionReview {
  const hip = joint === "hip";
  const standing = reference(input, hip ? "hipNeutralAlignment" : joint + "KneeNeutralAlignment");
  const points = repMeasurements(input, hip ? "hipDisplacement" : joint + "KneeOffset", "%");
  const changeId = hip ? "hipChangeAtOffsetPeak" : joint + "KneeInwardChange";
  const recorded = input.analysis.summaryMetrics.some(item => item.id === changeId);
  const changes = repMeasurements(input, legacy && hip && !recorded ? "hipLateralExcursion" : changeId, "pp");
  const events = points.map(point => ({
    repIndex: point.rep.repIndex, timestampMs: point.timestampMs, offsetPct: point.value,
    change: frameChange(point, changes, standing, legacy, recorded),
  }));
  const row = recurrence(input, points, { scope: hip ? "overall" : joint, unit: "%", threshold: thresholdPct,
    magnitude: hip ? Math.abs : undefined });
  const common = { thresholdPct, completedReps: row.completedReps, standing, events };
  if (row.status === "unavailable") return { ...common, status: "unavailable", eligibleReps: 0,
    crossingReps: null, medianOffsetPct: null, peak: null, trigger: null };
  const peak = events.find(event => event.repIndex === row.evidence.repIndex)!;
  const crossingReps = row.affectedReps ?? 0;
  return { ...common, status: "available", eligibleReps: row.eligibleReps, crossingReps,
    medianOffsetPct: row.medianValue, peak, trigger: crossingReps ? peak : null };
}

/**
 * Summarize positions as percentages of neutral pelvic width and changes in percentage points.
 * Positive means inward at the knee or anatomical left at the hip. Hip excursion has its own peak
 * time.
 */
export function frontSquatReview(input: MeasurementInput, config: AssessmentRulesConfig = defaultAssessmentRules,
  source: "live" | "8.5" = "live"): FrontSquatReview {
  const legacy = source === "8.5";
  const knee = (side: "left" | "right") => position(input, side, config.medialKneeOffsetPct, legacy);
  const hip = position(input, "hip", config.lateralHipOffsetPct, legacy);
  const points = hip.standing.status === "available" ? repMeasurements(input, "hipLateralExcursion", "pp") : [];
  const excursions = points.map(({ rep, value, timestampMs }) => ({ repIndex: rep.repIndex, timestampMs, changePp: value }));
  const max = strongest(points, Math.abs);
  return { knees: { left: knee("left"), right: knee("right") },
    hip: { ...hip, excursions, maxExcursion: excursions.find(event => event.repIndex === max?.rep.repIndex) ?? null } };
}

/**
 * Carry eligible counts and the signed positional peak into the shared recurrence format. Missing
 * measurements have no crossing count.
 */
export function positionRecurrence(review: PositionReview, scope: "left" | "right" | "overall") {
  const common = { scope, unit: "%" as const, completedReps: review.completedReps };
  if (review.status === "unavailable") return { ...common, status: "unavailable" as const, eligibleReps: 0 as const,
    affectedReps: null, medianValue: null, extremeValue: null, evidence: null };
  const { repIndex, timestampMs } = review.peak;
  return { ...common, status: "available" as const, eligibleReps: review.eligibleReps, affectedReps: review.crossingReps,
    medianValue: review.medianOffsetPct, extremeValue: review.peak.offsetPct, evidence: { repIndex, timestampMs } };
}

/**
 * Report the standing reference, median and peak in percent when available. Attach the same frame
 * to the peak and its change in percentage points.
 */
export function positionEvidence(joint: Joint, review: PositionReview): AssessmentEvidence[] {
  if (!review.peak) return [];
  const name = joint === "hip" ? "Hip" : joint === "left" ? "Left knee" : "Right knee";
  const { standing, peak, medianOffsetPct, thresholdPct } = review;
  const sample = { repIndex: peak.repIndex, timestampMs: peak.timestampMs };
  const ruleDescription = joint === "hip"
    ? `Review above ${thresholdPct}% of neutral pelvic width in either direction.`
    : `Review above ${thresholdPct}% of neutral pelvic width inside the ankle at ≥15% filtered hip drop.`;
  const items: AssessmentEvidence[] = [];
  if (standing.status === "available") items.push({ metricLabel: name + " standing alignment",
    observedValue: standing.alignmentPct, unit: "%", ruleDescription: "Percent of neutral pelvic width." });
  items.push({ metricLabel: name + " median rep peak", observedValue: medianOffsetPct, unit: "%",
    ruleDescription: "Median of eligible rep peaks in percent of neutral pelvic width." });
  items.push({ metricLabel: name + " positional peak", observedValue: peak.offsetPct, unit: "%", ruleDescription, sample });
  if (peak.change.status === "available") items.push({ metricLabel: name + " change from standing at positional peak",
    observedValue: peak.change.changePp, unit: "pp", sample, ruleDescription: "Difference at this frame in percentage points." });
  return items;
}

/**
 * Describe the triggered position at clip time in seconds. Distinguish zero change from an
 * unavailable standing comparison.
 */
export function positionDescription(joint: Joint, event: PositionEvent) {
  const hip = joint === "hip";
  const subject = hip ? "the center of your hips" : `your ${joint} knee`;
  const position = hip ? `to the ${event.offsetPct > 0 ? "left" : "right"} of the point halfway between your ankles`
    : "inside your ankle";
  const start = `At ${(event.timestampMs / 1000).toFixed(3)} s in rep ${event.repIndex}, ${subject} was ${position}`;
  const { changePp } = event.change;
  if (changePp === null) return start + ". A reliable comparison with standing was unavailable.";
  if (changePp === 0) return start + (hip ? ". Your hip position relative to your ankles matched standing." : ". Your knee position relative to its ankle matched standing.");
  const direction = hip ? (changePp > 0 ? "left" : "right") : (changePp > 0 ? "inward" : "outward");
  return `${start} and farther ${direction} than it was while standing.`;
}
