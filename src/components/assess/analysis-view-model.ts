/** Aligns Axivley's chart data, repetition rows and evidence with the replay timeline. */

import type { Highlight, MovementAnalysisResult, Rep, Series } from "@/lib/biomechanics/types";

export type ChartRow = Record<string, number | null> & { timestampMs: number };
export type ChartGroup = { unit: Series["units"]; label: string; series: Series[]; rows: ChartRow[] };

const chartUnits = [["°", "Joint angles (°)"], ["%", "Depth and offsets (%)"], ["pp", "Changes from standing (pp)"]] as const;

/**
 * Group usable traces by unit and align them by clip milliseconds. Keep gaps visible even when a
 * filtered value exists without a raw sample.
 */
export function buildChartGroups(series: Series[]): ChartGroup[] {
  return chartUnits.flatMap(([unit, label]) => {
    const traces = series.filter((trace) => trace.units === unit && trace.smoothed.some(Number.isFinite))
      .map(trace => ({ ...trace, label: trace.label.replace("from neutral", "from standing").replace("Hip excursion", "Hip change") }));
    if (!traces.length) return [];

    const rowsByTime = new Map<number, ChartRow>();
    for (const trace of traces) {
      trace.timestampsMs.forEach((timestampMs, index) => {
        const row = rowsByTime.get(timestampMs) ?? { timestampMs };
        row[`${trace.id}-raw`] = trace.raw[index] ?? null;
        row[`${trace.id}-smoothed`] = trace.raw[index] == null ? null : trace.smoothed[index] ?? null;
        rowsByTime.set(timestampMs, row);
      });
    }
    const rows = Array.from(rowsByTime.values()).sort((a, b) => a.timestampMs - b.timestampMs);
    for (const row of rows) {
      for (const { id } of traces) {
        row[`${id}-raw`] ??= null;
        row[`${id}-smoothed`] ??= null;
      }
    }
    return [{ unit, label, series: traces, rows }];
  });
}

/** Bound a seek to the clip in milliseconds. Reject non-finite inputs and nonpositive durations. */
export function clampTimestamp(timestampMs: number, durationMs: number) {
  if (!Number.isFinite(timestampMs) || !Number.isFinite(durationMs) || durationMs <= 0) return null;
  return Math.min(durationMs, Math.max(0, timestampMs));
}

/**
 * Find the closest row in time order, preferring the earlier sample at a midpoint. Empty input
 * yields undefined.
 */
export function nearestChartRow(rows: readonly ChartRow[], timestampMs: number) {
  let low = 0;
  let high = rows.length - 1;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (rows[middle].timestampMs < timestampMs) low = middle + 1;
    else high = middle;
  }
  const before = rows[low - 1];
  const after = rows[low];
  return before && timestampMs - before.timestampMs <= after.timestampMs - timestampMs ? before : after;
}

/**
 * Find the rep containing the current millisecond, including both endpoints. Return null between
 * reps.
 */
export function activeRepIndex(reps: readonly Rep[], timestampMs: number) {
  let low = 0;
  let high = reps.length - 1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    const rep = reps[middle];
    if (timestampMs < rep.startMs) high = middle - 1;
    else if (timestampMs > rep.endMs) low = middle + 1;
    else return rep.repIndex;
  }
  return null;
}

export type ReviewInterval = Pick<Highlight, "seriesId" | "frameIndex"> & { startMs: number; endMs: number };

/**
 * Merge consecutive frame indices within each series and order the resulting intervals by start
 * time.
 */
export function groupReviewHighlights(highlights: Highlight[]): ReviewInterval[] {
  const intervals: ReviewInterval[] = [];
  const lastBySeries = new Map<string, { frameIndex: number; interval: ReviewInterval }>();
  for (const { seriesId, frameIndex, timestampMs } of highlights) {
    const previous = lastBySeries.get(seriesId);
    if (previous && frameIndex === previous.frameIndex + 1) {
      previous.frameIndex = frameIndex;
      previous.interval.endMs = timestampMs;
      continue;
    }
    const interval = { seriesId, frameIndex, startMs: timestampMs, endMs: timestampMs };
    intervals.push(interval);
    lastBySeries.set(seriesId, { frameIndex, interval });
  }
  return intervals.sort((a, b) => a.startMs - b.startMs);
}

export { formatMeasurement, formatTime } from "@/lib/format/numbers";

/** Name the turning point consistently across charts, rep controls and reports. */
export function turningPointLabel(movement: MovementAnalysisResult["movement"]) {
  return movement === "squat" ? "Bottom" : "Peak";
}

/**
 * Show triggered positional peaks in percent and available same-frame changes in percentage
 * points. Include the independent hip excursion on the change axis.
 */
export function chartEvents(front: import("@/lib/assessment/types").FrontSquatReview, unit: Series["units"]) {
  const events = [];
  for (const [name, review] of [["Left knee", front.knees.left], ["Right knee", front.knees.right], ["Hip", front.hip]] as const) {
    const peak = review.trigger;
    if (!peak) continue;
    if (unit === "%") events.push({ ...peak, label: name + " review peak" });
    if (unit === "pp" && peak.change.status === "available") events.push({ ...peak, label: name + " change at review peak" });
  }
  if (unit === "pp" && front.hip.maxExcursion) events.push({ ...front.hip.maxExcursion, label: "Largest hip excursion" });
  return events;
}
