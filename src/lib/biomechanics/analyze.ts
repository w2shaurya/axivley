import type { PoseExtractionResult } from "@/lib/pose/types";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import { isInFrame } from "@/lib/pose/image-support";
import { protocols } from "@/lib/pose/protocols";
import { armRaise } from "./armRaise";
import { defaultConfig, type BiomechanicsConfig } from "./config";
import { joints, toPixelPoint } from "./geometry";
import { coverage } from "./signal";
import { countingSource, squat } from "./squat";
import type { Context, Measures, MovementAnalysisResult, Side, TrackingSource } from "./types";
import { checkView, inferFacing, selectSide } from "./viewCheck";

const messages = {
  invalid_input: "The recording needs valid dimensions, a sample rate and increasing timestamps.",
  uncertain_view: "The shoulder and hip widths do not establish a clear camera view.",
  arm_view_conflict: "The camera view differs from the one selected for this arm raise.",
  no_measured_side: "Visibility does not identify a reliable near side.",
  unknown_facing: "Facing direction is unclear, so signed trunk measurements are unavailable.",
  insufficient_trace: "Too few samples have the landmarks needed to track this movement.",
  invalid_baseline: "The recording lacks a usable reference for this measurement.",
  low_wrist_visibility: "Wrist visibility was low for some upper-arm measurements.",
  incomplete_measurement: "Some measurements are unavailable for part or all of the recording.",
  partial_rep: "A movement ended without an observed return to neutral.",
};

const singleLegCountNotice = "Rep count uses one leg with sufficient hip and ankle tracking.";

function warn(result: MovementAnalysisResult, reason: keyof typeof messages, message = messages[reason]) {
  result.reasons.push(reason);
  result.limitations.push(message);
}

function prepare({ frames, clip }: PoseExtractionResult, config: BiomechanicsConfig): Context {
  return {
    config, fps: clip.sampleFps, facing: "unknown",
    timestampsMs: frames.map(f => f.timestampMs), frameIndices: frames.map(f => f.frameIndex),
    frames: frames.map(f => f.landmarks.map(p => toPixelPoint(p, clip.widthPx, clip.heightPx, config.minVisibility))),
    outOfFrame: frames.map(f => new Set(f.landmarks.flatMap((point, index) => isInFrame(point) ? [] : [index]))),
  };
}

function emptyResult(ctx: Context, { clip }: PoseExtractionResult, quality: PoseQualitySummary): MovementAnalysisResult {
  const viewCheck = checkView(ctx.frames, clip, ctx.config, ctx.timestampsMs);
  const viewAdaptationNotice = viewCheck.status === "adapted"
    ? `You selected the ${clip.requestedView} view. This clip shows a clear ${viewCheck.effectiveView} view.` : null;
  return {
    movement: clip.movement, requestedView: clip.requestedView, configVersion: ctx.config.configVersion,
    viewCheck, viewAdaptationNotice,
    intendedArmPlane: clip.movement === "squat" ? null : clip.requestedView === "front" ? "frontal" : "sagittal",
    measuredSide: "none", facingDirection: "unknown", trackingSource: "none",
    assessmentStatus: "unable_to_assess", reasons: [...quality.reasons],
    limitations: [...quality.messages, ...(viewAdaptationNotice ? [viewAdaptationNotice] : [])],
    countEligible: false, completeRepCount: null, reps: [], series: [], summaryMetrics: [], highlights: [],
  };
}

function sourceFor(ctx: Context, extraction: PoseExtractionResult, result: MovementAnalysisResult): TrackingSource | "none" {
  const { viewCheck } = result;
  if (viewCheck.metricEligibility === "capture_only") return "none";
  if (viewCheck.metricEligibility === "count_only") return countingSource(ctx, extraction.frames);
  if (viewCheck.effectiveView === "front") return "bilateral";
  const side = selectSide(extraction.frames, ctx.config.minVisibility);
  if (side === "none") {
    warn(result, "no_measured_side");
    return "none";
  }
  result.measuredSide = side;
  ctx.facing = inferFacing(ctx.frames, side, ctx.config);
  result.facingDirection = ctx.facing;
  if (ctx.facing === "unknown") warn(result, "unknown_facing");
  return side;
}

function finish(result: MovementAnalysisResult, data: Measures, config: BiomechanicsConfig,
  countOnly: boolean): MovementAnalysisResult {
  if (data.reps.some(r => r.status === "partial")) warn(result, "partial_rep");
  if (data.series.some(s => s.reducedConfidenceMs.length)) warn(result, "low_wrist_visibility");
  const missing = data.series.some(s => coverage(s.raw) < config.minTraceCoverage || s.smoothed.includes(null)) ||
    data.summaryMetrics.some(m => m.repValues.some((v, i) => v.value === null && data.reps[i].status === "complete"));
  if (missing || data.limitations?.length) warn(result, "incomplete_measurement");
  const { viewCheck, viewAdaptationNotice } = result;
  if (viewCheck.status === "adapted" && viewAdaptationNotice) {
    const { label } = protocols[viewCheck.effectiveProtocol];
    const notice = `${viewAdaptationNotice} Measurements use ${label}.`;
    result.viewAdaptationNotice = notice;
    result.limitations = result.limitations.map(message => message === viewAdaptationNotice ? notice : message);
  }
  return {
    ...result, ...data, countEligible: true, completeRepCount: data.reps.filter(r => r.status === "complete").length,
    limitations: [...result.limitations, ...(data.limitations ?? [])],
    assessmentStatus: countOnly ? "unable_to_assess" : result.reasons.length ? "partial" : "assessed",
  };
}

function assessSquat(ctx: Context, extraction: PoseExtractionResult, source: TrackingSource, countOnly: boolean) {
  const mode = countOnly ? "count" : "measure";
  const front = source === "bilateral" && !countOnly;
  const data = squat(ctx, source, mode, front);
  const hipCropped = (side: Side) => ctx.outOfFrame?.some(indices => indices.has(joints[side].hip));
  if (!front || (!("error" in data) && !hipCropped("left") && !hipCropped("right"))) return data;
  const preferred = selectSide(extraction.frames, ctx.config.minVisibility, "leg");
  const first: Side = preferred === "right" ? "right" : "left";
  for (const side of [first, first === "left" ? "right" : "left"] as const) {
    if (!("error" in data) && hipCropped(side)) continue;
    const supported = squat(ctx, side, mode, true);
    if (!("error" in supported)) return { ...supported, trackingSource: side,
      limitations: [...(supported.limitations ?? []), singleLegCountNotice] };
  }
  return data;
}

/** Analyze projected image measurements (+x right, +y down) in °, %, percentage points and clip ms.
 * Flexion, elevation, forward lean, medial knee offset, anatomical-left hip offset and downward hip drop are positive. */
export function analyzePoseExtraction(extraction: PoseExtractionResult, quality: PoseQualitySummary,
  config: BiomechanicsConfig = defaultConfig): MovementAnalysisResult {
  const ctx = prepare(extraction, config), result = emptyResult(ctx, extraction, quality);
  const { clip } = extraction, { viewCheck } = result;
  if (![clip.widthPx, clip.heightPx, clip.sampleFps].every(v => Number.isFinite(v) && v > 0) ||
    ctx.timestampsMs.some((t, i) => !Number.isSafeInteger(t) || t < 0 || (i > 0 && t <= ctx.timestampsMs[i - 1]))) {
    warn(result, "invalid_input");
    return result;
  }
  if (viewCheck.status === "conflict") {
    warn(result, "arm_view_conflict", `You selected ${clip.requestedView} view. The torso is shown from the ${viewCheck.detectedView}.`);
  } else if (viewCheck.status === "uncertain") {
    const details = {
      low_torso_coverage: "Too few samples show both shoulders and hips together.",
      oblique: "The shoulder and hip widths suggest a diagonal camera angle.",
      inconsistent: "The shoulder and hip widths do not establish a consistent camera view.",
      front_back_ambiguous: "The torso appears broad, but facing is unclear. The clip may be filmed from behind or mirrored.",
    };
    warn(result, "uncertain_view", details[viewCheck.reason]);
  }
  if (quality.qualityStatus === "unusable") return result;
  const source = sourceFor(ctx, extraction, result);
  if (source === "none") return result;
  result.trackingSource = source;
  const countOnly = viewCheck.metricEligibility === "count_only";
  const data = clip.movement === "squat" ? assessSquat(ctx, extraction, source, countOnly) : armRaise(ctx, source);
  if ("error" in data) {
    warn(result, data.error, data.error === "invalid_baseline" && clip.movement === "squat"
      ? "The standing reference needs a hip and ankle in frame on the measured leg." : undefined);
    return result;
  }
  if (countOnly && source !== "bilateral") result.limitations.push(singleLegCountNotice);
  return finish(result, data, config, countOnly);
}
