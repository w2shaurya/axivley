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

function neutralMedian(raw: Sample[], neutral: number[]): Sample {
  const observed = neutral.map(i => raw[i]).filter(Number.isFinite);
  return observed.length >= 2 ? quantile(observed) : null;
}

function changeFromNeutral(ctx: Context, offset: Series, baseline: Sample, id: string, label: string): Series {
  // Center before filtering so both traces share the observed zero and a constant offset stays zero.
  return series(ctx, id, label, "pp", offset.raw.map(value =>
    baseline === null || value === null ? null : value - baseline));
}

function eligibleKneePeaks(ctx: Context, offset: Series, eligible: boolean[], reps: Rep[]) {
  const phase = offset.smoothed.map((value, i) => eligible[i] ? value : null);
  const highlights: Highlight[] = [];
  let start = 0, end = 0;
  const peaks = reps.map(({ startMs, endMs, status }) => {
    while (ctx.timestampsMs[start] < startMs) start++;
    while (ctx.timestampsMs[end + 1] <= endMs) end++;
    for (let i = start; i <= end; i++) {
      if (eligible[i] && phase[i] === null) return -1;
    }
    if (status === "complete") {
      for (let i = start; i <= end; i++) {
        const value = phase[i];
        if (value !== null && value > ctx.config.medialHighlightPct) {
          highlights.push({ seriesId: offset.id, frameIndex: ctx.frameIndices[i], timestampMs: ctx.timestampsMs[i], value });
        }
      }
    }
    return peakIndex(phase, start, end);
  });
  return { peaks, highlights };
}

function kneeMeasurements(ctx: Context, side: Side, width: number, medialSign: number,
  eligible: boolean[], { reps, neutral }: DropTrace) {
  const name = side === "left" ? "Left knee" : "Right knee";
  const offset = series(ctx, `${side}KneeOffset`, `${name} offset`, "%", ctx.frames.map(f => {
    const hip = joint(f, "bilateral", "hip"), knee = f[joints[side].knee], ankle = f[joints[side].ankle];
    return hip && knee && ankle ? 100 * (knee.x - ankle.x) * medialSign / width : null;
  }));
  const change = changeFromNeutral(ctx, offset, neutralMedian(offset.raw, neutral),
    `${side}KneeInwardChange`, `${name} change from neutral`);
  const { peaks, highlights } = eligibleKneePeaks(ctx, offset, eligible, reps);
  const summarizePeaks = (trace: Series, convention: string) => summarize(reps, peaks.map((peak, i) => {
    const value = trace.smoothed[peak] ?? null;
    return { repIndex: reps[i].repIndex, value, timestampMs: value === null ? null : ctx.timestampsMs[peak] };
  }), trace.id, trace.label, trace.units, convention);
  const window = `at ≥ ${ctx.config.kneeOffsetMinHipDropPct}% filtered hip drop`;
  // Centering preserves the ordering of samples, so both measurements use the same peak frame.
  return { offset, change, highlights,
    offsetMetric: summarizePeaks(offset, `Peak offset from the ankle ${window}, in % of neutral pelvic width. The neutral hip axis fixes the medial-positive direction.`),
    changeMetric: summarizePeaks(change, `Peak change from neutral ${window}, in percentage points. Positive is more medial.`),
  };
}

function hipMeasurements(ctx: Context, width: number, leftSign: number, { reps, neutral }: DropTrace) {
  const offset = series(ctx, "hipDisplacement", "Hip offset from ankles", "%", ctx.frames.map(f => {
    const hip = joint(f, "bilateral", "hip"), ankle = joint(f, "bilateral", "ankle");
    return hip && ankle ? 100 * (hip.x - ankle.x) * leftSign / width : null;
  }));
  const value = neutralMedian(offset.raw, neutral);
  const alignment = {
    id: "hipNeutralAlignment", label: "Neutral hip alignment", units: "%" as const,
    convention: "Neutral hip midpoint offset from the ankle midpoint in % of neutral pelvic width. Left is positive.",
    repValues: reps.map(({ repIndex }) => ({ repIndex, value, timestampMs: null })),
  };
  const alignmentMetric: SummaryMetric = value === null
    ? { ...alignment, status: "unavailable", value }
    : { ...alignment, status: "available", value };
  const excursion = changeFromNeutral(ctx, offset, value, "hipLateralExcursion", "Hip excursion from neutral");
  return {
    offset, excursion, alignmentMetric,
    offsetMetric: peaks(offset, reps, "Largest displacement from ankle midpoint in % of baseline pelvic width. Left is positive.", true),
    excursionMetric: peaks(excursion, reps, "Largest signed change from neutral alignment in percentage points. Left is positive.", true),
  };
}

function frontSquat(ctx: Context, trace: DropTrace): Pipeline {
  const { drop, reps, neutral } = trace;
  const width = quantile(neutral.map(i => hipDifference(ctx.frames[i], "width")));
  const diff = quantile(neutral.map(i => hipDifference(ctx.frames[i], "horizontal")));
  const min = ctx.config.minLengthPx;
  if (width === null || !Number.isFinite(width) || width < min ||
    diff === null || !Number.isFinite(diff) || Math.abs(diff) < min) return { error: "invalid_baseline" };
  const leftSign = Math.sign(diff);
  const eligible = drop.smoothed.map(value => value !== null && value >= ctx.config.kneeOffsetMinHipDropPct);
  const left = kneeMeasurements(ctx, "left", width, -leftSign, eligible, trace);
  const right = kneeMeasurements(ctx, "right", width, leftSign, eligible, trace);
  const hip = hipMeasurements(ctx, width, leftSign, trace);
  return {
    reps, highlights: [...left.highlights, ...right.highlights],
    series: [drop, left.offset, right.offset, hip.offset, left.change, right.change, hip.excursion],
    summaryMetrics: [left.offsetMetric, right.offsetMetric, hip.offsetMetric, left.changeMetric, right.changeMetric,
      hip.alignmentMetric, hip.excursionMetric],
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
      { ...peaks(trunk, reps, "Largest inclination from image vertical. Forward is positive.", true),
        label: "Largest trunk angle" },
      depth, depthSpread(depth, reps, "range"), depthSpread(depth, reps, "sd"),
    ],
  };
}

/** Image-plane squat measures. Hip drop is positive down in % of standing span, flexion and forward lean are
 * positive in °, and frontal offsets use % of neutral pelvic width. Neutral-relative changes use pp.
 * Medial knee offset and anatomical-left hip offset are positive. */
export function squat(ctx: Context, source: TrackingSource, mode: "measure" | "count"): Pipeline {
  const trace = dropTrace(ctx, source);
  if ("error" in trace) return trace;
  const { drop, reps } = trace;
  if (mode === "count") return {
    reps: reps.map(rep => ({ ...rep, peakValue: null })), highlights: [], series: [], summaryMetrics: [],
  };
  return source === "bilateral" ? frontSquat(ctx, trace) : sideSquat(ctx, drop, reps, source);
}
