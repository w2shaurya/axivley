/** Runs Axivley's local MediaPipe extraction on a paused browser video decoder. */

import type { PoseLandmarker, PoseLandmarkerResult } from "@mediapipe/tasks-vision";
import { dependencies } from "../../../package.json";
import { observeDecoder } from "@/lib/video/decoder-diagnostics";
import { createVideoDecoder, readClipMetadata, releaseVideoDecoder, seekVideoFrame } from "@/lib/video/local-video";
import { defaultSampleFps, getSampleSchedule } from "@/lib/video/sample-schedule";
import type { PoseExtractionResult, PoseFrame, PoseLandmarkPoint, PoseProtocol } from "./types";

const modelFileName = "pose_landmarker_full.task";
const wasmPath = "/mediapipe/wasm";
const modelPath = `/mediapipe/models/${modelFileName}`;
type Delegate = PoseExtractionResult["model"]["delegate"];
type Vision = typeof import("@mediapipe/tasks-vision");
type Fileset = Awaited<ReturnType<Vision["FilesetResolver"]["forVisionTasks"]>>;

let visionPromise: Promise<{ vision: Vision; fileset: Fileset }> | undefined;
let extractionTail: Promise<void> = Promise.resolve();

export type ExtractionProgress = { completed: number; total: number; elapsedMs: number };
type ExtractionOptions = {
  url: string;
  fileName: string;
  protocol: PoseProtocol;
  sampleFps?: number;
  signal: AbortSignal;
  onProgress: (progress: ExtractionProgress) => void;
};

/** Cache the runtime and clear a failed initialization so a later extraction can retry. */
function getVision() {
  visionPromise ??= import("@mediapipe/tasks-vision").then(async (vision) => ({
    vision,
    fileset: await vision.FilesetResolver.forVisionTasks(wasmPath),
  })).catch((error) => {
    visionPromise = undefined;
    throw error;
  });
  return visionPromise;
}

/** Start a fresh video tracker for each clip, preferring GPU and falling back to CPU unless canceled. */
async function startLandmarker(signal: AbortSignal) {
  const started = performance.now();
  try {
    const { vision, fileset } = await getVision();
    const response = await fetch(modelPath, { signal, redirect: "error" });
    if (!response.ok) throw new Error(`Pose model HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    const create = (delegate: Delegate) => vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetBuffer: bytes, delegate },
      canvas: document.createElement("canvas"),
      runningMode: "VIDEO",
      numPoses: 1,
    });
    signal.throwIfAborted();
    let delegate: Delegate = "GPU";
    const landmarker = await create(delegate).catch(() => {
      signal.throwIfAborted();
      delegate = "CPU";
      return create(delegate);
    });
    if (signal.aborted) {
      landmarker.close();
      signal.throwIfAborted();
    }
    return { landmarker, delegate, modelLoadMs: performance.now() - started };
  } catch (error) {
    signal.throwIfAborted();
    throw new Error("The pose model could not start. Reload this page and try again.", { cause: error });
  }
}

type SdkPoint = Omit<PoseLandmarkPoint, "presence"> & { presence?: number };
/**
 * Require all 33 finite landmarks. Preserve missing presence as null and keep the source
 * coordinate frame.
 */
function points(input: readonly SdkPoint[] | undefined) {
  if (input?.length !== 33) return undefined;
  if (input.some(({ x, y, z, visibility }) => ![x, y, z, visibility].every(Number.isFinite))) return undefined;
  return input.map(({ x, y, z, visibility, presence }) => ({
    x, y, z, visibility, presence: typeof presence === "number" && Number.isFinite(presence) ? presence : null,
  }));
}

function poseFrame(result: PoseLandmarkerResult, frameIndex: number, timestampMs: number): PoseFrame {
  const landmarks = points(result.landmarks[0]);
  if (!landmarks) return { frameIndex, timestampMs, detected: false, landmarks: [] };
  const worldLandmarks = points(result.worldLandmarks[0]);
  return { frameIndex, timestampMs, detected: true, landmarks, ...(worldLandmarks && { worldLandmarks }) };
}

/**
 * Seek in seconds and run inference at requested integer milliseconds. Keep observed decoder times
 * separate and release resources on exit.
 */
async function runExtraction({
  signal, onProgress, protocol, url, fileName, sampleFps = defaultSampleFps,
}: ExtractionOptions): Promise<PoseExtractionResult> {
  signal.throwIfAborted();
  const started = performance.now();
  const video = createVideoDecoder(url);
  let landmarker: PoseLandmarker | undefined;
  try {
    const clip = await readClipMetadata(video, fileName, signal);
    const schedule = getSampleSchedule(clip.durationS, sampleFps);
    const report = (completed: number) => onProgress({ completed, total: schedule.count, elapsedMs: performance.now() - started });
    report(0);
    const model = await startLandmarker(signal);
    landmarker = model.landmarker;
    const frames: PoseFrame[] = [];
    const observedMediaTimesS: (number | null)[] = [];
    let repeatedMediaTimeCount = 0;
    let inferenceMs = 0;
    const diagnostics = observeDecoder(video);

    for (let index = 0; index < schedule.count; index++) {
      const { timeS, timestampMs } = schedule.at(index);
      const record = diagnostics?.beforeSeek(timestampMs);
      const observedTimeS = await seekVideoFrame(video, timeS, signal);
      record?.(observedTimeS);
      signal.throwIfAborted();
      if (observedTimeS !== null && observedTimeS === observedMediaTimesS.at(-1)) repeatedMediaTimeCount++;
      observedMediaTimesS.push(observedTimeS);
      const before = performance.now();
      const result = landmarker.detectForVideo(video, timestampMs);
      inferenceMs += performance.now() - before;
      frames.push(poseFrame(result, index, timestampMs));
      report(frames.length);
      // Browsers need a task boundary to paint and handle Cancel between synchronous calls.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    signal.throwIfAborted();
    diagnostics?.finish();
    return {
      clip: { ...clip, ...protocol, sampleFps, sampledFrameCount: frames.length },
      model: {
        packageVersion: dependencies["@mediapipe/tasks-vision"],
        modelFileName,
        delegate: model.delegate,
        modelLoadMs: model.modelLoadMs,
        inferenceMs,
        effectiveFps: inferenceMs > 0 ? frames.length * 1000 / inferenceMs : 0,
      },
      frames,
      timing: { observedMediaTimesS, repeatedMediaTimeCount },
    };
  } finally {
    try {
      landmarker?.close();
    } finally {
      releaseVideoDecoder(video);
    }
  }
}

/**
 * Queue a cancellable extraction behind any active tracker. A rejected run does not block the next
 * clip.
 */
export function extractPose(options: ExtractionOptions) {
  // Keep graph initialization serial when a clip is cleared or replaced during startup.
  const run = extractionTail.then(() => runExtraction(options));
  extractionTail = run.then(() => undefined, () => undefined);
  return run;
}
