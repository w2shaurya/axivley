/** Summarizes whole-pose tracking for Axivley's review and pose export. */

import { coreLandmarks, type PoseExtractionResult } from "./types";

export const lowVisibility = 0.5;
const cropMargin = 0.02;
const coverageMinimum = 0.8;
const coverageCaution = 0.95;
const cropCaution = 0.1;
const longGapMs = 1000;
const cautionGapMs = 300;

export const trackingThresholds = Object.freeze({ coverageMinimum, coverageCaution, cautionGapMs, longGapMs });

const messages = {
  no_pose: "No pose was detected in this clip.",
  low_coverage: "Tracking was missing from part of the clip.",
  frame_edge: "Core landmarks were near or beyond the edge of the video.",
  low_visibility: "One or more core landmarks had low visibility.",
  detection_gap: "Tracking dropped out for a stretch of the clip.",
} as const;

export type QualityReason = keyof typeof messages;
export type PoseQualitySummary = {
  qualityStatus: "usable" | "caution" | "unusable";
  reasons: QualityReason[];
  messages: string[];
  poseCoverageRatio: number;
  cropRiskRatio: number;
  maxGapMs: number;
  keyLandmarkVisibility: {
    landmarkIndex: (typeof coreLandmarks)[number];
    meanVisibility: number | null;
    lowVisibilityFrameCount: number;
  }[];
};

/**
 * Measure detection coverage, edge proximity and core landmark visibility. Report ratios as
 * fractions and the longest detection gap in clip milliseconds.
 */
export function evaluatePoseQuality({ frames, clip }: PoseExtractionResult): PoseQualitySummary {
  const sums = coreLandmarks.map(() => ({ total: 0, low: 0 }));
  let detected = 0;
  let cropped = 0;
  let gapStart: number | undefined;
  let maxGapMs = 0;

  for (const frame of frames) {
    if (!frame.detected) {
      gapStart ??= frame.timestampMs;
      continue;
    }
    if (gapStart !== undefined) {
      maxGapMs = Math.max(maxGapMs, frame.timestampMs - gapStart);
      gapStart = undefined;
    }
    detected++;
    let atEdge = false;
    coreLandmarks.forEach((index, position) => {
      const { x, y, visibility } = frame.landmarks[index];
      sums[position].total += visibility;
      sums[position].low += Number(visibility < lowVisibility);
      atEdge ||= x < cropMargin || x > 1 - cropMargin || y < cropMargin || y > 1 - cropMargin;
    });
    cropped += Number(atEdge);
  }
  if (gapStart !== undefined) maxGapMs = Math.max(maxGapMs, Math.round(clip.durationS * 1000) - gapStart);

  const poseCoverageRatio = frames.length ? detected / frames.length : 0;
  const cropRiskRatio = detected ? cropped / detected : 0;
  const keyLandmarkVisibility = coreLandmarks.map((landmarkIndex, position) => ({
    landmarkIndex,
    meanVisibility: detected ? sums[position].total / detected : null,
    lowVisibilityFrameCount: sums[position].low,
  }));
  const reasons: QualityReason[] = [];
  if (!detected) reasons.push("no_pose");
  else if (poseCoverageRatio < coverageCaution) reasons.push("low_coverage");
  if (cropRiskRatio >= cropCaution) reasons.push("frame_edge");
  if (keyLandmarkVisibility.some(({ meanVisibility }) => meanVisibility !== null && meanVisibility < lowVisibility)) {
    reasons.push("low_visibility");
  }
  if (maxGapMs >= cautionGapMs) reasons.push("detection_gap");
  const unusable = !detected || poseCoverageRatio < coverageMinimum || maxGapMs >= longGapMs;
  return {
    qualityStatus: unusable ? "unusable" : reasons.length ? "caution" : "usable",
    reasons,
    messages: reasons.map((reason) => messages[reason]),
    poseCoverageRatio,
    cropRiskRatio,
    maxGapMs,
    keyLandmarkVisibility,
  };
}
