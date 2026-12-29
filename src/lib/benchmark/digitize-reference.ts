/** Validates the manual image landmarks used in Axivley's keyframe benchmark. */

import { isNonnegativeInteger, isRecord, oneOf } from "./manifest";

export const keyframes = ["neutral", "turning", "return"] as const;
export const movements = ["squat", "arm-raise"] as const;
export const referenceViews = ["front", "side", "oblique", "back", "unknown"] as const;
export const sides = ["left", "right"] as const;
export const unavailableReasons = ["occluded", "cropped", "blurred", "unreadable", "no_complete_rep", "uncertain"] as const;
/** Choose the manual reference subset, using additional squats in the fallback set. */
export const digitizationClips = (fallback: boolean) => [
  "SQ_HO_01", "SQ_HO_04", ...(fallback ? ["SQ_HO_07", "SQ_HO_08"] : ["AR_HO_01", "AR_HO_04"]),
];

const jointSets = {
  squat: ["shoulder", "hip", "knee", "ankle"],
  "arm-raise": ["shoulder", "elbow", "wrist", "hip"],
} as const;

export type Movement = (typeof movements)[number];
export type LandmarkName = `${(typeof sides)[number]}_${(typeof jointSets)[Movement][number]}`;
export type FrameLabel = (typeof keyframes)[number];
type Unavailable = { status: "unavailable"; reason: (typeof unavailableReasons)[number] };
export type LandmarkReference = Unavailable | { status: "clicked"; x: number; y: number; xPx: number; yPx: number };
export type CapturedFrame = {
  label: FrameLabel; status: "captured"; timestampMs: number; widthPx: number; heightPx: number;
  landmarks: Partial<Record<LandmarkName, LandmarkReference>>;
};
export type FrameReference = CapturedFrame | ({ label: FrameLabel } & (Unavailable | { status: "pending" }));
export type DigitizedClip = {
  clipId: string; movement: Movement; actualView: (typeof referenceViews)[number];
  measuredSide: (typeof sides)[number] | null; facingDirection: (typeof sides)[number] | null;
  frames: FrameReference[];
};
export type Digitization = { schemaVersion: "kinema.digitize.v1"; clips: DigitizedClip[] };

/** List anatomical left and right joints required for the selected movement. */
export function landmarkNames(movement: Movement): LandmarkName[] {
  return sides.flatMap(side => jointSets[movement].map(joint => `${side}_${joint}` as const));
}

function hasKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function normalized(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1;
}

function pixel(value: unknown, normalizedValue: number, size: number) {
  return typeof value === "number" && Math.abs(value - normalizedValue * size) <= 1e-7;
}

function validLandmark(point: unknown, width: number, height: number) {
  if (!isRecord(point)) return false;
  if (point.status === "unavailable") return hasKeys(point, ["status", "reason"]) && oneOf(point.reason, unavailableReasons);
  const { status, x, y, xPx, yPx } = point;
  return hasKeys(point, ["status", "x", "y", "xPx", "yPx"]) && status === "clicked" &&
    normalized(x) && normalized(y) && pixel(xPx, x, width) && pixel(yPx, y, height);
}

/**
 * Check keyframe status and landmark coordinates against the recorded raster. Pixel values must
 * agree with normalized positions.
 */
function validFrame(frame: unknown, movement: Movement): frame is FrameReference {
  if (!isRecord(frame) || !oneOf(frame.label, keyframes)) return false;
  if (frame.status === "pending") return hasKeys(frame, ["label", "status"]);
  if (frame.status === "unavailable") {
    return hasKeys(frame, ["label", "status", "reason"]) && oneOf(frame.reason, unavailableReasons);
  }
  const { status, timestampMs, widthPx, heightPx, landmarks } = frame;
  if (!hasKeys(frame, ["label", "status", "timestampMs", "widthPx", "heightPx", "landmarks"]) ||
    status !== "captured" || !isNonnegativeInteger(timestampMs) ||
    !isNonnegativeInteger(widthPx) || widthPx === 0 || !isNonnegativeInteger(heightPx) || heightPx === 0 ||
    !isRecord(landmarks)) return false;
  const names = landmarkNames(movement);
  return Object.entries(landmarks).every(([name, point]) => oneOf(name, names) && validLandmark(point, widthPx, heightPx));
}

function validClip(clip: unknown): clip is DigitizedClip {
  if (!isRecord(clip) || !hasKeys(clip, ["clipId", "movement", "actualView", "measuredSide", "facingDirection", "frames"])) return false;
  const { clipId, movement, actualView, measuredSide, facingDirection, frames } = clip;
  if (typeof clipId !== "string" || !/^[A-Z0-9][A-Z0-9_-]{0,63}$/u.test(clipId) || !oneOf(movement, movements) ||
    !oneOf(actualView, referenceViews) || !(measuredSide === null || oneOf(measuredSide, sides)) ||
    !(facingDirection === null || oneOf(facingDirection, sides)) || !Array.isArray(frames) ||
    frames.length !== keyframes.length || !frames.every((frame, i) => validFrame(frame, movement) && frame.label === keyframes[i])) return false;
  const captured = (frames as FrameReference[]).filter((frame): frame is CapturedFrame => frame.status === "captured");
  return captured.every((frame, i) => i === 0 || (frame.timestampMs > captured[i - 1].timestampMs &&
    frame.widthPx === captured[0].widthPx && frame.heightPx === captured[0].heightPx));
}

/** Require unique clips, ordered keyframes and consistent dimensions for captured manual references. */
export function parseDigitization(value: unknown): Digitization {
  if (!isRecord(value) || value.schemaVersion !== "kinema.digitize.v1" || !hasKeys(value, ["schemaVersion", "clips"]) ||
    !Array.isArray(value.clips) || !value.clips.length || !value.clips.every(validClip) ||
    new Set(value.clips.map(clip => clip.clipId)).size !== value.clips.length) {
    throw new Error("Expected a valid kinema.digitize.v1 file.");
  }
  return { schemaVersion: "kinema.digitize.v1", clips: value.clips };
}
