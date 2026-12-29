/** Builds Axivley's versioned pose export for local download and offline replay. */

import type { PoseQualitySummary } from "@/lib/pose/quality";
import type { PoseExtractionResult, PoseLandmarkPoint } from "@/lib/pose/types";
import { videoBasename } from "@/lib/video/local-video";

const serializePoint = ({ x, y, z, visibility, presence }: PoseLandmarkPoint) => ({
  x, y, z, visibility, presence,
});

/**
 * Copy clip, model, quality and landmark data with strictly increasing integer timestamps in
 * milliseconds. Keep image and world coordinates in their original frames.
 */
export function buildPoseExport(result: PoseExtractionResult, quality: PoseQualitySummary) {
  const {
    fileName, durationS, widthPx, heightPx, sampleFps, sampledFrameCount, movement, requestedView,
  } = result.clip;
  const { packageVersion, modelFileName, delegate, modelLoadMs, inferenceMs, effectiveFps } = result.model;
  const { qualityStatus, reasons, messages, poseCoverageRatio, cropRiskRatio, maxGapMs } = quality;
  let previous = -1;
  const frames = result.frames.map(({ frameIndex, timestampMs, detected, landmarks, worldLandmarks }) => {
    if (!Number.isSafeInteger(timestampMs) || timestampMs <= previous) {
      throw new RangeError("Pose timestamps must be increasing integer milliseconds.");
    }
    previous = timestampMs;
    return {
      frameIndex, timestampMs, detected, landmarks: landmarks.map(serializePoint),
      ...(worldLandmarks && { worldLandmarks: worldLandmarks.map(serializePoint) }),
    };
  });
  return {
    schemaVersion: "kinema.pose.v1" as const,
    clip: { fileName: videoBasename(fileName), durationS, widthPx, heightPx, sampleFps, sampledFrameCount, movement, requestedView },
    model: { packageVersion, modelFileName: videoBasename(modelFileName), delegate, modelLoadMs, inferenceMs, effectiveFps },
    quality: {
      qualityStatus, reasons, messages, poseCoverageRatio, cropRiskRatio, maxGapMs,
      keyLandmarkVisibility: quality.keyLandmarkVisibility.map(({ landmarkIndex, meanVisibility, lowVisibilityFrameCount }) => ({
        landmarkIndex, meanVisibility, lowVisibilityFrameCount,
      })),
    },
    frames,
  };
}

/** Derive a JSON filename from the clip basename, using a fallback when the stem is empty. */
export function poseExportFilename(fileName: string) {
  return `${videoBasename(fileName).replace(/\.[^.]+$/, "") || "video"}_pose_v1.json`;
}
