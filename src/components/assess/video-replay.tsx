"use client";

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { findNearestPoseFrame } from "@/lib/pose/find-nearest-pose-frame";
import { lowVisibility } from "@/lib/pose/quality";
import type { PoseFrame } from "@/lib/pose/types";
import { clampTimestamp } from "./analysis-view-model";
import { createPoseOverlay } from "./pose-overlay";
import type { ReplayClock } from "./replay-clock";
import { buttonClass } from "./workbench-styles";

const emptyFrames: readonly PoseFrame[] = [];

export type ReplayHandle = { seekToMs: (timestampMs: number) => void };
type ReplayProps = { url: string; result?: { frames: readonly PoseFrame[] }; clock: ReplayClock; ref: Ref<ReplayHandle> };

export function VideoReplay({ url, result, clock, ref }: ReplayProps) {
  const frames = result?.frames ?? emptyFrames;
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [duration, setDuration] = useState(0);
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showOverlay, setShowOverlay] = useState(true);
  const [error, setError] = useState("");
  const frame = findNearestPoseFrame(frames, timeMs);
  const updateTime = useCallback((timestampMs: number) => {
    setTimeMs(timestampMs);
    clock.publish(timestampMs);
  }, [clock]);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const overlay = createPoseOverlay(canvas, video);
    const update = (mediaTime = video.currentTime) => {
      const timestampMs = mediaTime * 1000;
      updateTime(timestampMs);
      overlay.draw(showOverlay && !video.seeking ? findNearestPoseFrame(frames, timestampMs) : undefined);
    };
    const sync = () => update();
    const resize = () => {
      overlay.resize();
      sync();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(video);
    let resolution: MediaQueryList;
    const updateResolution = () => {
      resolution?.removeEventListener("change", updateResolution);
      resolution = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
      resolution.addEventListener("change", updateResolution);
      resize();
    };
    updateResolution();
    const hasFrameCallback = typeof video.requestVideoFrameCallback === "function";
    const events = ["seeking", "seeked", "loadeddata", "ended"];
    if (!hasFrameCallback) events.push("timeupdate");
    events.forEach((event) => video.addEventListener(event, sync));
    let callback: number | undefined;
    const present = (_now: number, { mediaTime }: VideoFrameCallbackMetadata) => {
      if (!video.paused && !video.seeking) update(mediaTime);
      callback = video.requestVideoFrameCallback(present);
    };
    if (hasFrameCallback) callback = video.requestVideoFrameCallback(present);
    return () => {
      observer.disconnect();
      resolution.removeEventListener("change", updateResolution);
      events.forEach((event) => video.removeEventListener(event, sync));
      if (callback !== undefined) video.cancelVideoFrameCallback(callback);
    };
  }, [frames, showOverlay, updateTime]);

  const seekToMs = useCallback((timestampMs: number) => {
    const video = videoRef.current;
    if (!video) return;
    const target = clampTimestamp(timestampMs, video.duration * 1000);
    if (target === null) return;
    video.pause();
    video.currentTime = target / 1000;
    updateTime(target);
  }, [updateTime]);
  useImperativeHandle(ref, () => ({ seekToMs }), [seekToMs]);

  function step(direction: -1 | 1) {
    if (!frame || !result) return;
    const next = frames[frame.frameIndex + direction];
    if (next) seekToMs(next.timestampMs);
  }

  async function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) return video.pause();
    try {
      await video.play();
    } catch {
      setError("This clip could not play. Try reopening it.");
    }
  }

  const visibility = frame?.detected
    ? frame.landmarks.some((point) => point.visibility < lowVisibility) ? "Low-visibility landmarks" : "Pose detected"
    : frame ? "No pose detected" : "No pose samples";

  return (
    <section aria-label="Video replay" className="min-w-0 overflow-hidden rounded-panel border border-line bg-panel">
      <div className="relative bg-canvas">
        <video
          ref={videoRef}
          src={url}
          muted
          playsInline
          preload="auto"
          aria-label="Selected local video"
          className="block max-h-[58vh] min-h-32 w-full object-contain"
          onLoadedMetadata={(event) => {
            const seconds = event.currentTarget.duration;
            setDuration(Number.isFinite(seconds) && seconds > 0 ? seconds : 0);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setError("This browser could not decode the video. Try another file.")}
        />
        <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
      </div>
      <div className="grid gap-3 border-t border-line p-4">
        <label className="grid gap-1 text-sm">
          Video timeline
          <input
            type="range"
            min={0}
            max={duration || 1}
            step="any"
            disabled={!duration}
            value={timeMs / 1000}
            onChange={(event) => seekToMs(event.currentTarget.valueAsNumber * 1000)}
            className="w-full accent-accent focus-visible:outline-2 focus-visible:outline-accent"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass} disabled={!duration} onClick={togglePlayback}>{playing ? "Pause" : "Play"}</button>
          <button type="button" className={buttonClass} disabled={!frame || frame.frameIndex === 0} onClick={() => step(-1)}>Previous frame</button>
          <button type="button" className={buttonClass} disabled={!frame || frame.frameIndex >= frames.length - 1} onClick={() => step(1)}>Next frame</button>
          <label className="flex min-h-10 items-center gap-2 px-2 text-sm">
            <input type="checkbox" checked={showOverlay} disabled={!frames.length} onChange={(event) => setShowOverlay(event.currentTarget.checked)} className="accent-accent focus-visible:outline-2 focus-visible:outline-accent" />
            Show skeleton
          </label>
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-muted tabular-nums">
          <span>{(timeMs / 1000).toFixed(3)} s ({Math.round(timeMs)} ms)</span>
          {frame && <span>Frame {frame.frameIndex + 1} / {frames.length}</span>}
          <span>{visibility}</span>
        </div>
        {error && <p role="alert" className="text-sm text-stop">{error}</p>}
      </div>
    </section>
  );
}
