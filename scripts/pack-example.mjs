/** Packs Axivley's public example landmarks for lossless storage in the review JSON. */

import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";

// Group matching bytes of float64 values to compress without rounding.
/**
 * Require consecutive detected frames with 33 image and 33 world points. Preserve timestamps and
 * nullable presence while compressing float64 byte planes.
 */
export function encodeFrames(frames) {
  const points = new Float64Array(frames.length * 66 * 5);
  let offset = 0;
  const timestampsMs = frames.map((frame, index) => {
    assert.equal(frame.frameIndex, index);
    assert.ok(frame.detected && frame.landmarks.length === 33 && frame.worldLandmarks.length === 33);
    for (const point of [...frame.landmarks, ...frame.worldLandmarks]) {
      for (const value of [point.x, point.y, point.z, point.visibility, point.presence]) {
        assert.ok(value === null || Number.isFinite(value));
        points[offset++] = value ?? NaN;
      }
    }
    return frame.timestampMs;
  });
  const bytes = new Uint8Array(points.buffer);
  const packed = Buffer.alloc(bytes.length);
  for (let i = 0; i < bytes.length; i++) packed[i % 8 * points.length + Math.floor(i / 8)] = bytes[i];
  return {
    timestampsMs,
    encoding: "gzip-base64-float64le-byte-planes",
    layout: "33 image then 33 world landmarks per frame, each x y z visibility presence (NaN for null)",
    data: gzipSync(packed, { level: 9 }).toString("base64"),
  };
}
