import type { PoseLandmarkPoint } from "@/lib/pose/types";
import { defaultConfig } from "./config";
import type { Facing, PixelFrame, Point, Sample } from "./types";

export const joints = {
  left: { ear: 7, shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, toe: 31 },
  right: { ear: 8, shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, toe: 32 },
} as const;

/** Normalized image to pixels from the top left, +x right, +y down. */
export function toPixelPoint(
  landmark: PoseLandmarkPoint | undefined, widthPx: number, heightPx: number,
  minVisibility = defaultConfig.minVisibility,
): Point | null {
  if (!landmark || !Number.isFinite(landmark.visibility) || landmark.visibility < minVisibility) return null;
  if (widthPx <= 0 || heightPx <= 0) return null;
  const x = landmark.x * widthPx;
  const y = landmark.y * heightPx;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** Midpoint in image pixels from the top left, +x right, +y down. */
export function midpoint(a: Point | null, b: Point | null): Point | null {
  return a && b ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
}

/** Unsigned image-plane degrees from BA to BC in [0, 180], lengths in pixels. */
export function angleABC(a: Point, b: Point, c: Point, minLengthPx = defaultConfig.minLengthPx): Sample {
  const ax = a.x - b.x, ay = a.y - b.y;
  const cx = c.x - b.x, cy = c.y - b.y;
  const u = Math.hypot(ax, ay), v = Math.hypot(cx, cy);
  if (u < minLengthPx || v < minLengthPx) return null;
  const cos = (ax * cx + ay * cy) / (u * v);
  return Number.isFinite(cos) ? Math.acos(Math.max(-1, Math.min(1, cos))) * 180 / Math.PI : null;
}

/** Unsigned degrees [0, 180] from image vertical (up = −y, down = +y) to a pixel vector. */
export function verticalAngle(from: Point, to: Point, reference: "up" | "down",
  minLengthPx = defaultConfig.minLengthPx): Sample {
  const dx = to.x - from.x, dy = to.y - from.y;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < minLengthPx) return null;
  return Math.atan2(Math.abs(dx), reference === "up" ? -dy : dy) * 180 / Math.PI;
}

/** Hip-to-shoulder pixel vector vs image up, degrees positive forward, negative backward. */
export function trunkAngle(frame: PixelFrame, side: keyof typeof joints, facing: Facing,
  minLengthPx = defaultConfig.minLengthPx): Sample {
  const hip = frame[joints[side].hip], shoulder = frame[joints[side].shoulder];
  if (!hip || !shoulder || facing === "unknown") return null;
  const dx = shoulder.x - hip.x, dy = shoulder.y - hip.y;
  if (Math.hypot(dx, dy) < minLengthPx) return null;
  const d = facing === "right" ? 1 : -1;
  const degrees = d * Math.atan2(dx, -dy) * 180 / Math.PI;
  return degrees === 0 ? 0 : degrees;
}
