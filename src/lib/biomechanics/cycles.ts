/** Finds Axivley's repetition intervals and refines complete squat timing on the sampled clip grid. */

import type { BiomechanicsConfig, CycleThresholds } from "./config";
import { quantile } from "./signal";
import type { Rep, Sample, Series } from "./types";

/** Indices of low neutral values on the ms clip grid, in image y px (+down) or elevation ° (+up). */
export function neutralIndices(values: Sample[], times: number[], tolerance: number, config: BiomechanicsConfig) {
  const low = quantile(values, config.baselineQuantile);
  if (low === null) return [];
  const observed = values.flatMap((v, i) => v === null ? [] : [{ v, i }]);
  const initial = observed.filter(({ i }) => times[i] - times[0] < config.baselineMs);
  const first = initial.map(({ v }) => v);
  const stable = first.length >= 2 && Math.max(...first) - Math.min(...first) <= tolerance &&
    Math.max(...first) <= low + tolerance;
  return (stable ? initial : observed.filter(({ v }) => v <= low)).map(({ i }) => i);
}

/**
 * Find the maximum or largest-magnitude excursion in the original trace units. For ties within
 * rounding error, use the earlier middle sample of the first plateau. Return -1 for an empty
 * interval.
 */
export function peakIndex(values: Sample[], start: number, end: number, absolute = false): number {
  let best = -Infinity, first = -1, last = -1;
  for (let i = start; i <= end; i++) {
    const value = values[i];
    if (value === null) continue;
    const score = absolute ? Math.abs(value) : value;
    if (score > best + 1e-9) {
      best = score;
      first = last = i;
    } else if (Math.abs(score - best) <= 1e-9 && i === last + 1) last = i;
  }
  return first < 0 ? -1 : Math.floor((first + last) / 2);
}

type State = { phase: "waiting" } | { phase: "ready" | "active"; start: number };

/**
 * Detect cycles on the clip millisecond grid using positive hip drop in percent of standing span
 * or elevation in degrees above neutral. Only an observed return completes a rep.
 */
export function detectCycles(values: Sample[], times: number[], baseline: number,
  thresholds: CycleThresholds, config: BiomechanicsConfig, raw: readonly Sample[] = values): Rep[] {
  const reps: Rep[] = [];
  let state: State = { phase: "waiting" };
  let nextStart = -Infinity;
  const observed = values.map((value, i) => raw[i] === null ? null : value);
  for (let i = 0; i <= values.length; i++) {
    const value = values[i] ?? null;
    const returned = value !== null && raw[i] !== null && value - baseline <= thresholds.returnBand;
    if (state.phase === "active" && (returned || value === null)) {
      const end = returned ? i : i - 1;
      let start = state.start;
      while (start <= end && raw[start] === null) start++;
      const startMs = times[start], endMs = times[end], durationMs = endMs - startMs;
      const peak = durationMs >= config.minDurationMs ? peakIndex(observed, start, end) : -1;
      if (peak >= 0) {
        reps.push({
          repIndex: reps.length + 1, startMs, peakOrBottomMs: times[peak], endMs, durationMs,
          peakValue: values[peak], status: returned ? "complete" : "partial",
        });
        nextStart = endMs + config.debounceMs;
      }
      state = { phase: "waiting" };
    }
    if (value === null) state = { phase: "waiting" };
    else if (returned) state = { phase: "ready", start: i + 1 };
    else if (state.phase === "ready" && value - baseline >= thresholds.entry) {
      state = times[state.start] >= nextStart ? { phase: "active", start: state.start } : { phase: "waiting" };
    }
  }
  return reps;
}

// A three-sample centered slope distinguishes settling from a single flat sample.
const settledRate = 2; // percentage points per second
const neutralTolerance = 0.5; // percentage points

/**
 * Search toward standing from a confirmed boundary while respecting the neighboring rep and gaps
 * in the hip-drop trace.
 */
function squatBoundary(drop: Series, anchor: number, limit: number, step: -1 | 1, config: BiomechanicsConfig) {
  const { raw, smoothed, timestampsMs: times } = drop;
  const initial = smoothed[anchor];
  if (initial === null || raw[anchor] === null) return anchor;
  for (let i = anchor + step; step * (limit - i) >= 0; i += step) {
    const value = smoothed[i];
    const gap = Math.abs(times[i] - times[i - step]);
    if (raw[i] === null || value === null || gap > config.maxGapMs || value > config.squatPct.returnBand) break;
    if (Math.abs(i - anchor) < 3) continue;
    const center = i - step, inner = i - 2 * step;
    const samples = [smoothed[inner]!, smoothed[center]!, value];
    const rate = 1000 * (samples[0] - value) / Math.abs(times[inner] - times[i]);
    if (rate > settledRate) continue;
    // Stop at the first slowdown, even if it belongs to preparation or a reversal.
    const level = quantile(samples)!;
    if (rate < -settledRate || Math.abs(level) > config.squatPct.returnBand / 2 ||
      Math.max(...samples) - Math.min(...samples) > neutralTolerance) break;
    const noise = quantile(samples.map(sample => Math.abs(sample - level)))!;
    if (Math.abs(i - anchor) >= 4 && initial - samples[1] >= Math.max(neutralTolerance, 3 * noise)) {
      return center;
    }
    break;
  }
  return anchor;
}

/** Expand confirmed complete squat intervals on the clip's ms grid. Filtered hip drop is
 * positive down in % of standing hip-to-ankle span. Preserve the original bottom and status. */
export function refineSquatBoundaries(reps: readonly Rep[], drop: Series, config: BiomechanicsConfig): Rep[] {
  const times = drop.timestampsMs;
  const indices = new Map(times.map((time, index) => [time, index]));
  const refined = reps.map((rep, i) => {
    if (rep.status !== "complete") return rep;
    const start = indices.get(rep.startMs)!, end = indices.get(rep.endMs)!;
    const left = i ? indices.get(reps[i - 1].endMs)! + 1 : 0;
    const right = i + 1 < reps.length ? indices.get(reps[i + 1].startMs)! - 1 : times.length - 1;
    const startMs = times[squatBoundary(drop, start, left, -1, config)];
    const endMs = times[squatBoundary(drop, end, right, 1, config)];
    return { ...rep, startMs, endMs, durationMs: endMs - startMs };
  });
  for (let i = 1; i < refined.length; i++) {
    if (refined[i - 1].endMs < refined[i].startMs) continue;
    // Neither neighbor can claim a shared sample without a distinct neutral interval.
    refined[i - 1].endMs = reps[i - 1].endMs;
    refined[i - 1].durationMs = refined[i - 1].endMs - refined[i - 1].startMs;
    refined[i].startMs = reps[i].startMs;
    refined[i].durationMs = refined[i].endMs - refined[i].startMs;
  }
  return refined;
}
