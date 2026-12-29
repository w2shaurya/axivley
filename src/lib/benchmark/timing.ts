/** Matches Axivley's predicted repetitions to manual intervals and scores timing and overlap. */

import { quantile } from "@/lib/biomechanics/signal";
import { events, type RepTiming } from "./manifest";

type Match = { predictedIndex: number; expectedIndex: number };
type Score = { pairs: number; cost: number; move: "match" | "skip_prediction" | "skip_reference" };

function better(a: Score, b: Score) {
  return a.pairs > b.pairs || (a.pairs === b.pairs && a.cost < b.cost);
}

/**
 * Match overlapping intervals in order, maximizing pair count before minimizing total
 * turning-point error in milliseconds. Touching endpoints alone do not overlap.
 */
export function matchReps(predicted: readonly RepTiming[], expected: readonly RepTiming[]): Match[] {
  const m = predicted.length, n = expected.length;
  const empty: Score = { pairs: 0, cost: 0, move: "skip_reference" };
  const scores = Array.from({ length: m + 1 }, () => Array<Score>(n + 1).fill(empty));
  for (let p = m - 1; p >= 0; p--) {
    for (let e = n - 1; e >= 0; e--) {
      const a = predicted[p], b = expected[e];
      const skipReference: Score = { ...scores[p][e + 1], move: "skip_reference" };
      const skipPrediction: Score = { ...scores[p + 1][e], move: "skip_prediction" };
      let next = better(skipPrediction, skipReference) ? skipPrediction : skipReference;
      if (Math.max(a.startMs, b.startMs) < Math.min(a.endMs, b.endMs)) {
        const previous = scores[p + 1][e + 1];
        const match: Score = {
          pairs: previous.pairs + 1, cost: previous.cost + Math.abs(a.peakOrBottomMs - b.peakOrBottomMs), move: "match",
        };
        if (!better(next, match)) next = match;
      }
      scores[p][e] = next;
    }
  }
  const matches: Match[] = [];
  let p = 0, e = 0;
  while (p < m && e < n) {
    const { move } = scores[p][e];
    if (move === "match") matches.push({ predictedIndex: p, expectedIndex: e });
    if (move !== "skip_reference") p++;
    if (move !== "skip_prediction") e++;
  }
  return matches;
}

type Event = (typeof events)[number];
type EventError = { errorMs: number; errorFrames: number };
export const weakTemporalIouThreshold = 0.5;
export type TimingPair = Match & { errors: Record<Event, EventError>; temporalIou: number; weakOverlap: boolean };
export type ErrorStats = { mae: number | null; medianAbsoluteError: number | null; maxAbsoluteError: number | null };

function stats(values: number[]): ErrorStats {
  const absolute = values.map(Math.abs);
  return {
    mae: absolute.length ? absolute.reduce((sum, value) => sum + value, 0) / absolute.length : null,
    medianAbsoluteError: quantile(absolute),
    maxAbsoluteError: absolute.reduce<number | null>((max, value) => max === null ? value : Math.max(max, value), null),
  };
}

/**
 * Report absolute start, turn and end errors in milliseconds and approximate sampled frames. Empty
 * sets yield null statistics.
 */
export function summarizeTiming(pairs: readonly TimingPair[]) {
  const summarizeEvent = (event: Event) => ({
    ms: stats(pairs.map(pair => pair.errors[event].errorMs)),
    approximateFrames: stats(pairs.map(pair => pair.errors[event].errorFrames)),
  });
  return { startMs: summarizeEvent("startMs"), peakOrBottomMs: summarizeEvent("peakOrBottomMs"), endMs: summarizeEvent("endMs") };
}

/**
 * Summarize signed errors in milliseconds. Positive means the prediction was later than the
 * reference.
 */
export function summarizeSignedTiming(pairs: readonly TimingPair[]) {
  const summarizeEvent = (event: Event) => {
    const errors = pairs.map(pair => pair.errors[event].errorMs);
    return { mean: errors.length ? errors.reduce((sum, error) => sum + error, 0) / errors.length : null,
      median: quantile(errors) };
  };
  return { startMs: summarizeEvent("startMs"), peakOrBottomMs: summarizeEvent("peakOrBottomMs"), endMs: summarizeEvent("endMs") };
}

/**
 * Summarize temporal intersection over union and count weak matches. Without pairs, overlap
 * statistics are null.
 */
export function summarizeOverlap(pairs: readonly TimingPair[]) {
  const values = pairs.map(pair => pair.temporalIou);
  return {
    matchedPairs: values.length,
    weakMatches: pairs.filter(pair => pair.weakOverlap).length,
    mean: values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null,
    median: quantile(values),
    minimum: values.length ? values.reduce((min, value) => Math.min(min, value), 1) : null,
  };
}

function timingResult(pairs: TimingPair[], predictedReps: number, referenceReps: number) {
  return {
    pairs, predictedReps, referenceReps,
    unmatchedPredicted: predictedReps - pairs.length, unmatchedExpected: referenceReps - pairs.length,
    events: summarizeTiming(pairs), overlap: summarizeOverlap(pairs),
  };
}

/**
 * Compute prediction minus reference in milliseconds and approximate frames. Flag overlap below
 * the IoU threshold and retain unmatched counts.
 */
export function scoreTiming(predicted: readonly RepTiming[], expected: readonly RepTiming[], sampleFps: number) {
  const pairs = matchReps(predicted, expected).map((match): TimingPair => {
    const a = predicted[match.predictedIndex], b = expected[match.expectedIndex];
    const overlap = Math.min(a.endMs, b.endMs) - Math.max(a.startMs, b.startMs);
    const union = Math.max(a.endMs, b.endMs) - Math.min(a.startMs, b.startMs);
    const temporalIou = overlap / union;
    const error = (event: Event) => {
      const errorMs = a[event] - b[event];
      return { errorMs, errorFrames: errorMs * sampleFps / 1000 };
    };
    return {
      ...match, temporalIou, weakOverlap: temporalIou < weakTemporalIouThreshold,
      errors: { startMs: error("startMs"), peakOrBottomMs: error("peakOrBottomMs"), endMs: error("endMs") },
    };
  });
  return timingResult(pairs, predicted.length, expected.length);
}

/** Keep all reference reps unmatched when no predicted timings are available. */
export function scoreUnavailableTiming(expected: readonly RepTiming[]) {
  return timingResult([], 0, expected.length);
}
