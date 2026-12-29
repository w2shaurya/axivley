/** Coordinates Axivley's pose conversion, view checks, movement analysis and measurement eligibility. */

import type { PoseExtractionResult } from "@/lib/pose/types";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import { isInFrame } from "@/lib/pose/image-support";
import { protocols } from "@/lib/pose/protocols";
import { armRaise } from "./armRaise";
import { defaultConfig, type BiomechanicsConfig } from "./config";
import { joints, toPixelPoint } from "./geometry";
import { evaluateMovementQuality, finalizeMovementQuality } from "./movementQuality";
import { coverage } from "./signal";
import { countingSource, squat } from "./squat";
import type { Context, Measures, MovementAnalysisResult, MovementBlock, Side, TrackingSource, ViewCheck } from "./types";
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

function block(result: MovementAnalysisResult, reason: MovementBlock, message = messages[reason]) {
  result.movementQuality = finalizeMovementQuality(result.movementQuality, reason, message);
  warn(result, reason, message);
  return result;
}

/**
 * Convert normalized landmarks to top-left image pixels while tracking cropped points separately
 * from low visibility.
 */
function prepare({ frames, clip }: PoseExtractionResult, config: BiomechanicsConfig): Context {
  return {
    config, fps: clip.sampleFps, facing: "unknown",
    timestampsMs: frames.map(f => f.timestampMs), frameIndices: frames.map(f => f.frameIndex),
    frames: frames.map(f => f.landmarks.map(p => toPixelPoint(p, clip.widthPx, clip.heightPx, config.minVisibility))),
    outOfFrame: frames.map(f => new Set(f.landmarks.flatMap((point, index) => isInFrame(point) ? [] : [index]))),
  };
}

/**
 * Choose one anatomical source for the clip. An uncertain squat may support counts without
 * view-specific measures.
 */
function sourceFor(ctx: Context, extraction: PoseExtractionResult, viewCheck: ViewCheck): TrackingSource | "none" {
  if (viewCheck.metricEligibility === "capture_only") return "none";
  if (viewCheck.metricEligibility === "count_only") return countingSource(ctx, extraction.frames);
  if (viewCheck.effectiveView === "front") return "bilateral";
  const chain = extraction.clip.movement === "squat" ? "squat-side" : "arm-raise-side";
  return selectSide(extraction.frames, ctx.config.minVisibility, chain);
}

function emptyResult(ctx: Context, input: PoseExtractionResult, quality: PoseQualitySummary,
  viewCheck: ViewCheck, source: TrackingSource | "none", canTrack: boolean): MovementAnalysisResult {
  const { clip } = input;
  const movementQuality = evaluateMovementQuality(input, quality, source === "none"
    ? { kind: canTrack && viewCheck.effectiveView === "side" ? "ambiguous" : "blocked" }
    : { kind: viewCheck.metricEligibility === "count_only" ? "count" : "measure", source }, ctx.config.minVisibility);
  const viewAdaptationNotice = viewCheck.status === "adapted"
    ? `You selected the ${clip.requestedView} view. This clip shows a clear ${viewCheck.effectiveView} view.` : null;
  return {
    movement: clip.movement, requestedView: clip.requestedView, configVersion: ctx.config.configVersion,
    viewCheck, viewAdaptationNotice,
    intendedArmPlane: clip.movement === "squat" ? null : clip.requestedView === "front" ? "frontal" : "sagittal",
    measuredSide: "none", facingDirection: "unknown", trackingSource: source, movementQuality,
    assessmentStatus: "unable_to_assess", reasons: [...movementQuality.reasons],
    limitations: [...movementQuality.messages, ...(viewAdaptationNotice ? [viewAdaptationNotice] : [])],
    countEligible: false, completeRepCount: null, reps: [], series: [], summaryMetrics: [], highlights: [],
  };
}

function setFacing(ctx: Context, result: MovementAnalysisResult, side: Side) {
  result.measuredSide = side;
  ctx.facing = inferFacing(ctx.frames, side, ctx.config);
  result.facingDirection = ctx.facing;
  if (ctx.facing === "unknown") warn(result, "unknown_facing");
}

function finish(result: MovementAnalysisResult, data: Measures, config: BiomechanicsConfig,
  countOnly: boolean): MovementAnalysisResult {
  if (data.reps.some(r => r.status === "partial")) warn(result, "partial_rep");
  if (data.series.some(s => s.reducedConfidenceMs.length)) warn(result, "low_wrist_visibility");
  const withheld = (id: string) => id === "trunkInclination" && result.facingDirection === "unknown";
  const missing = data.series.some(s => !withheld(s.id) &&
    (coverage(s.raw) < config.minTraceCoverage || s.smoothed.includes(null))) ||
    data.summaryMetrics.some(m => !withheld(m.id) &&
      m.repValues.some((v, i) => v.value === null && data.reps[i].status === "complete"));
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
    assessmentStatus: countOnly || result.movementQuality.reliabilityStatus === "unusable" ? "unable_to_assess"
      : result.movementQuality.reliabilityStatus === "caution" || result.reasons.length ? "partial" : "assessed",
  };
}

/**
 * Retry a front squat with a fixed single-leg counting source if bilateral tracking fails or a hip
 * is cropped. Keep frontal measurements subject to their own checks.
 */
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

function applyViewLimitations(result: MovementAnalysisResult) {
  const { viewCheck, requestedView } = result;
  if (viewCheck.status === "conflict") {
    block(result, "arm_view_conflict", `You selected ${requestedView} view. The torso is shown from the ${viewCheck.detectedView}.`);
  } else if (viewCheck.status === "uncertain") {
    const details = {
      low_torso_coverage: "Too few samples show both shoulders and hips together.",
      oblique: "The shoulder and hip widths suggest a diagonal camera angle.",
      inconsistent: "The shoulder and hip widths do not establish a consistent camera view.",
      front_back_ambiguous: "The torso appears broad, but facing is unclear. The clip may be filmed from behind or mirrored.",
    };
    block(result, "uncertain_view", details[viewCheck.reason]);
  }
}

/** Analyze projected image measurements (+x right, +y down) in °, %, percentage points and clip ms.
 * Flexion, elevation, forward lean, medial knee offset, anatomical-left hip offset and downward hip drop are positive. */
export function analyzePoseExtraction(extraction: PoseExtractionResult, quality: PoseQualitySummary,
  config: BiomechanicsConfig = defaultConfig): MovementAnalysisResult {
  const ctx = prepare(extraction, config), { clip } = extraction;
  const viewCheck = checkView(ctx.frames, clip, config, ctx.timestampsMs);
  const valid = [clip.widthPx, clip.heightPx, clip.sampleFps].every(v => Number.isFinite(v) && v > 0) &&
    ctx.timestampsMs.every((t, i) => Number.isSafeInteger(t) && t >= 0 && (!i || t > ctx.timestampsMs[i - 1]));
  const canTrack = valid && quality.qualityStatus !== "unusable";
  const source = canTrack ? sourceFor(ctx, extraction, viewCheck) : "none";
  const result = emptyResult(ctx, extraction, quality, viewCheck, source, canTrack);
  if (!valid) return block(result, "invalid_input");
  applyViewLimitations(result);
  if (!canTrack || viewCheck.metricEligibility === "capture_only") return result;
  if (source === "none") return block(result, "no_measured_side");
  if (viewCheck.effectiveView === "side" && source !== "bilateral") setFacing(ctx, result, source);
  const countOnly = viewCheck.metricEligibility === "count_only";
  const data = clip.movement === "squat" ? assessSquat(ctx, extraction, source, countOnly) : armRaise(ctx, source);
  if ("error" in data) {
    return block(result, data.error, data.error === "invalid_baseline" && clip.movement === "squat"
      ? "The standing reference needs a hip and ankle in frame on the measured leg." : undefined);
  }
  if (countOnly && source !== "bilateral") result.limitations.push(singleLegCountNotice);
  return finish(result, data, config, countOnly);
}
