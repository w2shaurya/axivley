export const videoAccept = ".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm";

export type ClipMetadata = {
  fileName: string;
  durationS: number;
  widthPx: number;
  heightPx: number;
};

export function videoBasename(name: string) {
  return name.split(/[\\/]/).at(-1)?.replace(/[\u0000-\u001f\u007f]/g, "").trim() || "video";
}

export function validateVideoFile(file: File) {
  if (!/\.(mp4|mov|webm)$/i.test(file.name)) {
    throw new Error("Choose an MP4, MOV, or WebM video.");
  }
  if (file.size === 0) throw new Error("This video file is empty.");
}

export function createVideoDecoder(url: string) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = url;
  return video;
}

export function releaseVideoDecoder(video: HTMLVideoElement) {
  video.pause();
  video.removeAttribute("src");
  video.load();
}

const readinessTimeoutMs = 15_000;
const seekToleranceS = 0.000_001;
const mediaError = "This browser could not decode the video. Try another MP4, MOV, or WebM file.";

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

export async function readClipMetadata(video: HTMLVideoElement, name: string, signal: AbortSignal): Promise<ClipMetadata> {
  await waitForVideo(video, () => video.readyState >= 1, signal, "The video took too long to open.");
  const { duration, videoWidth, videoHeight } = video;
  if (!Number.isFinite(duration) || duration <= 0 || videoWidth <= 0 || videoHeight <= 0) {
    throw new Error("This file has no video frames or a usable duration.");
  }
  return { fileName: videoBasename(name), durationS: duration, widthPx: videoWidth, heightPx: videoHeight };
}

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
