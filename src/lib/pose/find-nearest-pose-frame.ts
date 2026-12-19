import type { PoseFrame } from "./types";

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
