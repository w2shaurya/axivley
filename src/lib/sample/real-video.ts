/** Loads Axivley's precomputed front squat review and face-blurred video on demand. */

import { defaultAssessmentRules } from "@/lib/assessment/config";
import { parsePoseExport } from "@/lib/benchmark/readPose";
import { defaultConfig } from "@/lib/biomechanics/config";
import type { reviewExtraction } from "@/lib/investigation/review-extraction";
import type { PoseFrame } from "@/lib/pose/types";
import { getSampleSchedule } from "@/lib/video/sample-schedule";
import { reviewSha256 } from "./preview";

const base = "/examples/front-squat/v1";
const videoSha256 = "1d61ebbff7ab0a1b438bc0cfc8d3ab1c3b1e5046ca7ba39bd320a3355de3751f";

type Review = ReturnType<typeof reviewExtraction>;
type PackedFrames = { encoding: string; timestampsMs: number[]; data: string };
type Asset = Omit<Review, "result"> & {
  manifest: {
    videoSha256: string; width: number; height: number; durationSec: number; frameCount: number;
    configVersion: string; rulesVersion: string; exampleType: string; privacyNote: string;
  };
  result: Omit<Review["result"], "frames"> & { frames: PackedFrames };
};

/**
 * Fetch a same-origin asset without redirects and verify its bytes against the expected SHA-256
 * digest.
 */
async function verifiedBytes(file: string, expected: string, signal: AbortSignal) {
  const response = await fetch(base + "/" + file, { signal, redirect: "error" });
  if (!response.ok) throw new Error("Example asset unavailable");
  const bytes = await response.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  if (Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("") !== expected) {
    throw new Error("Example checksum mismatch");
  }
  return bytes;
}

/**
 * Restore lossless little-endian float64 coordinates from gzip-compressed byte planes. Each
 * timestamp has 33 image and 33 world landmarks, with NaN encoding missing presence.
 */
async function unpackFrames({ encoding, data, timestampsMs }: PackedFrames): Promise<PoseFrame[]> {
  if (encoding !== "gzip-base64-float64le-byte-planes") throw new Error("Unknown pose encoding");
  const compressed = Uint8Array.from(atob(data), char => char.charCodeAt(0));
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
  const packed = new Uint8Array(await new Response(stream).arrayBuffer());
  const count = timestampsMs.length * 66 * 5;
  if (packed.length !== count * 8) throw new Error("Incomplete pose data");
  const bytes = new Uint8Array(packed.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = packed[i % 8 * count + Math.floor(i / 8)];
  const values = new DataView(bytes.buffer);
  let offset = 0;
  function next() {
    const value = values.getFloat64(offset, true);
    offset += 8;
    return value;
  }
  const points = () => Array.from({ length: 33 }, () => {
    const point = { x: next(), y: next(), z: next(), visibility: next() };
    const presence = next();
    return { ...point, presence: Number.isNaN(presence) ? null : presence };
  });
  return timestampsMs.map((timestampMs, frameIndex) => ({
    frameIndex, timestampMs, detected: true, landmarks: points(), worldLandmarks: points(),
  }));
}

/**
 * Check the manifest, versions, clip dimensions and millisecond sample grid before restoring the
 * pose frames and review.
 */
export async function decodeReview(asset: Asset): Promise<Review> {
  const { manifest, analysis, assessment, quality, result: { clip, model, frames } } = asset;
  const schedule = getSampleSchedule(clip.durationS, clip.sampleFps);
  if (manifest.exampleType !== "real-video" || manifest.videoSha256 !== videoSha256 ||
    manifest.privacyNote !== "Face permanently blurred. Audio and user metadata stripped." ||
    manifest.configVersion !== defaultConfig.configVersion || manifest.configVersion !== analysis.configVersion ||
    manifest.rulesVersion !== defaultAssessmentRules.rulesVersion || manifest.rulesVersion !== assessment.rulesVersion ||
    manifest.width !== clip.widthPx || manifest.height !== clip.heightPx || manifest.durationSec !== clip.durationS ||
    manifest.frameCount !== schedule.count || frames.timestampsMs.length !== schedule.count ||
    frames.timestampsMs.some((ms, index) => ms !== schedule.at(index).timestampMs) ||
    clip.movement !== "squat" || clip.requestedView !== "front" || !assessment.frontSquat ||
    !assessment.observations.some(item => item.jumpTarget && frames.timestampsMs.includes(item.jumpTarget.timestampMs))) {
    throw new Error("Invalid front squat review");
  }
  const result = parsePoseExport({ schemaVersion: "kinema.pose.v1", clip, model, quality, frames: await unpackFrames(frames) });
  return { result, quality, analysis, assessment };
}

/**
 * Verify the review before fetching the video. Return a local MP4 blob only after both checks
 * succeed.
 */
export async function loadRealVideo(signal: AbortSignal) {
  const json = await verifiedBytes("review.json", reviewSha256, signal);
  const review = await decodeReview(JSON.parse(new TextDecoder().decode(json)));
  const video = await verifiedBytes("demo.mp4", videoSha256, signal);
  return { review, video: new Blob([video], { type: "video/mp4" }) };
}
