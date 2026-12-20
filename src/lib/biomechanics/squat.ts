import type { PoseFrame } from "@/lib/pose/types";
import { detectCycles, neutralIndices, peakIndex } from "./cycles";
import { angleABC, joints, midpoint, trunkAngle } from "./geometry";
import { peaks, series, summarize } from "./metrics";
import { coverage, interpolateGaps, quantile } from "./signal";
import type { Context, Highlight, MeasurementError, Measures, Pipeline, PixelFrame, Rep, Sample, Series, Side, SummaryMetric, TrackingSource } from "./types";
import { selectSide } from "./viewCheck";

function joint(frame: PixelFrame, source: TrackingSource, name: "hip" | "ankle") {
  if (source !== "bilateral") return frame[joints[source][name]];
  return midpoint(frame[joints.left[name]], frame[joints.right[name]]);
}

function reliablePair(ctx: Context, source: TrackingSource) {
  const paired = ctx.frames.map(f => joint(f, source, "hip") && joint(f, source, "ankle") ? 1 : null);
  return coverage(paired) >= ctx.config.minTraceCoverage &&
    !interpolateGaps(paired, ctx.timestampsMs, ctx.config.maxGapMs).includes(null);
}

/** Fixed counting reference for an uncertain view, using unsigned hip/ankle visibility and paired coverage. */
export function countingSource(ctx: Context, frames: PoseFrame[]): TrackingSource {
  if (reliablePair(ctx, "bilateral")) return "bilateral";
  const preferred = selectSide(frames, ctx.config.minVisibility, "leg");
  const left = reliablePair(ctx, "left"), right = reliablePair(ctx, "right");
  if (left !== right) return left ? "left" : "right";
  return preferred === "none" ? "bilateral" : preferred;
}

type DropTrace = { drop: Series; reps: Rep[]; neutral: number[] };

function dropTrace(ctx: Context, source: TrackingSource): DropTrace | MeasurementError {
  const { frames, config, timestampsMs } = ctx;
  const hips = frames.map(f => joint(f, source, "hip")?.y ?? null);
  const spans = frames.map((f, i) => {
    const ankle = joint(f, source, "ankle"), y = hips[i];
    return ankle && y !== null ? ankle.y - y : null;
  });
  if (coverage(hips) < config.minTraceCoverage) return { error: "insufficient_trace" };
  const scale = quantile(spans);
  if (scale === null || scale < config.minLengthPx) return { error: "invalid_baseline" };
  const neutral = neutralIndices(hips, timestampsMs, scale * config.squatPct.returnBand / 100, config);
  const baseline = quantile(neutral.map(i => hips[i])), height = quantile(neutral.map(i => spans[i]));
  if (baseline === null || height === null || height < config.minLengthPx) return { error: "invalid_baseline" };
  const raw = hips.map(y => y === null ? null : 100 * (y - baseline) / height);
  const drop = series(ctx, "hipDrop", "Hip drop", "%", raw);
  const reps = detectCycles(drop.smoothed, timestampsMs, 0, config.squatPct, config);
  return { drop, reps, neutral };
}

function hipDifference(f: PixelFrame, dimension: "width" | "horizontal"): Sample {
  const left = f[joints.left.hip], right = f[joints.right.hip];
  if (!left || !right) return null;
  const dx = left.x - right.x;
  return dimension === "width" ? Math.hypot(dx, left.y - right.y) : dx;
}

function kneeOffset(f: PixelFrame, side: Side, width: number) {
  const hip = joint(f, "bilateral", "hip"), knee = f[joints[side].knee], ankle = f[joints[side].ankle];
  if (!hip || !knee || !ankle || hip.x === ankle.x) return null;
  return 100 * (knee.x - ankle.x) * Math.sign(hip.x - ankle.x) / width;
}

function loadedKnee(ctx: Context, trace: Series, drop: Series, reps: Rep[]) {
  const { kneeOffsetMinHipDropPct, medialHighlightPct } = ctx.config;
  const eligible = drop.smoothed.map(value => value !== null && value >= kneeOffsetMinHipDropPct);
  const loaded = trace.smoothed.map((value, i) => eligible[i] ? value : null);
  const highlights: Highlight[] = [];
  let start = 0, end = 0;
  const values = reps.map(({ repIndex, startMs, endMs, status }) => {
    while (trace.timestampsMs[start] < startMs) start++;
    while (trace.timestampsMs[end + 1] <= endMs) end++;
    for (let i = start; i <= end; i++) {
      if (eligible[i] && loaded[i] === null) return { repIndex, value: null, timestampMs: null };
    }
    const peak = peakIndex(loaded, start, end);
    if (status === "complete") {
      for (let i = start; i <= end; i++) {
        const value = loaded[i];
        if (value !== null && value > medialHighlightPct) {
          highlights.push({ seriesId: trace.id, frameIndex: ctx.frameIndices[i], timestampMs: trace.timestampsMs[i], value });
        }
      }
    }
    return { repIndex, value: loaded[peak] ?? null, timestampMs: trace.timestampsMs[peak] ?? null };
  });
  const convention = `Peak offset from ankle at ≥ ${kneeOffsetMinHipDropPct}% hip drop, in % of baseline pelvic width. Medial is positive.`;
  return { metric: summarize(reps, values, trace.id, trace.label, trace.units, convention), highlights };
}

function frontSquat(ctx: Context, drop: Series, reps: Rep[], neutral: number[]): Pipeline {
  const width = quantile(neutral.map(i => hipDifference(ctx.frames[i], "width")));
  const diff = quantile(neutral.map(i => hipDifference(ctx.frames[i], "horizontal")));
  if (width === null || diff === null || Math.abs(diff) < ctx.config.minLengthPx) return { error: "invalid_baseline" };
  const leftSign = Math.sign(diff);
  const knees = (["left", "right"] as const).map(side =>
    series(ctx, side + "KneeOffset", side === "left" ? "Left knee offset" : "Right knee offset", "%",
      ctx.frames.map(f => kneeOffset(f, side, width))));
  const shift = series(ctx, "hipDisplacement", "Lateral hip displacement", "%", ctx.frames.map(f => {
    const hip = joint(f, "bilateral", "hip"), ankle = joint(f, "bilateral", "ankle");
    return hip && ankle ? 100 * (hip.x - ankle.x) * leftSign / width : null;
  }));
  const loaded = knees.map(trace => loadedKnee(ctx, trace, drop, reps));
  return {
    reps, highlights: loaded.flatMap(knee => knee.highlights), series: [drop, ...knees, shift],
    summaryMetrics: [
      ...loaded.map(knee => knee.metric),
      peaks(shift, reps, "Largest displacement from ankle midpoint in % of baseline pelvic width. Left is positive.", true),
    ],
  };
}

function depthSpread(depth: SummaryMetric, reps: Rep[], mode: "range" | "sd"): SummaryMetric {
  const values = depth.repValues.flatMap(({ value }, i) =>
    value !== null && reps[i].status === "complete" ? [value] : []);
  const meta = {
    id: mode === "range" ? "depthRange" : "depthSD",
    label: mode === "range" ? "Depth range" : "Depth standard deviation",
    convention: "Spread of peak hip drops across complete reps in percentage points.",
    repValues: depth.repValues, units: "pp" as const,
  };
  if (values.length < 2) return { ...meta, status: "unavailable", value: null };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / values.length;
  const value = mode === "range" ? Math.max(...values) - Math.min(...values) : Math.sqrt(variance);
  return { ...meta, status: "available", value };
}

function sideSquat(ctx: Context, drop: Series, reps: Rep[], side: Side): Measures {
  const j = joints[side], min = ctx.config.minLengthPx;
  const knee = series(ctx, "kneeFlexion", "Projected knee flexion", "°", ctx.frames.map(f => {
    const hip = f[j.hip], knee = f[j.knee], ankle = f[j.ankle];
    const angle = hip && knee && ankle ? angleABC(hip, knee, ankle, min) : null;
    return angle === null ? null : 180 - angle;
  }));
  const trunk = series(ctx, "trunkInclination", "Trunk inclination", "°",
    ctx.frames.map(f => trunkAngle(f, side, ctx.facing, min)));
  const depth = peaks(drop, reps, "Peak downward hip motion in % of standing hip-to-ankle span.");
  return {
    reps, highlights: [], series: [drop, knee, trunk],
    summaryMetrics: [
      peaks(knee, reps, "Peak projected flexion in degrees. A straight leg is 0°."),
      peaks(trunk, reps, "Largest inclination from image vertical. Forward is positive.", true),
      depth, depthSpread(depth, reps, "range"), depthSpread(depth, reps, "sd"),
    ],
  };
}

/** Hip drop is positive down in % of standing span. Angles use image pixels, forward and flexion positive in °. */
export function squat(ctx: Context, source: TrackingSource, mode: "measure" | "count"): Pipeline {
  const trace = dropTrace(ctx, source);
  if ("error" in trace) return trace;
  const { drop, reps, neutral } = trace;
  if (mode === "count") return {
    reps: reps.map(rep => ({ ...rep, peakValue: null })), highlights: [], series: [], summaryMetrics: [],
  };
  return source === "bilateral" ? frontSquat(ctx, drop, reps, neutral) : sideSquat(ctx, drop, reps, source);
}
