/**
 * Accounts for Axivley's observations, suppressed rules and measurement availability in benchmark
 * reports.
 */

import type { MovementAssessmentResult } from "@/lib/assessment/types";
import type { SummaryMetric } from "@/lib/biomechanics/types";
import type { ClipBenchmark } from "./run";

/**
 * Separate neutral observations, within-band results and suppressions. Exclude view-only and
 * partial suppressions from the applicable rule count.
 */
export function caseOutcomes(assessment?: MovementAssessmentResult, metrics: readonly SummaryMetric[] = []) {
  const observations = assessment?.observations ?? [];
  const observed = new Set<string>(observations.map(item => item.id));
  const ruleSuppressions = (assessment?.suppressedCategories ?? []).map(({ id, reason, detail, recurrence }) => ({
    id, reason, detail, recurrence,
    scope: reason === "view" ? "view_exclusion" as const
      : observed.has(id) ? "partial" as const : "applicable" as const,
  }));
  const neutralObservations = observations.filter(item => item.severity === "neutral")
    .map(({ id, evidence, jumpTarget }) => ({ id, evidence, jumpTarget }));
  const withinBandNoObservation = assessment?.withinBandNoObservation ?? [];
  const measurementAvailability = {
    available: metrics.filter(metric => metric.status !== "unavailable").map(metric => metric.id),
    unavailable: metrics.filter(metric => metric.status === "unavailable").map(metric => metric.id),
  };
  const applicableSuppressions = ruleSuppressions.filter(item => item.scope === "applicable").length;
  return {
    frontSquat: assessment?.frontSquat ?? null,
    neutralObservations, withinBandNoObservation, ruleSuppressions, measurementAvailability,
    applicableSuppressions,
    applicableRules: observations.length + withinBandNoObservation.length + applicableSuppressions,
    ruleInputs: observations.map(({ id, recurrence }) => ({ id, recurrence: recurrence ?? [] })),
  };
}

/** Aggregate rule and measurement counts across the supplied cases, retaining suppression reasons. */
export function outcomeTotals(clips: readonly ClipBenchmark[]) {
  const suppressions = clips.flatMap(clip => clip.ruleSuppressions);
  const byReason: Record<string, number> = {};
  for (const { reason } of suppressions) byReason[reason] = (byReason[reason] ?? 0) + 1;
  return {
    neutralObservations: clips.flatMap(clip => clip.neutralObservations).length,
    reviewObservations: clips.flatMap(clip => clip.reviewObservations).length,
    withinBandNoObservation: clips.flatMap(clip => clip.withinBandNoObservation).length,
    availableMeasurements: clips.flatMap(clip => clip.measurementAvailability.available).length,
    unavailableMeasurements: clips.flatMap(clip => clip.measurementAvailability.unavailable).length,
    ruleSuppressions: suppressions.length,
    suppressionsByReason: byReason,
    partialSuppressions: suppressions.filter(item => item.scope === "partial").length,
    applicableSuppressions: clips.reduce((sum, clip) => sum + clip.applicableSuppressions, 0),
    applicableRules: clips.reduce((sum, clip) => sum + clip.applicableRules, 0),
  };
}
