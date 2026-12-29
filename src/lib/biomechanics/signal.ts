/** Provides Axivley's missing-sample handling, robust summaries and smoothing on the clip time grid. */

import { defaultConfig, type BiomechanicsConfig } from "./config";
import type { Sample } from "./types";

/**
 * Interpolate the requested quantile of finite samples in their original units and sign. Return
 * null without observations.
 */
export function quantile(samples: readonly Sample[], fraction = 0.5): Sample {
  const values = samples.filter((x): x is number => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!values.length) return null;
  const position = fraction * (values.length - 1), lo = Math.floor(position);
  return values[lo] + (position - lo) * (values[Math.ceil(position)] - values[lo]);
}

/** Fraction of observed samples on the clip grid, dimensionless in [0, 1]. */
export function coverage(samples: readonly Sample[]): number {
  return samples.length ? samples.filter(x => x !== null).length / samples.length : 0;
}

/** Odd sample count nearest the time target (ms × Hz), rounding equal distances up. */
export function windowLength(fps: number, config: BiomechanicsConfig = defaultConfig): number {
  const target = Math.max(5, config.minWindow, fps * config.smoothingMs / 1000);
  return 2 * Math.floor(target / 2) + 1;
}

/**
 * Fill short interior gaps by elapsed clip milliseconds, preserving the input units and sign.
 * Never interpolate across a cropped landmark.
 */
export function interpolateGaps(raw: readonly Sample[], times: readonly number[], maxGapMs = defaultConfig.maxGapMs,
  hardGaps?: readonly boolean[]) {
  const values = raw.slice();
  let prev = -1;
  raw.forEach((end, i) => {
    if (hardGaps?.[i]) {
      values[i] = null;
      prev = -1;
      return;
    }
    if (end === null) return;
    const start = raw[prev], span = times[i] - times[prev];
    if (prev >= 0 && start !== null && span > 0 && span <= maxGapMs) {
      for (let k = prev + 1; k < i; k++) {
        values[k] = start + (end - start) * (times[k] - times[prev]) / span;
      }
    }
    prev = i;
  });
  return values;
}

/** Compute centered quadratic smoothing weights for an odd window of samples. */
function weights(length: number) {
  const half = (length - 1) / 2;
  const squares = Array.from({ length }, (_, i) => (i - half) ** 2);
  const s2 = squares.reduce((sum, x) => sum + x, 0);
  const s4 = squares.reduce((sum, x) => sum + x * x, 0);
  // Intercept of the least-squares quadratic on a symmetric grid.
  return squares.map(x => (s4 - s2 * x) / (length * s4 - s2 ** 2));
}

/** Centered quadratic smoothing on the clip grid (ms, Hz), retaining input units, axis and sign. */
export function smoothSignal(raw: readonly Sample[], times: readonly number[], fps: number,
  config: BiomechanicsConfig = defaultConfig, hardGaps?: readonly boolean[]): Sample[] {
  const input = interpolateGaps(raw, times, config.maxGapMs, hardGaps);
  const length = windowLength(fps, config);
  if (input.length < length) return input;
  const kernel = weights(length), output = input.slice();
  let start = 0;
  for (let i = 0; i < input.length; i++) {
    if (input[i] === null) start = i + 1;
    if (i - start + 1 < length) continue;
    const left = i - length + 1;
    let sum = 0;
    for (let j = 0; j < length; j++) sum += kernel[j] * (input[left + j] as number);
    output[(left + i) / 2] = sum;
  }
  return output;
}
