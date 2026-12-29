/** Maps Axivley's replay clock to a pose sample on the ordered clip timeline. */

import type { PoseFrame } from "./types";

/**
 * Find the closest sample to a clip time in milliseconds, favoring the earlier sample on ties.
 * Empty input or NaN yields undefined.
 */
export function findNearestPoseFrame(frames: readonly PoseFrame[], timeMs: number) {
  if (frames.length === 0 || Number.isNaN(timeMs)) return undefined;
  let low = 0;
  let high = frames.length - 1;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (frames[mid].timestampMs < timeMs) low = mid + 1;
    else high = mid;
  }
  const before = frames[low - 1];
  const after = frames[low];
  return before && timeMs - before.timestampMs <= after.timestampMs - timeMs ? before : after;
}
