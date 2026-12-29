/** Validates Axivley's downloaded pose data before offline analysis. */

import type { PoseExtractionResult, PoseFrame, PoseLandmarkPoint } from "@/lib/pose/types";
import { isNonnegativeInteger, isRecord, oneOf } from "./manifest";

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPoint(value: unknown): value is PoseLandmarkPoint {
  return isRecord(value) && [value.x, value.y, value.z, value.visibility].every(finite) &&
    (value.presence === null || finite(value.presence));
}

function isLandmarks(value: unknown): value is PoseLandmarkPoint[] {
  return Array.isArray(value) && value.length === 33 && value.every(isPoint);
}

function isFrame(value: unknown): value is PoseFrame {
  if (!isRecord(value)) return false;
  const { frameIndex, timestampMs, detected, landmarks, worldLandmarks } = value;
  if (!isNonnegativeInteger(frameIndex) || !isNonnegativeInteger(timestampMs)) return false;
  if (detected === false) return Array.isArray(landmarks) && landmarks.length === 0 && worldLandmarks === undefined;
  return detected === true && isLandmarks(landmarks) && (worldLandmarks === undefined || isLandmarks(worldLandmarks));
}

function isClip(value: unknown): value is PoseExtractionResult["clip"] {
  if (!isRecord(value)) return false;
  const { fileName, durationS, widthPx, heightPx, movement, requestedView, sampleFps, sampledFrameCount } = value;
  return typeof fileName === "string" && finite(durationS) && durationS > 0 &&
    isNonnegativeInteger(widthPx) && widthPx > 0 && isNonnegativeInteger(heightPx) && heightPx > 0 &&
    oneOf(movement, ["squat", "arm-raise"]) && oneOf(requestedView, ["front", "side"]) &&
    finite(sampleFps) && sampleFps > 0 && isNonnegativeInteger(sampledFrameCount) && sampledFrameCount > 0;
}

function isModel(value: unknown): value is PoseExtractionResult["model"] {
  if (!isRecord(value)) return false;
  const { packageVersion, modelFileName, delegate, modelLoadMs, inferenceMs, effectiveFps } = value;
  return typeof packageVersion === "string" && typeof modelFileName === "string" && oneOf(delegate, ["GPU", "CPU"]) &&
    [modelLoadMs, inferenceMs, effectiveFps].every(item => finite(item) && item >= 0);
}

/**
 * Require valid clip and model metadata, matching frame counts and increasing indices and
 * millisecond times within the clip. Preserve undetected frames.
 */
export function parsePoseExport(input: unknown): PoseExtractionResult {
  if (!isRecord(input) || input.schemaVersion !== "kinema.pose.v1") throw new Error("Expected a kinema.pose.v1 export.");
  const { clip, model, quality, frames } = input;
  if (!isClip(clip) || !isModel(model) || !isRecord(quality) || !Array.isArray(frames) ||
    frames.length !== clip.sampledFrameCount || !frames.every(isFrame)) {
    throw new Error("The pose export has invalid metadata or frames.");
  }
  const endMs = Math.round(clip.durationS * 1000);
  if (frames.some((frame, i) => frame.timestampMs > endMs || (i > 0 &&
    (frame.timestampMs <= frames[i - 1].timestampMs || frame.frameIndex <= frames[i - 1].frameIndex)))) {
    throw new Error("Pose sample times and indices must increase within the clip.");
  }
  return { clip, model, frames };
}
