/** Handles Axivley's browser-local file checks, decoder lifecycle and frame seeks. */

export const videoAccept = ".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm";

export type ClipMetadata = {
  fileName: string;
  durationS: number;
  widthPx: number;
  heightPx: number;
};

/** Strip directory components and control characters before displaying or exporting a clip name. */
export function videoBasename(name: string) {
  return name.split(/[\\/]/).at(-1)?.replace(/[\u0000-\u001f\u007f]/g, "").trim() || "video";
}

/** Reject unsupported extensions and empty files before the browser attempts decoding. */
export function validateVideoFile(file: File) {
  if (!/\.(mp4|mov|webm)$/i.test(file.name)) {
    throw new Error("Choose an MP4, MOV, or WebM video.");
  }
  if (file.size === 0) throw new Error("This video file is empty.");
}

/** Prepare a muted inline decoder for a local URL without starting playback. */
export function createVideoDecoder(url: string) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  return video;
}

/** Pause and detach the source so the browser can release decoder resources. */
export function releaseVideoDecoder(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute("src");
  video.load();
}

const readinessTimeoutMs = 15_000;
const seekToleranceS = 0.000_001;
const mediaError = "This browser could not decode the video. Try another MP4, MOV, or WebM file.";

/**
 * Register readiness and cancellation handlers before initiating a seek. Clean up after success,
 * error or timeout.
 */
function waitForVideo(
  video: HTMLVideoElement,
  ready: () => boolean,
  signal: AbortSignal,
  timeoutMessage: string,
  begin?: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    const events = ["loadedmetadata", "loadeddata", "canplay", "seeked"] as const;
    const timer = setTimeout(() => finish(new Error(timeoutMessage)), readinessTimeoutMs);
    function finish(error?: unknown) {
      clearTimeout(timer);
      for (const event of events) video.removeEventListener(event, check);
      video.removeEventListener("error", failed);
      signal.removeEventListener("abort", aborted);
      if (error !== undefined) reject(error);
      else resolve();
    }
    function check() {
      if (video.error) failed();
      else if (ready()) finish();
    }
    function failed() { finish(new Error(mediaError)); }
    function aborted() { finish(signal.reason); }

    if (signal.aborted) return aborted();
    for (const event of events) video.addEventListener(event, check);
    video.addEventListener("error", failed);
    signal.addEventListener("abort", aborted, { once: true });
    try {
      if (!video.error) begin?.();
      check();
    } catch (error) {
      finish(error);
    }
  });
}

/** Wait for metadata and require a positive finite duration in seconds and usable pixel dimensions. */
export async function readClipMetadata(video: HTMLVideoElement, name: string, signal: AbortSignal): Promise<ClipMetadata> {
  await waitForVideo(video, () => video.readyState >= 1, signal, "The video took too long to open.");
  const { duration, videoWidth, videoHeight } = video;
  if (!Number.isFinite(duration) || duration <= 0 || videoWidth <= 0 || videoHeight <= 0) {
    throw new Error("This file has no video frames or a usable duration.");
  }
  return { fileName: videoBasename(name), durationS: duration, widthPx: videoWidth, heightPx: videoHeight };
}

/**
 * Seek in seconds and wait for decoded data. Return the observed media clock in seconds or null if
 * it is non-finite.
 */
export async function seekVideoFrame(video: HTMLVideoElement, targetS: number, signal: AbortSignal) {
  const atTarget = () => Math.abs(video.currentTime - targetS) <= seekToleranceS;
  const seekNeeded = !atTarget();
  await waitForVideo(
    video,
    () => !video.seeking && video.readyState >= 2,
    signal,
    "The video took too long to decode a frame.",
    seekNeeded ? () => { video.currentTime = targetS; } : undefined,
  );
  const observedTimeS = video.currentTime;
  return Number.isFinite(observedTimeS) ? observedTimeS : null;
}
