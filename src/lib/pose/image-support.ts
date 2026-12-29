/** Defines the image boundary used by Axivley's tracking checks and overlay. */

import type { PoseLandmarkPoint } from "./types";

/** Accept finite normalized coordinates on or inside the image borders, with x right and y down. */
export function isInFrame(point: Pick<PoseLandmarkPoint, "x" | "y"> | undefined) {
  return !!point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
    point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}
