/** Builds Axivley's History trends and pairwise comparisons from saved summaries. */

import { quantile } from "@/lib/biomechanics/signal";
import type { SummaryMetric } from "@/lib/biomechanics/types";
import type { ProtocolKey } from "@/lib/pose/protocols";
import { historyProtocolKey, unknownArmComparison, visibleSavedSession, type SavedSessionRecord } from "./record";

export const historyUnits = ["°", "%", "pp", "ms"] as const satisfies readonly SummaryMetric["units"][];
export type HistoryUnit = (typeof historyUnits)[number];

type TrendRow = { sessionId: string; savedAtMs: number; values: Record<string, number | null> };
type TrendSeries = Pick<SummaryMetric, "label" | "convention"> & { key: string };
export type TrendGroup = { unit: HistoryUnit; rows: TrendRow[]; series: TrendSeries[] };

/** Order a copy by save time, breaking ties by session ID. */
export function sortSessionsChronologically(sessions: readonly SavedSessionRecord[]) {
  return [...sessions].sort((a, b) => Date.parse(a.savedAtIso) - Date.parse(b.savedAtIso) || a.id.localeCompare(b.id));
}

/** Select saved sessions with the same movement and camera view. */
export function filterSessionsByProtocol(sessions: readonly SavedSessionRecord[], protocolKey: ProtocolKey) {
  return sessions.filter(({ protocol }) => historyProtocolKey(protocol) === protocolKey);
}

function compatibilityCaveats(sessions: readonly SavedSessionRecord[]) {
  const varied = (key: "measuredSide" | "configVersion" | "rulesVersion", label: string) => {
    const values = [...new Set(sessions.map((session) => session[key]))];
    return values.length > 1 ? [`${label} differs across sessions (${values.join(", ")}).`] : [];
  };

  return [
    ...varied("measuredSide", "Measured side"),
    ...varied("configVersion", "Measurement configuration version"),
    ...varied("rulesVersion", "Assessment rules version"),
    ...(sessions.some(({ protocol, configVersion }) => protocol.movement === "arm-raise" &&
      (configVersion === "8.1" || configVersion === "8.2")) ?
      ["Earlier arm-raise sessions may use a view Kinema selected automatically. Check the intended movement before comparing."] : []),
    ...(sessions.some(({ analysisStatus }) => analysisStatus === "partial") ? ["Some sessions have a partial movement analysis."] : []),
    ...(sessions.some(({ assessmentStatus }) => assessmentStatus === "limited") ? ["Some sessions have a limited assessment."] : []),
    ...(sessions.some(({ assessmentStatus }) => assessmentStatus === "capture_guidance_only") ?
      ["Some sessions have capture guidance only. Movement observations are unavailable for those sessions."] : []),
    ...(sessions.some(({ limitations }) => limitations.includes(unknownArmComparison)) ?
      ["Arm comparison confirmation is unknown for some saved sessions."] : []),
  ];
}

/** Keep different measurement conventions distinct even when they share a metric ID. */
function metricDefinition(metric: SummaryMetric) {
  return JSON.stringify([metric.id, metric.units, metric.convention]);
}

/**
 * Group comparable readings by unit and definition in save order. Preserve missing session values
 * as gaps.
 */
export function buildLongitudinalSeries(sessions: readonly SavedSessionRecord[], protocolKey: ProtocolKey) {
  const ordered = sortSessionsChronologically(filterSessionsByProtocol(sessions, protocolKey)).map(visibleSavedSession);
  const definitions = new Map<string, SummaryMetric>();
  const rows = ordered.map((session) => {
    const values = new Map<string, number | null>();
    for (const metric of session.summaryMetrics) {
      const definition = metricDefinition(metric);
      values.set(definition, metric.value);
      if (metric.value !== null) definitions.set(definition, metric);
    }
    return { sessionId: session.id, savedAtMs: Date.parse(session.savedAtIso), values };
  });
  const groups = historyUnits.flatMap((unit): TrendGroup[] => {
    const metrics = [...definitions].filter(([, metric]) => metric.units === unit);
    if (!metrics.length) return [];
    const series = metrics.map(([, { label, convention }], index) => ({ key: `metric${index}`, label, convention }));
    return [{
      unit,
      series,
      rows: rows.map(({ values, ...point }) => ({
        ...point,
        values: Object.fromEntries(metrics.map(([definition], index) => [series[index].key, values.get(definition) ?? null])),
      })),
    }];
  });
  const caveats = compatibilityCaveats(ordered);
  if (new Set([...definitions.values()].map(({ id }) => id)).size < definitions.size) {
    caveats.push("Some metric definitions differ. The chart shows each definition separately.");
  }
  return {
    groups, caveats,
    plottableSessionCount: rows.filter(({ values }) => [...values.values()].some((value) => value !== null)).length,
  };
}

function delta(baseline: number | null, comparison: number | null) {
  if (baseline === null || comparison === null) return null;
  const change = comparison - baseline;
  return Number.isFinite(change) ? change : null;
}

function compareMetrics(before: readonly SummaryMetric[], after: readonly SummaryMetric[]) {
  const baseline = new Map(before.map((metric) => [metric.id, metric]));
  const comparison = new Map(after.map((metric) => [metric.id, metric]));
  return [...new Set([...baseline.keys(), ...comparison.keys()])].map((id) => {
    const a = baseline.get(id) ?? null;
    const b = comparison.get(id) ?? null;
    const definitionChanged = a !== null && b !== null && metricDefinition(a) !== metricDefinition(b);
    return { id, label: a?.label ?? b!.label, baseline: a, comparison: b, definitionChanged,
      deltaUnit: a?.units === "%" ? "pp" as const : a?.units,
      delta: a && b && !definitionChanged ? delta(a.value, b.value) : null };
  });
}

function compareObservations(before: SavedSessionRecord["observations"], after: SavedSessionRecord["observations"]) {
  const baseline = new Map(before.map((observation) => [observation.id, observation]));
  const comparison = new Map(after.map((observation) => [observation.id, observation]));
  return [...new Set([...baseline.keys(), ...comparison.keys()])].flatMap((id) => {
    const a = baseline.get(id);
    const b = comparison.get(id);
    return a?.severity === b?.severity ? [] : [{ id, title: a?.title ?? b!.title,
      baseline: a?.severity ?? null, comparison: b?.severity ?? null }];
  });
}

function medianCompleteDuration({ reps }: SavedSessionRecord) {
  return quantile(reps.filter(({ status }) => status === "complete").map(({ durationMs }) => durationMs));
}

/**
 * Compare two distinct sessions within one protocol. Report signed changes from the first to the
 * second in the original units.
 */
export function compareTwoSessions(before: SavedSessionRecord, after: SavedSessionRecord) {
  const baseline = visibleSavedSession(before), comparison = visibleSavedSession(after);
  if (historyProtocolKey(baseline.protocol) !== historyProtocolKey(comparison.protocol)) return { status: "protocol_mismatch" } as const;
  if (baseline.id === comparison.id) return { status: "same_session" } as const;
  const metrics = compareMetrics(baseline.summaryMetrics, comparison.summaryMetrics);
  const caveats = compatibilityCaveats([baseline, comparison]);
  if (metrics.some(({ definitionChanged }) => definitionChanged)) {
    caveats.push("Some metric definitions differ. Affected differences are unavailable.");
  }
  const repTiming = { baseline: medianCompleteDuration(baseline), comparison: medianCompleteDuration(comparison) };
  return {
    status: "compared", metrics, caveats,
    completeRepDelta: delta(baseline.completeRepCount, comparison.completeRepCount),
    partialRepDelta: comparison.partialRepCount - baseline.partialRepCount,
    repTiming: { ...repTiming, delta: delta(repTiming.baseline, repTiming.comparison) },
    observationChanges: compareObservations(baseline.observations, comparison.observations),
  } as const;
}
