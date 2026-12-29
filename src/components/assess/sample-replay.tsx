/** Replays Axivley's synthetic front squat on the same clock as video sessions. */

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { findNearestPoseFrame } from "@/lib/pose/find-nearest-pose-frame";
import type { PoseExtractionResult } from "@/lib/pose/types";
import { clampTimestamp, formatTime } from "./analysis-view-model";
import type { FrontSquatReview } from "@/lib/assessment/types";
import { markedKnee } from "./front-squat-presentation";
import { SampleSkeleton } from "./sample-skeleton";
import type { ReplayClock } from "./replay-clock";
import type { ReplayHandle } from "./video-replay";
import { buttonClass } from "./workbench-styles";

/**
 * Animate the nearest synthetic pose from the shared clock. A seek pauses playback and publishes a
 * bounded time in milliseconds.
 */
export function SampleReplay({ result, clock, ref, front }: {
  front?: FrontSquatReview;
  result: PoseExtractionResult; clock: ReplayClock; ref: Ref<ReplayHandle>;
}) {
  const { frames, clip } = result;
  const durationMs = Math.round(clip.durationS * 1000);
  const [timeMs, setTimeMs] = useState(clock.read);
  const [playing, setPlaying] = useState(false);
  const animation = useRef<number>(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const frame = findNearestPoseFrame(frames, timeMs);
  const updateTime = useCallback((timestampMs: number) => {
    clock.publish(timestampMs);
    setTimeMs(timestampMs);
  }, [clock]);

  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  const seekToMs = useCallback((timestampMs: number) => {
    const target = clampTimestamp(timestampMs, durationMs);
    if (target === null) return;
    cancelAnimationFrame(animation.current);
    setPlaying(false);
    updateTime(target);
  }, [durationMs, updateTime]);
  useImperativeHandle(ref, () => ({ seekToMs }), [seekToMs]);

  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - clock.read();
    function advance(now: number) {
      const time = Math.min(durationMs, Math.max(0, Math.round(now - start)));
      updateTime(time);
      if (time === durationMs) setPlaying(false);
      else animation.current = requestAnimationFrame(advance);
    }
    animation.current = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(animation.current);
  }, [clock, durationMs, playing, updateTime]);

  function step(offset: -1 | 1) {
    const next = frame && frames[frame.frameIndex + offset];
    if (next) seekToMs(next.timestampMs);
  }

  return (
    <section aria-labelledby="sample-replay-title" className="min-w-0 rounded-panel border border-line bg-panel">
      <header className="border-b border-line p-4">
        <h2 id="sample-replay-title" ref={heading} tabIndex={-1} className="font-semibold focus-visible:outline-offset-4 focus-visible:outline-2 focus-visible:outline-accent">Squat replay</h2>
      </header>
      <div className="bg-canvas p-2">
        <SampleSkeleton frame={frame} kneeSide={markedKnee(front, frame?.timestampMs)} width={clip.widthPx} height={clip.heightPx} />
      </div>
      <div className="grid gap-3 border-t border-line p-4">
        <label className="grid gap-1 text-sm">
          Sample timeline
          <input type="range" min={0} max={durationMs} step={1} value={timeMs} aria-valuetext={formatTime(timeMs)}
            className="w-full accent-accent focus-visible:outline-offset-4 focus-visible:outline-2 focus-visible:outline-accent"
            onChange={event => seekToMs(event.currentTarget.valueAsNumber)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} onClick={() => {
            if (playing) seekToMs(clock.read());
            else {
              if (timeMs >= durationMs) updateTime(0);
              setPlaying(true);
            }
          }}>{playing ? "Pause" : "Play"}</button>
          <button type="button" className={buttonClass} onClick={() => seekToMs(0)}>Replay from start</button>
          <button type="button" className={buttonClass} onClick={() => step(-1)} disabled={!frame || frame.frameIndex === 0}>Previous frame</button>
          <button type="button" className={buttonClass} onClick={() => step(1)} disabled={!frame || frame.frameIndex === frames.length - 1}>Next frame</button>
        </div>
        <p className="font-mono text-xs text-muted tabular-nums">
          {formatTime(timeMs)} ({timeMs} ms){frame && ` · Frame ${frame.frameIndex + 1} / ${frames.length}`}
        </p>
      </div>
    </section>
  );
}
