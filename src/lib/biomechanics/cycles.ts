import type { BiomechanicsConfig, CycleThresholds } from "./config";
import { quantile } from "./signal";
import type { Rep, Sample } from "./types";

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

/** Maximum or largest signed excursion on a clip interval, in the original trace units and frame.
 * Ties within rounding error use the center sample of the first contiguous plateau. */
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

/** Clip times in ms, positive drop (% standing span) or elevation (°) above neutral. Peaks retain trace units. */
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
