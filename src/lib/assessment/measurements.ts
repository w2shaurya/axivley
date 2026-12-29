/** Shares measurement eligibility, recurrence and replay evidence across Axivley's assessment rules. */

import type { MovementAnalysisResult, Rep, Series, SummaryMetric } from "@/lib/biomechanics/types";
import { quantile } from "@/lib/biomechanics/signal";
import type { AssessmentJumpTarget, AssessmentObservation, AssessmentRuleId, RepEvidence, RepRecurrence, SuppressedCategory, WithinBandRule } from "./types";

export type RepMeasurement = { rep: Rep; value: number; timestampMs: number;
  pairedPeakTimesMs?: RepEvidence["pairedPeakTimesMs"] };
export type AssessmentInput = { analysis: MovementAnalysisResult; reps: readonly Rep[] };
export type MeasurementInput = { analysis: Pick<MovementAnalysisResult, "summaryMetrics">; reps: readonly Rep[] };

export type RuleOutcome =
  | { outcome: "observation"; observation: AssessmentObservation; suppression?: SuppressedCategory }
  | { outcome: "within_band"; rule: WithinBandRule }
  | { outcome: "suppressed"; suppression: SuppressedCategory };

/** Record a measured rule below or at its review threshold, retaining the eligible rep count. */
export function withinBand(id: AssessmentRuleId, threshold: number, recurrence: RepRecurrence): RuleOutcome {
  return { outcome: "within_band", rule: { id, threshold, recurrence } };
}

/** Keep an observation alongside any limitation on the measurements supporting it. */
export function observed(observation: AssessmentObservation, suppression?: SuppressedCategory): RuleOutcome {
  return { outcome: "observation", observation, suppression };
}

/** Explain why a rule lacks usable evidence, preserving any available recurrence details. */
export function withheld(id: AssessmentRuleId, reason: SuppressedCategory["reason"] = "missing_metric",
  detail = "There was no reliable measurement across a complete rep.", recurrence?: readonly RepRecurrence[]): RuleOutcome {
  return { outcome: "suppressed", suppression: { id, reason, detail, ...(recurrence && { recurrence }) } };
}

/**
 * Find a finite summary with the requested ID and units. An unavailable reading cannot support a
 * rule.
 */
export function metric(analysis: MeasurementInput["analysis"], id: string, units: SummaryMetric["units"]) {
  return analysis.summaryMetrics.find(entry => entry.id === id && entry.units === units &&
    entry.status !== "unavailable" && Number.isFinite(entry.value));
}

/**
 * Join readings to supplied reps by index and keep only finite values with a timestamp inside the
 * rep.
 */
export function repMeasurements({ analysis, reps }: MeasurementInput, id: string, units: SummaryMetric["units"]) {
  const entries = metric(analysis, id, units)?.repValues;
  if (!entries) return [];
  const byRep = new Map(entries.map(entry => [entry.repIndex, entry]));
  return reps.flatMap((rep): RepMeasurement[] => {
    const point = byRep.get(rep.repIndex);
    if (!point || !finite(point.value) || !finite(point.timestampMs) || !inRep(point.timestampMs, rep)) return [];
    return [{ rep, value: point.value, timestampMs: point.timestampMs }];
  });
}

/** Accept finite measurements including zero and exclude missing or non-finite values. */
export function finite(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Check a nonnegative integer clip time in milliseconds against inclusive rep boundaries. */
export function inRep(timestampMs: number, rep: Rep) {
  return Number.isSafeInteger(timestampMs) && timestampMs >= 0 && timestampMs >= rep.startMs && timestampMs <= rep.endMs;
}

/**
 * Rank readings by the supplied magnitude, breaking ties by earlier rep and then earlier
 * timestamp. Empty input yields undefined.
 */
export function strongest<T extends RepMeasurement>(points: readonly T[], magnitude = (value: number) => value) {
  return points.reduce<T | undefined>((best, next) => {
    if (!best || magnitude(next.value) > magnitude(best.value)) return next;
    if (magnitude(next.value) !== magnitude(best.value)) return best;
    if (next.rep.repIndex < best.rep.repIndex) return next;
    return next.rep.repIndex === best.rep.repIndex && next.timestampMs < best.timestampMs ? next : best;
  }, undefined);
}

/** Label a measured event for replay at its original clip time in milliseconds. */
export function jump({ rep, timestampMs }: RepMeasurement, event: string): AssessmentJumpTarget {
  return { timestampMs, label: `Rep ${rep.repIndex} ${event}`, repIndex: rep.repIndex };
}

/** Preserve the rep and clip time in milliseconds, including separate arm peak times when present. */
export function evidenceSample({ rep, timestampMs, pairedPeakTimesMs }: RepMeasurement): RepEvidence {
  return { repIndex: rep.repIndex, timestampMs, ...(pairedPeakTimesMs && { pairedPeakTimesMs }) };
}

type RecurrenceOptions = Pick<RepRecurrence, "scope" | "unit" | "sideEligibleReps"> & {
  threshold?: number;
  magnitude?: (value: number) => number;
};

/**
 * Report the signed median and extreme across eligible reps. Count only strict threshold crossings
 * and leave missing counts unknown.
 */
export function recurrence({ reps }: MeasurementInput, points: readonly RepMeasurement[], {
  scope, unit, sideEligibleReps, threshold, magnitude = value => value,
}: RecurrenceOptions): RepRecurrence {
  const common = { scope, unit, completedReps: reps.length, ...(sideEligibleReps && { sideEligibleReps }) };
  const peak = strongest(points, magnitude), median = quantile(points.map(point => point.value));
  if (!peak || median === null) {
    return { ...common, status: "unavailable", eligibleReps: 0, affectedReps: null,
      medianValue: null, extremeValue: null, evidence: null };
  }
  return { ...common, status: "available", eligibleReps: points.length,
    affectedReps: threshold === undefined ? null : points.filter(point => magnitude(point.value) > threshold).length,
    medianValue: median, extremeValue: peak.value, evidence: evidenceSample(peak) };
}

/**
 * Select raw or smoothed samples within the inclusive millisecond interval, retaining gaps and
 * original trace units.
 */
export function samplesInRep(trace: Series | undefined, rep: Rep, source: "raw" | "smoothed") {
  return trace?.timestampsMs.flatMap((timestampMs, index) => inRep(timestampMs, rep)
    ? [{ rep, timestampMs, value: trace[source][index] }]
    : []) ?? [];
}
