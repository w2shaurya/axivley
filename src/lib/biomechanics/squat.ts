/** Measures Axivley's squat depth, front offsets and side angles from image-plane landmark traces. */

import type { PoseFrame } from "@/lib/pose/types";
import { detectCycles, neutralIndices, peakIndex, refineSquatBoundaries } from "./cycles";
import { angleABC, joints, midpoint, trunkAngle } from "./geometry";
import { peaks, series, summarize, sampleAtPeaks } from "./metrics";
import { coverage, interpolateGaps, quantile } from "./signal";
import type { Context, Highlight, MeasurementError, Measures, Pipeline, PixelFrame, Rep, Sample, Series, Side, SummaryMetric, TrackingSource } from "./types";
import { selectSide } from "./viewCheck";

function joint(frame: PixelFrame, source: TrackingSource, name: "hip" | "ankle") {
  if (source !== "bilateral") return frame[joints[source][name]];
  return midpoint(frame[joints.left[name]], frame[joints.right[name]]);
}

function jointIndices(source: TrackingSource, name: "hip" | "ankle") {
  return source === "bilateral" ? [joints.left[name], joints.right[name]] : [joints[source][name]];
}

function reliablePair(ctx: Context, source: TrackingSource) {
  const paired = ctx.frames.map(f => joint(f, source, "hip") && joint(f, source, "ankle") ? 1 : null);
  const required = [...jointIndices(source, "hip"), ...jointIndices(source, "ankle")];
  const hardGaps = ctx.outOfFrame?.map(indices => required.some(index => indices.has(index)));
  return coverage(paired) >= ctx.config.minTraceCoverage &&
    !interpolateGaps(paired, ctx.timestampsMs, ctx.config.maxGapMs, hardGaps).includes(null);
}

/** Fixed counting reference for an uncertain view, using unsigned hip/ankle visibility and paired coverage. */
export function countingSource(ctx: Context, frames: PoseFrame[]): TrackingSource {
  if (reliablePair(ctx, "bilateral")) return "bilateral";
  const left = reliablePair(ctx, "left"), right = reliablePair(ctx, "right");
  if (left !== right) return left ? "left" : "right";
  const preferred = selectSide(frames, ctx.config.minVisibility, "leg");
  return preferred === "none" ? "bilateral" : preferred;
}

type DropTrace = { drop: Series; reps: Rep[]; neutral: number[] };

/**
 * Normalize downward hip motion by the standing hip-to-ankle span. Use percent drop for cycle
 * detection.
 */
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
  const paired = neutral.filter(i => spans[i] !== null);
  const baseline = quantile(paired.map(i => hips[i])), height = quantile(paired.map(i => spans[i]));
  if (paired.length < 2 || baseline === null || height === null || height < config.minLengthPx) return { error: "invalid_baseline" };
  const raw = hips.map(y => y === null ? null : 100 * (y - baseline) / height);
  const drop = series(ctx, "hipDrop", "Hip drop", "%", raw, { landmarks: jointIndices(source, "hip") });
  const reps = detectCycles(drop.smoothed, timestampsMs, 0, config.squatPct, config, raw);
  return { drop, reps, neutral };
}

function hipDifference(f: PixelFrame, dimension: "width" | "horizontal"): Sample {
  const left = f[joints.left.hip], right = f[joints.right.hip];
  if (!left || !right) return null;
  const dx = left.x - right.x;
  return dimension === "width" ? Math.hypot(dx, left.y - right.y) : dx;
}

/** Estimate a standing reference from observed neutral frames, requiring at least two readings. */
function neutralMedian(raw: Sample[], neutral: number[]): Sample {
  const observed = neutral.map(i => raw[i]).filter(Number.isFinite);
  return observed.length >= 2 ? quantile(observed) : null;
}

/**
 * Subtract the standing offset in percent to express signed change in percentage points. Missing
 * references leave gaps.
 */
function changeFromNeutral(ctx: Context, offset: Series, baseline: Sample, id: string, label: string,
  landmarks: number[]): Series {
  // Center before filtering so both traces share the observed zero and a constant offset stays zero.
  return series(ctx, id, label, "pp", offset.raw.map(value =>
    baseline === null || value === null ? null : value - baseline), { landmarks });
}

/**
 * Select inward peaks only in the eligible drop window. An unresolved gap there invalidates the
 * rep peak.
 */
function eligibleKneePeaks(ctx: Context, offset: Series, drop: Series, eligible: boolean[], reps: Rep[]) {
  const phase = offset.smoothed.map((value, i) => eligible[i] && offset.raw[i] !== null && drop.raw[i] !== null ? value : null);
  const highlights: Highlight[] = [];
  let start = 0, end = 0;
  const peaks = reps.map(({ startMs, endMs, status }) => {
    while (ctx.timestampsMs[start] < startMs) start++;
    while (ctx.timestampsMs[end + 1] <= endMs) end++;
    for (let i = start; i <= end; i++) {
      if (eligible[i] && offset.smoothed[i] === null) return -1;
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

function standingMetric(reps: Rep[], id: string, label: string, convention: string, value: Sample): SummaryMetric {
  const meta = { id, label, units: "%" as const, convention,
    repValues: reps.map(({ repIndex }) => ({ repIndex, value, timestampMs: null })) };
  return value === null ? { ...meta, status: "unavailable", value } : { ...meta, status: "available", value };
}

/**
 * Use the standing hip axis for medial-positive offsets in percent of pelvic width. Sample change
 * in percentage points at the same peak.
 */
function kneeMeasurements(ctx: Context, side: Side, width: number, medialSign: number,
  eligible: boolean[], { reps, neutral, drop }: DropTrace) {
  const name = side === "left" ? "Left knee" : "Right knee";
  const { knee: kneeIndex, ankle: ankleIndex } = joints[side];
  const landmarks = [kneeIndex, ankleIndex];
  const offset = series(ctx, `${side}KneeOffset`, `${name} offset`, "%", ctx.frames.map(f => {
    const knee = f[kneeIndex], ankle = f[ankleIndex];
    return knee && ankle ? 100 * (knee.x - ankle.x) * medialSign / width : null;
  }), { landmarks });
  const baseline = neutralMedian(offset.raw, neutral);
  const alignmentMetric = standingMetric(reps, side + "KneeNeutralAlignment", name + " standing alignment",
    "Standing " + side + " knee offset from its ankle in % of neutral pelvic width. Medial is positive.", baseline);
  const change = changeFromNeutral(ctx, offset, baseline,
    `${side}KneeInwardChange`, `${name} change from neutral`, landmarks);
  const { peaks, highlights } = eligibleKneePeaks(ctx, offset, drop, eligible, reps);
  const summarizePeaks = (trace: Series, convention: string) => summarize(reps, peaks.map((peak, i) => {
    const value = trace.smoothed[peak] ?? null;
    return { repIndex: reps[i].repIndex, value, timestampMs: value === null ? null : ctx.timestampsMs[peak] };
  }), trace.id, trace.label, trace.units, convention);
  const window = `at ≥ ${ctx.config.kneeOffsetMinHipDropPct}% filtered hip drop`;
  // Centering preserves the ordering of samples, so both measurements use the same peak frame.
  return { offset, change, highlights, alignmentMetric,
    offsetMetric: summarizePeaks(offset, `Peak offset from the ankle ${window}, in % of neutral pelvic width. The neutral hip axis fixes the medial-positive direction.`),
    changeMetric: summarizePeaks(change, `Peak change from neutral ${window}, in percentage points. Positive is more medial.`),
  };
}

/**
 * Measure hip midpoint relative to ankle midpoint, positive toward anatomical left. Keep the
 * largest excursion separate from change at the positional peak.
 */
function hipMeasurements(ctx: Context, width: number, leftSign: number, { reps, neutral }: DropTrace) {
  const landmarks = [...jointIndices("bilateral", "hip"), ...jointIndices("bilateral", "ankle")];
  const offset = series(ctx, "hipDisplacement", "Hip offset from ankles", "%", ctx.frames.map(f => {
    const hip = joint(f, "bilateral", "hip"), ankle = joint(f, "bilateral", "ankle");
    return hip && ankle ? 100 * (hip.x - ankle.x) * leftSign / width : null;
  }), { landmarks });
  const value = neutralMedian(offset.raw, neutral);
  const alignmentMetric = standingMetric(reps, "hipNeutralAlignment", "Neutral hip alignment",
    "Neutral hip midpoint offset from the ankle midpoint in % of neutral pelvic width. Left is positive.", value);
  const excursion = changeFromNeutral(ctx, offset, value, "hipLateralExcursion", "Hip excursion from neutral", landmarks);
  const offsetMetric = peaks(offset, reps, "Largest displacement from ankle midpoint in % of baseline pelvic width. Left is positive.", true);
  return {
    offset, excursion, alignmentMetric, offsetMetric,
    changeMetric: summarize(reps, sampleAtPeaks(excursion, offsetMetric.repValues), "hipChangeAtOffsetPeak",
      "Hip change at positional peak", "pp",
      "Signed change from neutral hip alignment at the largest-magnitude hip offset from the ankle midpoint, in percentage points. Left is positive."),
    excursionMetric: peaks(excursion, reps, "Largest signed change from neutral alignment in percentage points. Left is positive.", true),
  };
}

/**
 * Derive scale and anatomical direction from standing hips. Without enough paired frames, retain
 * drop and timing only.
 */
function frontSquat(ctx: Context, trace: DropTrace): Pipeline {
  const { drop, reps, neutral } = trace;
  const width = quantile(neutral.map(i => hipDifference(ctx.frames[i], "width")));
  const diff = quantile(neutral.map(i => hipDifference(ctx.frames[i], "horizontal")));
  const min = ctx.config.minLengthPx;
  if (neutral.filter(i => hipDifference(ctx.frames[i], "horizontal") !== null).length < 2) {
    return { reps, highlights: [], series: [drop], summaryMetrics: [],
      limitations: ["Knee and hip offsets need both hips in frame in the standing reference."] };
  }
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
      hip.alignmentMetric, hip.excursionMetric, left.alignmentMetric, right.alignmentMetric, hip.changeMetric],
    limitations: [
      ...[left, right].flatMap(({ alignmentMetric: metric }) => metric.value === null
        ? [metric.label + " needs a clear view of the knee and ankle while standing."] : []),
      ...(hip.alignmentMetric.value === null ? ["Standing hip alignment needs both ankles in frame while you stand."] : []),
    ],
  };
}

/**
 * Compute the range or population standard deviation in percentage points from at least two
 * complete rep depths.
 */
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

/**
 * Measure flexion from a straight leg and trunk lean from image vertical in degrees. Forward lean
 * is positive when facing is known.
 */
function sideSquat(ctx: Context, drop: Series, reps: Rep[], side: Side): Measures {
  const j = joints[side], min = ctx.config.minLengthPx;
  const knee = series(ctx, "kneeFlexion", "Projected knee flexion", "°", ctx.frames.map(f => {
    const hip = f[j.hip], knee = f[j.knee], ankle = f[j.ankle];
    const angle = hip && knee && ankle ? angleABC(hip, knee, ankle, min) : null;
    return angle === null ? null : 180 - angle;
  }), { landmarks: [j.hip, j.knee, j.ankle], range: "unsigned-angle" });
  const trunk = series(ctx, "trunkInclination", "Trunk inclination", "°",
    ctx.frames.map(f => trunkAngle(f, side, ctx.facing, min)), { landmarks: [j.hip, j.shoulder] });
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
export function squat(ctx: Context, source: TrackingSource, mode: "measure" | "count", front = source === "bilateral"): Pipeline {
  const trace = dropTrace(ctx, source);
  if ("error" in trace) return trace;
  const { drop, reps } = trace;
  if (mode === "count") return {
    reps: refineSquatBoundaries(reps, drop, ctx.config).map(rep => ({ ...rep, peakValue: null })),
    highlights: [], series: [], summaryMetrics: [],
  };
  // Measure on the confirmed interval before expanding playback and benchmark times.
  const measured = front || source === "bilateral" ? frontSquat(ctx, trace) : sideSquat(ctx, drop, reps, source);
  if ("error" in measured) return measured;
  return { ...measured, reps: refineSquatBoundaries(reps, drop, ctx.config) };
}
