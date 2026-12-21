import type { Highlight, MovementAnalysisResult, Rep, Series, SummaryMetric } from "@/lib/biomechanics/types";

export type ChartRow = Record<string, number | null> & { timestampMs: number };
export type ChartGroup = { unit: Series["units"]; label: string; series: Series[]; rows: ChartRow[] };

const chartUnits = [["°", "Joint angles (°)"], ["%", "Depth and offsets (%)"], ["pp", "Changes from neutral (pp)"]] as const;

export function buildChartGroups(series: Series[]): ChartGroup[] {
  return chartUnits.flatMap(([unit, label]) => {
    const traces = series.filter((trace) => trace.units === unit && trace.smoothed.some(Number.isFinite));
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

export function clampTimestamp(timestampMs: number, durationMs: number) {
  if (!Number.isFinite(timestampMs) || !Number.isFinite(durationMs) || durationMs <= 0) return null;
  return Math.min(durationMs, Math.max(0, timestampMs));
}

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

export function formatMeasurement(value: number | null | undefined, unit: SummaryMetric["units"]) {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  const places = unit === "ms" ? 0 : 1;
  const rounded = Number(value.toFixed(places)).toFixed(places);
  return `${rounded}${unit === "°" || unit === "%" ? "" : "\u00a0"}${unit}`;
}

export function formatTime(timestampMs: number) {
  return `${(timestampMs / 1000).toFixed(3)}\u00a0s`;
}

export function turningPointLabel(movement: MovementAnalysisResult["movement"]) {
  return movement === "squat" ? "Bottom" : "Peak";
}
