/** Defines when Axivley can compare left and right arm peaks within the same repetition. */

import type { ArmComparisonSupport, Rep, Series, SummaryMetric } from "./types";

/**
 * Require an observed peak and uninterrupted raw elevation with wrist support throughout each
 * complete rep.
 */
function eligible(trace: Series, metric: SummaryMetric, reps: readonly Rep[]) {
  const obscured = new Set(trace.reducedConfidenceMs);
  const reliable = new Set(metric.repValues.filter(value => value.value !== null && value.timestampMs !== null)
    .map(value => value.repIndex));
  const result = new Set<number>();
  let start = 0, end = 0;
  for (const rep of reps) {
    if (rep.status !== "complete" || !reliable.has(rep.repIndex)) continue;
    while (trace.timestampsMs[start] < rep.startMs) start++;
    while (trace.timestampsMs[end] <= rep.endMs) end++;
    if (end > start && trace.raw.slice(start, end).every((value, index) =>
      value !== null && !obscured.has(trace.timestampsMs[start + index]))) result.add(rep.repIndex);
  }
  return result;
}

/** Complete rep IDs eligible for unsigned elevation (degrees) and peak-time (clip ms) comparisons. */
export function armComparisonSupport(left: Series, right: Series, leftPeaks: SummaryMetric, rightPeaks: SummaryMetric,
  reps: readonly Rep[]): ArmComparisonSupport {
  const leftEligible = eligible(left, leftPeaks, reps), rightEligible = eligible(right, rightPeaks, reps);
  return {
    eligibleReps: [...leftEligible].filter(rep => rightEligible.has(rep)),
    sideEligibleReps: { left: leftEligible.size, right: rightEligible.size },
  };
}

export const armComparisonMetrics = ["peakDifference", "peakTimingOffset"] as const;
export const armComparisonConvention = [
  "Left minus right peak elevation. Uses complete reps with both wrists supported.",
  "Left minus right peak time. Positive means left later. Uses complete reps with both wrists supported.",
] as const;
