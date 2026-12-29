/**
 * Checks Axivley's nearest-frame lookup, tracking quality, missing detections and path-safe pose
 * exports.
 */

import { describe, expect, test } from "vitest";
import { buildPoseExport, poseExportFilename } from "@/lib/benchmark/exportPose";
import { findNearestPoseFrame } from "@/lib/pose/find-nearest-pose-frame";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult, PoseFrame, PoseLandmarkPoint } from "@/lib/pose/types";

function fixture(count = 10): PoseExtractionResult {
  return {
    clip: {
      fileName: "clip.mp4", durationS: count / 10, widthPx: 1080, heightPx: 1920,
      sampleFps: 10, sampledFrameCount: count, movement: "squat", requestedView: "side",
    },
    model: { packageVersion: "0.10.35", modelFileName: "model.task", delegate: "CPU", modelLoadMs: 60, inferenceMs: 40, effectiveFps: 250 },
    frames: Array.from({ length: count }, (_, index) => detectedFrame(index)),
  };
}

function detectedFrame(frameIndex: number, point: Partial<PoseLandmarkPoint> = {}): PoseFrame {
  return {
    frameIndex, timestampMs: frameIndex * 100, detected: true,
    landmarks: Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9, presence: null, ...point })),
  };
}

function missedFrame(frameIndex: number): PoseFrame {
  return { frameIndex, timestampMs: frameIndex * 100, detected: false, landmarks: [] };
}

describe("findNearestPoseFrame", () => {
  const { frames } = fixture(3);
  test("returns undefined for empty input", () => expect(findNearestPoseFrame([], 0)).toBeUndefined());
  test("finds exact and nearest times", () => {
    expect(findNearestPoseFrame(frames, 100)).toBe(frames[1]);
    expect(findNearestPoseFrame(frames, 151)).toBe(frames[2]);
  });
  test("selects the earlier sample on a midpoint", () => expect(findNearestPoseFrame(frames, 150)).toBe(frames[1]));
  test("clamps before the first and after the last sample", () => {
    expect(findNearestPoseFrame(frames, -10)).toBe(frames[0]);
    expect(findNearestPoseFrame(frames, 450)).toBe(frames[2]);
  });
});

describe("evaluatePoseQuality", () => {
  test("reports usable tracking on complete, visible frames", () => {
    const quality = evaluatePoseQuality(fixture());
    expect(quality).toMatchObject({ qualityStatus: "usable", poseCoverageRatio: 1, cropRiskRatio: 0, maxGapMs: 0, reasons: [] });
    expect(quality.keyLandmarkVisibility.map((point) => point.landmarkIndex)).toEqual([11, 12, 15, 16, 23, 24, 25, 26, 27, 28]);
  });

  test("flags core landmarks near or beyond the frame edge", () => {
    const result = fixture();
    result.frames[1] = detectedFrame(1, { x: 1.02 });
    result.frames[2] = missedFrame(2);
    const quality = evaluatePoseQuality(result);
    expect(quality.qualityStatus).toBe("caution");
    expect(quality.cropRiskRatio).toBeCloseTo(1 / 9);
    expect(quality.reasons).toContain("frame_edge");
  });

  test("reports low visibility with counts and means for each joint", () => {
    const result = fixture();
    result.frames = result.frames.map((_, index) => detectedFrame(index, { visibility: 0.2 }));
    const quality = evaluatePoseQuality(result);
    expect(quality.reasons).toEqual(["low_visibility"]);
    expect(quality.messages).toEqual(["One or more core landmarks had low visibility."]);
    expect(Object.keys(quality).sort()).toEqual(["cropRiskRatio", "keyLandmarkVisibility", "maxGapMs",
      "messages", "poseCoverageRatio", "qualityStatus", "reasons"]);
    expect(quality.keyLandmarkVisibility[0]).toMatchObject({ landmarkIndex: 11, lowVisibilityFrameCount: 10 });
    expect(quality.keyLandmarkVisibility[0].meanVisibility).toBeCloseTo(0.2);
  });

  test("measures both interior and trailing gaps", () => {
    const result = fixture(40);
    [2, 3, 4, 36, 37, 38, 39].forEach((index) => { result.frames[index] = missedFrame(index); });
    const quality = evaluatePoseQuality(result);
    expect(quality).toMatchObject({ maxGapMs: 400, qualityStatus: "caution" });
    expect(quality.reasons).toContain("detection_gap");
  });

  test("marks long gaps unusable even when overall coverage is high", () => {
    const result = fixture(100);
    for (let index = 0; index < 10; index++) result.frames[index] = missedFrame(index);
    expect(evaluatePoseQuality(result)).toMatchObject({ qualityStatus: "unusable", maxGapMs: 1000, poseCoverageRatio: 0.9 });
  });

  test("marks a zero-pose clip unusable without inventing visibility", () => {
    const result = fixture();
    result.frames = result.frames.map((_, index) => missedFrame(index));
    const quality = evaluatePoseQuality(result);
    expect(quality).toMatchObject({ qualityStatus: "unusable", poseCoverageRatio: 0, cropRiskRatio: 0, maxGapMs: 1000 });
    expect(quality.reasons).toContain("no_pose");
    expect(quality.keyLandmarkVisibility[0].meanVisibility).toBeNull();
  });
});

describe("buildPoseExport", () => {
  test("versions the schema, redacts paths, and preserves frame ordering", () => {
    const result = fixture(3);
    result.clip.fileName = "C:\\private\\clip.mp4";
    result.model.modelFileName = "/private/models/model.task";
    const withExtraField = { ...result, sourcePath: "/private/raw/clip.mp4" };
    const payload = buildPoseExport(withExtraField, evaluatePoseQuality(result));
    expect(payload).toMatchObject({ schemaVersion: "kinema.pose.v1", clip: { fileName: "clip.mp4" }, model: { modelFileName: "model.task" } });
    expect(payload.frames.map(({ timestampMs }) => timestampMs)).toEqual([0, 100, 200]);
    expect(JSON.stringify(payload)).not.toContain("private");
    expect(poseExportFilename(result.clip.fileName)).toBe("clip_pose_v1.json");
  });

  test.each([0, -1, 0.5])("rejects an invalid second timestamp %s", (timestampMs) => {
    const result = fixture(2);
    result.frames[1].timestampMs = timestampMs;
    expect(() => buildPoseExport(result, evaluatePoseQuality(result))).toThrow(/increasing integer/);
  });
});
