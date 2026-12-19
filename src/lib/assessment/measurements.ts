import type { MovementAnalysisResult, Rep, Series, SummaryMetric } from "@/lib/biomechanics/types";
import type { AssessmentJumpTarget, AssessmentObservation, AssessmentRuleId, SuppressedCategory } from "./types";

export type RepMeasurement = { rep: Rep; value: number; timestampMs: number };
export type AssessmentInput = { analysis: MovementAnalysisResult; reps: readonly Rep[] };

export type RuleOutcome =
  | { outcome: "observation"; observation: AssessmentObservation; suppression?: SuppressedCategory }
  | { outcome: "within_band" }
  | { outcome: "suppressed"; suppression: SuppressedCategory };

export const withinBand: RuleOutcome = { outcome: "within_band" };

export function observed(observation: AssessmentObservation, suppression?: SuppressedCategory): RuleOutcome {
  return { outcome: "observation", observation, suppression };
}

export function withheld(id: AssessmentRuleId, reason: SuppressedCategory["reason"] = "missing_metric",
  detail = "There was no reliable measurement across a complete rep."): RuleOutcome {
  return { outcome: "suppressed", suppression: { id, reason, detail } };
}

export function metric(analysis: MovementAnalysisResult, id: string, units: SummaryMetric["units"]) {
  return analysis.summaryMetrics.find(entry => entry.id === id && entry.units === units &&
    entry.status !== "unavailable" && Number.isFinite(entry.value));
}

export function repMeasurements({ analysis, reps }: AssessmentInput, id: string, units: SummaryMetric["units"]) {
  const entries = metric(analysis, id, units)?.repValues;
  if (!entries) return [];
  const byRep = new Map(entries.map(entry => [entry.repIndex, entry]));
  return reps.flatMap((rep): RepMeasurement[] => {
    const point = byRep.get(rep.repIndex);
    if (!point || !finite(point.value) || !finite(point.timestampMs) || !inRep(point.timestampMs, rep)) return [];
    return [{ rep, value: point.value, timestampMs: point.timestampMs }];
  });
}

export function finite(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function inRep(timestampMs: number, rep: Rep) {
  return Number.isSafeInteger(timestampMs) && timestampMs >= 0 && timestampMs >= rep.startMs && timestampMs <= rep.endMs;
}

export function strongest<T extends RepMeasurement>(points: readonly T[], magnitude = (value: number) => value) {
  return points.reduce<T | undefined>((best, next) => {
    if (!best || magnitude(next.value) > magnitude(best.value)) return next;
    if (magnitude(next.value) !== magnitude(best.value)) return best;
    if (next.rep.repIndex < best.rep.repIndex) return next;
    return next.rep.repIndex === best.rep.repIndex && next.timestampMs < best.timestampMs ? next : best;
  }, undefined);
}

export function jump({ rep, timestampMs }: RepMeasurement, event: string): AssessmentJumpTarget {
  return { timestampMs, label: `Rep ${rep.repIndex} ${event}`, repIndex: rep.repIndex };
}

export function samplesInRep(trace: Series | undefined, rep: Rep, source: "raw" | "smoothed") {
  return trace?.timestampsMs.flatMap((timestampMs, index) => inRep(timestampMs, rep)
    ? [{ rep, timestampMs, value: trace[source][index] }]
    : []) ?? [];
}
