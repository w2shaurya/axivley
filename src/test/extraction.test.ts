import { afterEach, expect, test, vi } from "vitest";
import { buildPoseExport } from "@/lib/benchmark/exportPose";
import { parsePoseExport } from "@/lib/benchmark/readPose";
import { extractPose } from "@/lib/pose/extract-pose";
import { evaluatePoseQuality } from "@/lib/pose/quality";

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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
