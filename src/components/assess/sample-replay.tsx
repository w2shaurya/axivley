import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { findNearestPoseFrame } from "@/lib/pose/find-nearest-pose-frame";
import { isInFrame } from "@/lib/pose/image-support";
import { lowVisibility } from "@/lib/pose/quality";
import type { PoseExtractionResult, PoseFrame } from "@/lib/pose/types";
import { syntheticSampleLabel } from "@/lib/sample/source";
import { clampTimestamp, formatTime } from "./analysis-view-model";
import { poseConnections } from "./pose-overlay";
import type { ReplayClock } from "./replay-clock";
import type { ReplayHandle } from "./video-replay";
import { buttonClass } from "./workbench-styles";

function SampleSkeleton({ frame, width, height }: { frame: PoseFrame | undefined; width: number; height: number }) {
  const points = frame?.detected ? frame.landmarks.map(point => isInFrame(point) && point.visibility >= lowVisibility
    ? { x: point.x * width, y: point.y * height } : null) : [];
  const leftShoulder = points[11], rightShoulder = points[12], leftEar = points[7], rightEar = points[8];
  const head = leftShoulder && rightShoulder && leftEar && rightEar
    ? { x: (leftShoulder.x + rightShoulder.x) / 2, y: (leftEar.y + rightEar.y) / 2, shoulders: (leftShoulder.y + rightShoulder.y) / 2 }
    : null;
  return (
    <svg aria-hidden="true" viewBox="335 160 410 805" className="mx-auto block h-[min(52vh,26rem)] w-full text-accent">
      <path d="M350 908h380" stroke="currentColor" strokeOpacity=".35" strokeWidth="2" />
      <g stroke="currentColor" strokeWidth="5" strokeLinecap="round">
        {head && <>
          <circle cx={head.x} cy={head.y} r="29" fill="none" />
          <line x1={head.x} y1={head.y + 29} x2={head.x} y2={head.shoulders} />
        </>}
        {poseConnections.map(([a, b]) => {
          const start = points[a], end = points[b];
          return a >= 11 && b >= 11 && start && end ? <line key={`${a}-${b}`} x1={start.x} y1={start.y} x2={end.x} y2={end.y} /> : null;
        })}
      </g>
      <g fill="currentColor">
        {points.map((point, index) => index >= 11 && point ? <circle key={index} cx={point.x} cy={point.y} r="7" /> : null)}
      </g>
    </svg>
  );
}

export function SampleReplay({ result, clock, ref }: {
  result: PoseExtractionResult; clock: ReplayClock; ref: Ref<ReplayHandle>;
}) {
  const { frames, clip } = result;
  const durationMs = Math.round(clip.durationS * 1000);
  const [timeMs, setTimeMs] = useState(0);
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
        <p className="text-xs font-medium text-accent">{syntheticSampleLabel}</p>
        <h2 id="sample-replay-title" ref={heading} tabIndex={-1} className="font-semibold focus-visible:outline-2 focus-visible:outline-accent">Squat replay</h2>
      </header>
      <div className="bg-canvas p-2">
        <SampleSkeleton frame={frame} width={clip.widthPx} height={clip.heightPx} />
      </div>
      <div className="grid gap-3 border-t border-line p-4">
        <label className="grid gap-1 text-sm">
          Sample timeline
          <input type="range" min={0} max={durationMs} step={1} value={timeMs} aria-valuetext={formatTime(timeMs)}
            className="w-full accent-accent focus-visible:outline-2 focus-visible:outline-accent"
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
