/** Checks the landmark chains Axivley needs for each movement and limits unsupported measurements. */

import { isInFrame } from "@/lib/pose/image-support";
import { trackingThresholds, type PoseQualitySummary } from "@/lib/pose/quality";
import type { PoseExtractionResult, PoseFrame } from "@/lib/pose/types";
import type { ChainSupport, MovementBlock, MovementQuality, MovementQualityReason, MovementQualityScope, TrackingSource } from "./types";
import { chainIndices, visibilityScore } from "./viewCheck";

/**
 * Count supported frames and measure the longest gap in milliseconds, including any gap through
 * the clip end.
 */
function supportWindow(frames: PoseFrame[], supported: boolean[], endMs: number) {
  let supportedFrameCount = 0, maxUnsupportedGapMs = 0;
  let start: number | undefined;
  for (const [i, frame] of frames.entries()) {
    if (!supported[i]) {
      start ??= frame.timestampMs;
      continue;
    }
    supportedFrameCount++;
    if (start !== undefined) maxUnsupportedGapMs = Math.max(maxUnsupportedGapMs, frame.timestampMs - start);
    start = undefined;
  }
  if (start !== undefined) maxUnsupportedGapMs = Math.max(maxUnsupportedGapMs, endMs - start);
  return { supportedFrameCount, supportRatio: frames.length ? supportedFrameCount / frames.length : 0, maxUnsupportedGapMs };
}

/** Raw normalized image support (+x right, +y down). Ratios are unsigned fractions and gaps use clip ms. */
export function evaluateChainSupport({ frames, clip }: PoseExtractionResult, requiredLandmarkIndices: number[],
  minVisibility: number): ChainSupport {
  const endMs = Math.round(clip.durationS * 1000);
  const detected = frames.filter(frame => frame.detected).length;
  const simultaneous = frames.map(frame => frame.detected);
  const landmarkSupport = requiredLandmarkIndices.map(landmarkIndex => {
    let total = 0;
    const supported = frames.map((frame, i) => {
      const point = frame.landmarks[landmarkIndex];
      const valid = frame.detected && isInFrame(point) && Number.isFinite(point.visibility);
      if (valid) total += point.visibility;
      const present = valid && point.visibility >= minVisibility;
      simultaneous[i] &&= present;
      return present;
    });
    return { landmarkIndex, meanVisibility: detected ? total / detected : null, ...supportWindow(frames, supported, endMs) };
  });
  return { requiredLandmarkIndices, landmarkSupport, ...supportWindow(frames, simultaneous, endMs) };
}

function squatChain(input: PoseExtractionResult, source: TrackingSource, countOnly: boolean, minVisibility: number) {
  const chain = countOnly ? "leg" : "squat-side";
  const indices = source === "bilateral"
    ? [...chainIndices("left", chain), ...chainIndices("right", chain)].sort((a, b) => a - b)
    : chainIndices(source, chain);
  return evaluateChainSupport(input, indices, minVisibility);
}

function chainWarnings(chain: ChainSupport, minVisibility: number, warnings: Map<MovementQualityReason, string>) {
  if (chain.landmarkSupport.some(p => p.meanVisibility !== null && p.meanVisibility < minVisibility)) {
    warnings.set("required_joint_low_visibility", "A joint needed for this squat had low visibility.");
  }
  if (chain.supportRatio < trackingThresholds.coverageCaution) {
    warnings.set("required_chain_low_coverage", "The joints needed for this squat were not visible together in enough frames.");
  }
  if (chain.maxUnsupportedGapMs >= trackingThresholds.cautionGapMs) {
    warnings.set("required_chain_gap", "Tracking of a joint needed for this squat dropped out for part of the recording.");
  }
}

type TrackingTarget =
  | { kind: "measure" | "count"; source: TrackingSource }
  | { kind: "ambiguous" | "blocked" };

/** Classify the fixed anatomical source from raw image visibility fractions and gaps in clip ms, before filtering. */
export function evaluateMovementQuality(input: PoseExtractionResult, quality: PoseQualitySummary,
  target: TrackingTarget, minVisibility: number): MovementQuality {
  const arm = input.clip.movement === "arm-raise";
  const warnings = new Map<MovementQualityReason, string>();
  quality.reasons.forEach((reason, i) => {
    if (arm || reason !== "low_visibility") warnings.set(reason, quality.messages[i]);
  });
  let scope: MovementQualityScope = arm ? { kind: "arm-raise" } : { kind: "unresolved" };
  let unusable = quality.qualityStatus === "unusable";
  if (!arm && "source" in target) {
    const { source } = target;
    const countOnly = target.kind === "count";
    const chain = squatChain(input, source, countOnly, minVisibility);
    scope = countOnly ? { kind: "squat-count-only", source, chain }
      : source === "bilateral" ? { kind: "squat-front", chain } : { kind: "squat-side", side: source, chain };
    chainWarnings(chain, minVisibility, warnings);
  } else if (!arm && target.kind === "ambiguous") {
    // A visibility tie can prevent side attribution even when both legs track well.
    const candidates = (["left", "right"] as const).map(side => ({
      score: visibilityScore(input.frames, side, "squat-side"),
      chain: squatChain(input, side, false, minVisibility),
    }));
    unusable ||= candidates.every(candidate => candidate.score < minVisibility);
    candidates.sort((a, b) => b.chain.supportRatio - a.chain.supportRatio ||
      a.chain.maxUnsupportedGapMs - b.chain.maxUnsupportedGapMs || b.score - a.score);
    chainWarnings(candidates[0].chain, minVisibility, warnings);
  }
  const trackingQualityClass = arm ? quality.qualityStatus : unusable ? "unusable" : warnings.size ? "caution" : "usable";
  return { scope, trackingQualityClass, reliabilityStatus: trackingQualityClass,
    reasons: [...warnings.keys()], messages: [...warnings.values()] };
}

/** A view or standing reference can block assessment independently of unsigned tracking quality. */
export function finalizeMovementQuality(quality: MovementQuality, reason: MovementBlock, message: string): MovementQuality {
  const failedTracking = reason === "invalid_input" || (reason === "insufficient_trace" && quality.scope.kind !== "arm-raise");
  return { ...quality, trackingQualityClass: failedTracking ? "unusable" : quality.trackingQualityClass,
    reliabilityStatus: "unusable", reasons: [...quality.reasons, reason], messages: [...quality.messages, message] };
}
