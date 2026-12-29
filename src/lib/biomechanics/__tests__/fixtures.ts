/** Builds controlled pose inputs for Axivley's biomechanics and assessment tests. */

import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult } from "@/lib/pose/types";
import { analyzePoseExtraction } from "../analyze";
import { defaultConfig, type BiomechanicsConfig } from "../config";
import type { Side } from "../types";
import { fixture, motion } from "@/lib/benchmark/synthetic-pose";

export { centers, fixture, motion } from "@/lib/benchmark/synthetic-pose";

/** Generate a front squat with 13.5% hip drop, below the knee-offset measurement window. */
export function shallowFrontSquat() {
  // A 54 px drop over the fixture's 400 px standing span reaches 13.5%.
  return fixture("squat", "front", { count: 110, depth: () => 54 });
}

/**
 * Set per-frame offsets in image pixels before normalization. Positive knee offsets point inward
 * and positive hip offsets point toward anatomical left, even when mirrored.
 */
export function frontSquatOffsets({ mirror = false, knee = () => 0, hip = () => 0, ankle = () => 0 }: {
  mirror?: boolean;
  knee?: (frame: number, side: Side) => number;
  hip?: (frame: number) => number;
  ankle?: (frame: number) => number;
} = {}) {
  const clip = fixture("squat", "front", { mirror });
  const direction = mirror ? -1 : 1;
  const { widthPx } = clip.clip;
  // Neutral pelvic width is 100 px, so each horizontal pixel equals one percentage point of width.
  for (const { frameIndex, landmarks } of clip.frames) {
    for (const [index, side, sideSign] of [[0, "left", 1], [1, "right", -1]] as const) {
      const hipX = 540 + direction * (50 * sideSign + hip(frameIndex));
      const ankleX = 540 + direction * (60 * sideSign + ankle(frameIndex));
      landmarks[23 + index].x = hipX / widthPx;
      landmarks[11 + index].x = (hipX + direction * 30 * sideSign) / widthPx;
      landmarks[27 + index].x = ankleX / widthPx;
      landmarks[25 + index].x = (ankleX - direction * sideSign * knee(frameIndex, side)) / widthPx;
    }
  }
  return clip;
}

/** Analyze a fixture with fresh quality checks and the supplied measurement configuration. */
export function run(input: PoseExtractionResult, config: BiomechanicsConfig = defaultConfig) {
  return analyzePoseExtraction(input, evaluatePoseQuality(input), config);
}

/**
 * Lower selected landmark visibility in place over the half-open frame range, skipping undetected
 * frames.
 */
export function obscure(input: PoseExtractionResult, indices: number[], start = 0, end = input.frames.length) {
  for (const frame of input.frames.slice(start, end)) {
    if (frame.detected) for (const index of indices) frame.landmarks[index].visibility = 0.1;
  }
}

/** Override selected landmark visibility on every detected frame in place. */
export function setVisibility(input: PoseExtractionResult, indices: number[], visibility: number) {
  for (const frame of input.frames) {
    if (frame.detected) for (const index of indices) frame.landmarks[index].visibility = visibility;
  }
}

/** Create three reps with one right knee crossing and distinct hip position and excursion peaks. */
export function frontReviewFixture() {
  return frontSquatOffsets({
    knee: (i, side) => side === "left" ? 0 : [10.8, 9.5, 8.5][i < 105 ? 0 : i < 195 ? 1 : 2] * motion(i),
    hip: i => 12 + (i < 105 ? motion(i + 6) : i < 195 ? -4 * motion(i - 12) : 0),
  });
}
