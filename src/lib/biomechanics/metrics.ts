/** Builds Axivley's aligned measurement traces and rep summaries from supported samples. */

import { peakIndex } from "./cycles";
import { quantile, smoothSignal } from "./signal";
import type { Context, Rep, RepValue, Sample, Series, SummaryMetric } from "./types";

/** Frame-aligned raw and filtered image-plane %, pp or ° on the clip ms grid, retaining the metric sign. */
export function series(ctx: Context, id: string, label: string, units: Series["units"], raw: Sample[],
  { landmarks = [], range }: { landmarks?: readonly number[]; range?: "unsigned-angle" } = {}): Series {
  const hardGaps = ctx.outOfFrame?.map(indices => landmarks.some(index => indices.has(index)));
  const filtered = smoothSignal(raw, ctx.timestampsMs, ctx.fps, ctx.config, hardGaps);
  return {
    id, label, units, raw, timestampsMs: ctx.timestampsMs, reducedConfidenceMs: [],
    smoothed: range === "unsigned-angle" ? filtered.map(value => value === null ? null : Math.min(180, Math.max(0, value))) : filtered,
  };
}

/**
 * Take the median of available complete-rep values in the original signed units. Mark the summary
 * partial when a complete rep lacks a reading.
 */
export function summarize(reps: Rep[], repValues: RepValue[], id: string, label: string,
  units: SummaryMetric["units"], convention: string): SummaryMetric {
  const complete = repValues.filter((_, i) => reps[i].status === "complete");
  const value = quantile(complete.map(v => v.value));
  const meta = { id, label, units, convention, repValues };
  if (value === null) return { ...meta, status: "unavailable", value };
  const status = complete.some(v => v.value === null) ? "partial" : "available";
  return { ...meta, status, value };
}

/**
 * Find observed extrema in filtered image traces, preserving sign and clip time in milliseconds.
 * An unresolved gap withholds the peak.
 */
export function peaks(trace: Series, reps: Rep[], convention: string, absolute = false): SummaryMetric {
  let start = 0, end = 0;
  const observed = trace.smoothed.map((value, i) => trace.raw[i] === null ? null : value);
  const values = reps.map(({ repIndex, startMs, endMs }) => {
    while (trace.timestampsMs[start] < startMs) start++;
    while (trace.timestampsMs[end + 1] <= endMs) end++;
    // A missing stretch can hide a higher peak or change its time.
    const gap = trace.smoothed.slice(start, end + 1).includes(null);
    const index = gap ? -1 : peakIndex(observed, start, end, absolute);
    return { repIndex, value: trace.smoothed[index] ?? null, timestampMs: trace.timestampsMs[index] ?? null };
  });
  return summarize(reps, values, trace.id, trace.label, trace.units, convention);
}

/** Sample filtered image-plane change (pp, positive toward anatomical left for hips) at observed peak times in clip ms. */
export function sampleAtPeaks(trace: Series, points: RepValue[]): RepValue[] {
  const indices = new Map(trace.timestampsMs.map((time, index) => [time, index]));
  return points.map(({ repIndex, value, timestampMs }) => {
    const index = timestampMs === null ? undefined : indices.get(timestampMs);
    const sample = index === undefined || value === null || trace.raw[index] === null ? null : trace.smoothed[index];
    return Number.isFinite(sample) ? { repIndex, value: sample, timestampMs } : { repIndex, value: null, timestampMs: null };
  });
}
