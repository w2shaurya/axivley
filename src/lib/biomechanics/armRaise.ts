/**
 * Measures Axivley's arm raises in the image plane and builds rep-level elevation and timing
 * summaries.
 */

import { detectCycles, neutralIndices } from "./cycles";
import { armComparisonConvention, armComparisonSupport } from "./arm-comparison";
import { angleABC, joints, trunkAngle, verticalAngle } from "./geometry";
import { peaks, series, summarize } from "./metrics";
import { coverage, quantile } from "./signal";
import type { Context, Measures, Pipeline, Rep, Series, Side, SummaryMetric, TrackingSource } from "./types";

const elevationConvention = "Peak projected elevation from image down. Arm at side is 0° and overhead is 180°.";
const torsoConvention = "Peak projected upper-arm angle from the same-side shoulder-to-hip line. Down along the torso is 0° and overhead along the torso is 180°.";

/**
 * Measure shoulder-to-elbow elevation in degrees from image down. A missing wrist reduces
 * confidence without removing the angle.
 */
function elevation(ctx: Context, side: Side) {
  const j = joints[side], reduced: number[] = [];
  const raw = ctx.frames.map((f, i) => {
    const shoulder = f[j.shoulder], elbow = f[j.elbow];
    if (!shoulder || !elbow) return null;
    const angle = verticalAngle(shoulder, elbow, "down", ctx.config.minLengthPx);
    if (angle !== null && !f[j.wrist]) reduced.push(ctx.timestampsMs[i]);
    return angle;
  });
  const label = side === "left" ? "Left arm elevation from vertical" : "Right arm elevation from vertical";
  const trace = series(ctx, side + "ArmElevation", label, "°", raw,
    { landmarks: [j.shoulder, j.elbow], range: "unsigned-angle" });
  trace.reducedConfidenceMs = reduced;
  return trace;
}

/**
 * Measure unsigned degrees between the upper arm and same-side torso, with zero along the
 * shoulder-to-hip line.
 */
function torsoRelative(ctx: Context, side: Side) {
  const j = joints[side];
  const raw = ctx.frames.map(frame => {
    const shoulder = frame[j.shoulder], elbow = frame[j.elbow], hip = frame[j.hip];
    return shoulder && elbow && hip ? angleABC(elbow, shoulder, hip, ctx.config.minLengthPx) : null;
  });
  const label = side === "left" ? "Left upper-arm angle from torso" : "Right upper-arm angle from torso";
  return series(ctx, `${side}ArmTorsoRelativeAngle`, label, "°", raw,
    { landmarks: [j.shoulder, j.elbow, j.hip], range: "unsigned-angle" });
}

/**
 * Subtract right from left for eligible peaks in degrees or milliseconds. A positive time means
 * the left arm peaked later.
 */
function difference(reps: Rep[], left: SummaryMetric, right: SummaryMetric, field: "value" | "timestampMs", eligible: Set<number>) {
  const values = reps.map(({ repIndex }, i) => {
    const a = left.repValues[i][field], b = right.repValues[i][field];
    return { repIndex, value: !eligible.has(repIndex) || a === null || b === null ? null : a - b, timestampMs: null };
  });
  return field === "value"
    ? summarize(reps, values, "peakDifference", "Peak elevation difference", "°", armComparisonConvention[0])
    : summarize(reps, values, "peakTimingOffset", "Peak timing offset", "ms", armComparisonConvention[1]);
}

function frontArms(first: Series, second: Series, reps: Rep[]): Measures {
  const left = peaks(first, reps, elevationConvention), right = peaks(second, reps, elevationConvention);
  const armComparison = armComparisonSupport(first, second, left, right, reps);
  const eligible = new Set(armComparison.eligibleReps);
  return {
    reps, series: [first, second], highlights: [], armComparison,
    summaryMetrics: [left, right, difference(reps, left, right, "value", eligible),
      difference(reps, left, right, "timestampMs", eligible)],
  };
}

function sideArm(ctx: Context, side: Side, arm: Series, reps: Rep[], neutral: number[]): Measures {
  const angles = ctx.frames.map(f => trunkAngle(f, side, ctx.facing, ctx.config.minLengthPx));
  const baseline = quantile(neutral.map(i => angles[i]));
  const change = series(ctx, "trunkChange", "Trunk inclination change", "°",
    angles.map(v => v === null || baseline === null ? null : v - baseline),
    { landmarks: [joints[side].hip, joints[side].shoulder] });
  return {
    reps, series: [arm, change], highlights: [],
    summaryMetrics: [
      peaks(arm, reps, elevationConvention),
      { ...peaks(change, reps, "Largest change from neutral inclination. Forward is positive.", true),
        label: "Largest trunk change from neutral" },
    ],
  };
}

function withTorsoAngles(result: Measures, ctx: Context, sides: readonly Side[]): Measures {
  for (const side of sides) {
    const trace = torsoRelative(ctx, side);
    result.series.push(trace);
    result.summaryMetrics.push(peaks(trace, result.reps, torsoConvention));
  }
  return result;
}

/** Prefer the bilateral mean when supported. A fallback must follow one arm throughout the clip. */
function frontCountingTrace(ctx: Context, mean: Series, left: Series, right: Series) {
  const sufficient = coverage(mean.raw) >= ctx.config.minTraceCoverage;
  const cropped = (trace: Series, side: Side) => ctx.outOfFrame?.some((indices, i) => trace.raw[i] === null &&
    (indices.has(joints[side].shoulder) || indices.has(joints[side].elbow)));
  const hardGap = cropped(left, "left") || cropped(right, "right");
  if (sufficient && !hardGap) return mean;
  const usable = ([["left", left], ["right", right]] as const)
    .map(([side, trace]) => ({ trace, coverage: coverage(trace.raw), cropped: Boolean(cropped(trace, side)) }))
    .filter(candidate => candidate.coverage >= ctx.config.minTraceCoverage && (!sufficient || !candidate.cropped));
  usable.sort((a, b) => Number(a.cropped) - Number(b.cropped) || b.coverage - a.coverage);
  return usable[0]?.trace ?? mean;
}

/** Projected arm angles in unsigned degrees from image down and the shoulder-to-hip line.
 * Trunk change is forward positive and event times are clip ms. */
export function armRaise(ctx: Context, source: TrackingSource): Pipeline {
  const { config, timestampsMs } = ctx;
  const first = elevation(ctx, source === "bilateral" ? "left" : source);
  const second = source === "bilateral" ? elevation(ctx, "right") : null;
  const raw = second ? first.raw.map((a, i) => {
    const b = second.raw[i];
    return a === null || b === null ? null : (a + b) / 2;
  }) : first.raw;
  const mean = second ? series(ctx, "meanElevation", "Mean arm elevation from vertical", "°", raw,
    { landmarks: [joints.left.shoulder, joints.left.elbow, joints.right.shoulder, joints.right.elbow], range: "unsigned-angle" }) : first;
  const trace = second ? frontCountingTrace(ctx, mean, first, second) : first;
  if (coverage(trace.raw) < config.minTraceCoverage) return { error: "insufficient_trace" };
  const neutral = neutralIndices(trace.raw, timestampsMs, config.armDeg.returnBand, config);
  const baseline = quantile(neutral.map(i => trace.raw[i]));
  if (baseline === null) return { error: "invalid_baseline" };
  const reps = detectCycles(trace.smoothed, timestampsMs, baseline, config.armDeg, config, trace.raw);
  if (source !== "bilateral") return withTorsoAngles(sideArm(ctx, source, first, reps, neutral), ctx, [source]);
  if (!second) return { error: "insufficient_trace" };
  const result = frontArms(first, second, reps);
  if (trace === mean) result.series.push(mean);
  else {
    result.trackingSource = trace === first ? "left" : "right";
    result.limitations = ["Rep count uses one arm with sufficient tracking."];
  }
  return withTorsoAngles(result, ctx, ["left", "right"]);
}
