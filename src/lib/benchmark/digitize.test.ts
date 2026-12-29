/**
 * Checks Axivley's manual keyframe validation, nearest-frame ties and landmark errors in pixels
 * and normalized units.
 */

// @vitest-environment node
import { expect, test } from "vitest";
import { digitizationReport, formatDigitizationMarkdown, landmarkError, scoreDigitizedClip } from "./digitize";
import { type DigitizedClip, type LandmarkReference, parseDigitization } from "./digitize-reference";
import { parsePoseExport } from "./readPose";
import { syntheticBenchmarkCases } from "./synthetic";


function clicked(xPx: number, yPx: number): Extract<LandmarkReference, { status: "clicked" }> {
  return { status: "clicked", x: xPx / 200, y: yPx / 100, xPx, yPx };
}

function references(clipId = "SQ_HO_04"): DigitizedClip {
  return { clipId, movement: "squat", actualView: "side", measuredSide: "right", facingDirection: "right",
    frames: ["neutral", "turning", "return"].map((label, i) => ({
      label: label as "neutral" | "turning" | "return", status: "captured", timestampMs: [50, 151, 250][i],
      widthPx: 200, heightPx: 100, landmarks: {
        right_shoulder: clicked(50, 20), right_hip: clicked(50, 40), right_knee: clicked(50, 60), right_ankle: clicked(70, 60),
        left_ankle: { status: "unavailable", reason: "occluded" },
      },
    })),
  };
}

function digitization(...clips: DigitizedClip[]) { return { schemaVersion: "kinema.digitize.v1", clips }; }

function poseFixture() {
  const side = syntheticBenchmarkCases()[2].pose;
  const frames = side.frames.slice(0, 3).map((frame, i) => ({
    ...frame, timestampMs: [0, 100, 300][i], detected: true,
    landmarks: frame.landmarks.map(point => ({ ...point, visibility: 1 })),
  }));
  for (const frame of frames) {
    const positions = [[12, 53, 24], [24, 50, 40], [26, 50, 60], [28, 50, 80]];
    for (const [index, x, y] of positions) Object.assign(frame.landmarks[index], { x: x / 200, y: y / 100 });
  }
  return { ...side, clip: { ...side.clip, widthPx: 200, heightPx: 100, durationS: 0.4, sampledFrameCount: frames.length }, frames };
}

test("digitization requires a unique clip, ordered keyframes, valid named joints, and consistent pixels", () => {
  const clip = references();
  expect(parseDigitization(digitization(clip)).clips).toEqual([clip]);
  expect(() => parseDigitization(digitization(clip, clip))).toThrow("kinema.digitize.v1");
  expect(() => parseDigitization({ ...digitization(clip), extra: "hidden" })).toThrow("kinema.digitize.v1");
  expect(() => parseDigitization(digitization({ ...clip, frames: [...clip.frames].reverse() }))).toThrow("kinema.digitize.v1");
  const frame = clip.frames[0];
  if (frame.status !== "captured") throw new Error("Expected captured fixture.");
  expect(() => parseDigitization(digitization({ ...clip, frames: [
    { ...frame, landmarks: { right_shoulder: { ...clicked(8, 9), yPx: 8 } } }, ...clip.frames.slice(1),
  ] }))).toThrow("kinema.digitize.v1");
  expect(() => parseDigitization(poseFixture())).toThrow("kinema.digitize.v1");
});

test("scoring uses the earlier tie, flags only deltas over 50 ms, and checks pixel, torso, and angle errors", () => {
  const score = scoreDigitizedClip(references(), parsePoseExport(poseFixture()));
  expect(score.frames.map(frame => frame.alignment)).toEqual([
    { timestampMs: 0, deltaMs: -50, absoluteDeltaMs: 50, over50Ms: false },
    { timestampMs: 100, deltaMs: -51, absoluteDeltaMs: 51, over50Ms: true },
    { timestampMs: 300, deltaMs: 50, absoluteDeltaMs: 50, over50Ms: false },
  ]);
  expect(landmarkError({ x: 50, y: 20 }, { x: 53, y: 24 }, 200, 100, 20)).toEqual({
    pixels: 5, torsoPercent: 25, normalized: Math.hypot(0.015, 0.04),
  });
  expect(score.frames[0].landmarks.find(row => row.name === "right_shoulder")?.errors).toMatchObject({ pixels: 5, torsoPercent: 25 });
  expect(score.frames[0].metrics.find(row => row.name === "kneeFlexion")).toMatchObject({ manual: 90, pose: 0, signedError: -90 });
  const report = digitizationReport([score]);
  expect(report.errors.find(row => row.name === "kneeFlexion")).toMatchObject({ planned: 3, eligible: 3,
    all: { n: 3, mae: 90 }, within50Ms: { n: 2, mae: 90 } });
});

test("nearest undetected samples and missing neutral baselines stay unavailable", () => {
  const input = poseFixture();
  input.frames[0] = { frameIndex: 0, timestampMs: 0, detected: false, landmarks: [] };
  const inf = scoreDigitizedClip(references(), parsePoseExport(input));
  expect(inf.frames[0]).toMatchObject({ reason: "pose_undetected", alignment: { timestampMs: 0 } });
  expect(inf.frames[1].metrics.find(row => row.name === "hipDrop")).toMatchObject({ pose: null, signedError: null });
  expect(inf.frames[1].landmarks.find(row => row.name === "left_ankle")).toMatchObject({ manualEligible: false, errors: null });
});

test("reports attempt failures even when all reference frames are pending", () => {
  const clip = references();
  clip.frames = clip.frames.map(({ label }) => ({ label, status: "pending" }));
  const score = scoreDigitizedClip(clip, "attempt_failed");
  const report = digitizationReport([score]);
  expect(report).toMatchObject({ plannedClips: 1, plannedFrames: 3, capturedFrames: 0, alignedFrames: 0,
    clips: [{ poseUnavailable: "attempt_failed" }] });
  expect(formatDigitizationMarkdown(report)).toContain(`Unavailable pose inputs for ${clip.clipId} (attempt_failed).`);
});
