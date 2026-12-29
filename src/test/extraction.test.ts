/**
 * Checks Axivley's requested inference grid against irregular decoder times and repeated frame
 * presentations.
 */

import { afterEach, expect, test, vi } from "vitest";
import { buildPoseExport } from "@/lib/benchmark/exportPose";
import { parsePoseExport } from "@/lib/benchmark/readPose";
import { extractPose } from "@/lib/pose/extract-pose";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import { observeDecoder } from "@/lib/video/decoder-diagnostics";

const { detectForVideo, close } = vi.hoisted(() => ({
  detectForVideo: vi.fn<(video: HTMLVideoElement, timestampMs: number) => { landmarks: []; worldLandmarks: [] }>()
    .mockReturnValue({ landmarks: [], worldLandmarks: [] }),
  close: vi.fn(),
}));

vi.mock("@mediapipe/tasks-vision", () => ({
  FilesetResolver: { forVisionTasks: vi.fn(async () => ({})) },
  PoseLandmarker: { createFromOptions: vi.fn(async () => ({ detectForVideo, close })) },
}));

afterEach(() => {
  delete window.__kinemaBenchmarkDecoder;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("samples callback mediaTime and counts only consecutive repeated presentations", () => {
  const video = document.createElement("video");
  const publish = vi.fn();
  window.__kinemaBenchmarkDecoder = publish;
  let callback: VideoFrameRequestCallback | undefined;
  video.requestVideoFrameCallback = vi.fn(fn => {
    callback = fn;
    return 1;
  });
  video.cancelVideoFrameCallback = vi.fn();
  const observer = observeDecoder(video)!;
  for (const [index, mediaTime] of [0, 0, undefined, 0, 0.125].entries()) {
    const record = observer.beforeSeek(index * 33);
    callback?.(0, { mediaTime } as VideoFrameCallbackMetadata);
    record(index === 2 ? null : index / 32);
  }
  observer.finish();
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledTimes(5);
  expect(publish).toHaveBeenCalledWith({
    repeatedPresentedFrameCount: 1, missingPresentationTimestampCount: 1,
    samples: [
      { requestedMs: 0, mediaClockMs: 0, presentedMs: 0, presentedMinusRequestedMs: 0 },
      { requestedMs: 33, mediaClockMs: 31.25, presentedMs: 0, presentedMinusRequestedMs: -33 },
      { requestedMs: 66, mediaClockMs: null, presentedMs: null, presentedMinusRequestedMs: null },
      { requestedMs: 99, mediaClockMs: 93.75, presentedMs: 0, presentedMinusRequestedMs: -99 },
      { requestedMs: 132, mediaClockMs: 125, presentedMs: 125, presentedMinusRequestedMs: -7 },
    ],
  });
});

test.each(["unsupported", "silent", "throws"])("uses null presentation timestamps for %s callbacks", mode => {
  const video = document.createElement("video");
  const publish = vi.fn();
  window.__kinemaBenchmarkDecoder = publish;
  if (mode !== "unsupported") {
    video.requestVideoFrameCallback = () => {
      if (mode === "throws") throw new Error("Unavailable");
      return 0;
    };
    video.cancelVideoFrameCallback = vi.fn();
  }
  const observer = observeDecoder(video)!;
  observer.beforeSeek(33)(0.033);
  observer.finish();
  expect(publish).toHaveBeenCalledWith({
    repeatedPresentedFrameCount: 0, missingPresentationTimestampCount: 1,
    samples: [{ requestedMs: 33, mediaClockMs: 33, presentedMs: null, presentedMinusRequestedMs: null }],
  });
});

test("repeated and irregular decoder times leave inference and pose v1 on the requested grid", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  const video = document.createElement("video");
  const create = document.createElement.bind(document);
  const observedAfterSeek = [0, 0.071, NaN, 0.071, 0.071, 0.194];
  let observedTime = 0;
  const setTime = vi.fn(() => { observedTime = observedAfterSeek[setTime.mock.calls.length - 1]; });
  Object.defineProperties(video, {
    duration: { value: 0.2 + 0.000001 }, videoWidth: { value: 640 }, videoHeight: { value: 480 },
    readyState: { value: 2 }, pause: { value: vi.fn() }, load: { value: vi.fn() },
    currentTime: { get: () => observedTime, set: setTime },
  });
  vi.spyOn(document, "createElement").mockImplementation((tag, options) => tag === "video" ? video : create(tag, options));
  const onProgress = vi.fn();
  const result = await extractPose({ url: "blob:synthetic", fileName: "synthetic.mp4",
    protocol: { movement: "squat", requestedView: "side" }, signal: new AbortController().signal, onProgress });

  expect(result.timing).toEqual({ observedMediaTimesS: [0, 0, 0.071, null, 0.071, 0.071, 0.194], repeatedMediaTimeCount: 2 });
  const requestedMs = [0, 33, 67, 100, 133, 167, 200];
  expect(detectForVideo.mock.calls.map(([, time]) => time)).toEqual(requestedMs);
  expect(result.frames.map(({ frameIndex }) => frameIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  expect(onProgress.mock.calls.map(([progress]) => progress.completed)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  expect(close).toHaveBeenCalledOnce();
  const exportPayload = buildPoseExport(result, evaluatePoseQuality(result));
  expect(exportPayload).not.toHaveProperty("timing");
  expect(parsePoseExport(exportPayload).frames.map(({ timestampMs }) => timestampMs)).toEqual(requestedMs);
});
