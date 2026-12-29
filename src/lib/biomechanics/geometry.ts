/** Converts Axivley's image landmarks to pixel geometry and projected joint angles. */

import type { PoseLandmarkPoint } from "@/lib/pose/types";
import { isInFrame } from "@/lib/pose/image-support";
import { defaultConfig } from "./config";
import type { Facing, PixelFrame, Point, Sample } from "./types";

export const joints = {
  left: { ear: 7, shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { ear: 8, shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
} as const;

/**
 * Convert normalized coordinates to pixels from the top left, with x right and y down. Reject
 * cropped, low-visibility or non-finite points and invalid dimensions.
 */
export function toPixelPoint(
  landmark: PoseLandmarkPoint | undefined, widthPx: number, heightPx: number,
  minVisibility = defaultConfig.minVisibility,
): Point | null {
  if (!landmark || !isInFrame(landmark) || !Number.isFinite(landmark.visibility) || landmark.visibility < minVisibility) return null;
  if (!Number.isFinite(widthPx) || !Number.isFinite(heightPx) || widthPx <= 0 || heightPx <= 0) return null;
  const x = landmark.x * widthPx;
  const y = landmark.y * heightPx;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Average two image points in pixels, with x right and y down. Both points must be available. */
export function midpoint(a: Point | null, b: Point | null): Point | null {
  return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
}

/**
 * Compute the signed angle in radians with fixed arithmetic for browser and offline agreement.
 * Preserve signed zero on the axes.
 */
function atan2(y: number, x: number) {
  if (y === 0) return x < 0 || Object.is(x, -0) ? (Object.is(y, -0) ? -Math.PI : Math.PI) : y;
  if (x === 0) return y < 0 ? -Math.PI / 2 : Math.PI / 2;
  const a = Math.abs(y), b = Math.abs(x);
  const swapped = a > b;
  const ratio = swapped ? b / a : a / b;
  const centered = ratio > 0.41421356237309503;
  const z = centered ? (ratio - 1) / (ratio + 1) : ratio;
  const squared = z * z;
  // Range reduction keeps the fixed-order series accurate in both browser and replay.
  let polynomial = 0;
  for (let i = 20; i >= 0; i--) polynomial = 1 / (2 * i + 1) - squared * polynomial;
  const angle = (centered ? Math.PI / 4 : 0) + z * polynomial;
  const acute = swapped ? Math.PI / 2 - angle : angle;
  return (y < 0 ? -1 : 1) * (x < 0 ? Math.PI - acute : acute);
}

/**
 * Measure the unsigned angle from BA to BC in image-plane degrees from 0 to 180. Reject vectors
 * shorter than the pixel minimum.
 */
export function angleABC(a: Point, b: Point, c: Point, minLengthPx = defaultConfig.minLengthPx): Sample {
  const ax = a.x - b.x, ay = a.y - b.y;
  const cx = c.x - b.x, cy = c.y - b.y;
  const u = Math.hypot(ax, ay), v = Math.hypot(cx, cy);
  if (u < minLengthPx || v < minLengthPx) return null;
  const cos = (ax * cx + ay * cy) / (u * v);
  if (!Number.isFinite(cos)) return null;
  const clamped = Math.max(-1, Math.min(1, cos));
  return atan2(Math.sqrt((1 - clamped) * (1 + clamped)), clamped) * 180 / Math.PI;
}

/** Unsigned degrees [0, 180] from image vertical (up = −y, down = +y) to a pixel vector. */
export function verticalAngle(from: Point, to: Point, reference: "up" | "down",
  minLengthPx = defaultConfig.minLengthPx): Sample {
  const dx = to.x - from.x, dy = to.y - from.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < minLengthPx) return null;
  return atan2(Math.abs(dx), reference === "up" ? -dy : dy) * 180 / Math.PI;
}

/**
 * Measure hip-to-shoulder inclination from image up in degrees. Forward is positive and backward
 * is negative. Unknown facing leaves the angle unavailable.
 */
export function trunkAngle(frame: PixelFrame, side: keyof typeof joints, facing: Facing,
  minLengthPx = defaultConfig.minLengthPx): Sample {
  const hip = frame[joints[side].hip], shoulder = frame[joints[side].shoulder];
  if (!hip || !shoulder || facing === "unknown") return null;
  const dx = shoulder.x - hip.x, dy = shoulder.y - hip.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < minLengthPx) return null;
  const d = facing === "right" ? 1 : -1;
  const degrees = d * atan2(dx, -dy) * 180 / Math.PI;
  return degrees === 0 ? 0 : degrees;
}
