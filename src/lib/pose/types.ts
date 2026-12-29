/**
 * Defines Axivley's clip metadata and timestamped pose frames. Image coordinates are normalized
 * with x right and y down. World landmarks use meters relative to the hip midpoint.
 */

import type { ClipMetadata } from "@/lib/video/local-video";

export type PoseProtocol = {
  movement: "squat" | "arm-raise";
  requestedView: "front" | "side";
};

export type PoseLandmarkPoint = {
  x: number;
  y: number;
  z: number;
  visibility: number;
  presence: number | null;
};

type FrameTime = { frameIndex: number; timestampMs: number };
export type PoseFrame = FrameTime & (
  | { detected: true; landmarks: PoseLandmarkPoint[]; worldLandmarks?: PoseLandmarkPoint[] }
  | { detected: false; landmarks: []; worldLandmarks?: never }
);

export type PoseExtractionResult = {
  clip: ClipMetadata & PoseProtocol & { sampleFps: number; sampledFrameCount: number };
  model: {
    packageVersion: string;
    modelFileName: string;
    delegate: "GPU" | "CPU";
    modelLoadMs: number;
    inferenceMs: number;
    effectiveFps: number;
  };
  frames: PoseFrame[];
  timing?: {
    observedMediaTimesS: (number | null)[];
    repeatedMediaTimeCount: number;
  };
};

export const coreLandmarks = [11, 12, 15, 16, 23, 24, 25, 26, 27, 28] as const;
