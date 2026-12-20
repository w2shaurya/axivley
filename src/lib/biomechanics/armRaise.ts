import { detectCycles, neutralIndices } from "./cycles";
import { angleABC, joints, trunkAngle, verticalAngle } from "./geometry";
import { peaks, series, summarize } from "./metrics";
import { coverage, quantile } from "./signal";
import type { Context, Measures, Pipeline, Rep, Series, Side, SummaryMetric, TrackingSource } from "./types";

const elevationConvention = "Peak projected elevation from image down. Arm at side is 0° and overhead is 180°.";
const torsoConvention = "Peak projected upper-arm angle from the same-side shoulder-to-hip line. Down along the torso is 0° and overhead along the torso is 180°.";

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
  const trace = series(ctx, side + "ArmElevation", label, "°", raw);
  trace.reducedConfidenceMs = reduced;
  return trace;
}

function torsoRelative(ctx: Context, side: Side) {
  const j = joints[side];
  const raw = ctx.frames.map(frame => {
    const shoulder = frame[j.shoulder], elbow = frame[j.elbow], hip = frame[j.hip];
    return shoulder && elbow && hip ? angleABC(elbow, shoulder, hip, ctx.config.minLengthPx) : null;
  });
  const label = side === "left" ? "Left upper-arm angle from torso" : "Right upper-arm angle from torso";
  return series(ctx, `${side}ArmTorsoRelativeAngle`, label, "°", raw);
}

function difference(reps: Rep[], left: SummaryMetric, right: SummaryMetric, field: "value" | "timestampMs") {
  const values = reps.map(({ repIndex }, i) => {
    const a = left.repValues[i][field], b = right.repValues[i][field];
    return { repIndex, value: a === null || b === null ? null : a - b, timestampMs: null };
  });
  return field === "value"
    ? summarize(reps, values, "peakDifference", "Peak elevation difference", "°", "Left minus right peak elevation.")
    : summarize(reps, values, "peakTimingOffset", "Peak timing offset", "ms", "Left minus right peak time. Positive means left later.");
}

function frontArms(first: Series, second: Series, reps: Rep[]): Measures {
  const left = peaks(first, reps, elevationConvention), right = peaks(second, reps, elevationConvention);
  return {
    reps, series: [first, second], highlights: [],
    summaryMetrics: [left, right, difference(reps, left, right, "value"), difference(reps, left, right, "timestampMs")],
  };
}

function sideArm(ctx: Context, side: Side, arm: Series, reps: Rep[], neutral: number[]): Measures {
  const angles = ctx.frames.map(f => trunkAngle(f, side, ctx.facing, ctx.config.minLengthPx));
  const baseline = quantile(neutral.map(i => angles[i]));
  const change = series(ctx, "trunkChange", "Trunk inclination change", "°",
    angles.map(v => v === null || baseline === null ? null : v - baseline));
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
  if (coverage(raw) < config.minTraceCoverage) return { error: "insufficient_trace" };
  const neutral = neutralIndices(raw, timestampsMs, config.armDeg.returnBand, config);
  const baseline = quantile(neutral.map(i => raw[i]));
  if (baseline === null) return { error: "invalid_baseline" };
  const trace = second ? series(ctx, "meanElevation", "Mean arm elevation from vertical", "°", raw) : first;
  const reps = detectCycles(trace.smoothed, timestampsMs, baseline, config.armDeg, config);
  if (source !== "bilateral") return withTorsoAngles(sideArm(ctx, source, first, reps, neutral), ctx, [source]);
  if (!second) return { error: "insufficient_trace" };
  const result = frontArms(first, second, reps);
  result.series.push(trace);
  return withTorsoAngles(result, ctx, ["left", "right"]);
}
