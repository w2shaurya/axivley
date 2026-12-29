/** Draws Axivley's synthetic pose and knee reference in SVG. */

import { isInFrame } from "@/lib/pose/image-support";
import { joints } from "@/lib/biomechanics/geometry";
import { lowVisibility } from "@/lib/pose/quality";
import type { PoseFrame } from "@/lib/pose/types";
import { poseConnections } from "./pose-overlay";

/**
 * Scale normalized landmarks into image pixels. Skip cropped or low-visibility points and draw the
 * knee reference only when both endpoints are present.
 */
export function SampleSkeleton({ frame, width, height, variant = "replay", kneeSide }: {
  frame: PoseFrame | undefined; width: number; height: number; variant?: "preview" | "replay";
  kneeSide?: keyof typeof joints;
}) {
  const preview = variant === "preview";
  const points = frame?.detected ? frame.landmarks.map(point => isInFrame(point) && point.visibility >= lowVisibility
    ? { x: point.x * width, y: point.y * height } : null) : [];
  const leftShoulder = points[11], rightShoulder = points[12], leftEar = points[7], rightEar = points[8];
  const knee = kneeSide && points[joints[kneeSide].knee];
  const ankle = kneeSide && points[joints[kneeSide].ankle];
  const head = leftShoulder && rightShoulder && leftEar && rightEar
    ? { x: (leftShoulder.x + rightShoulder.x) / 2, y: (leftEar.y + rightEar.y) / 2, shoulders: (leftShoulder.y + rightShoulder.y) / 2 }
    : null;
  return (
    <svg aria-hidden="true" viewBox={preview ? "335 260 410 705" : "335 160 410 805"}
      className={preview ? "w-full text-accent" : "mx-auto block h-64 sm:h-[min(45vh,24rem)] w-full text-accent"}>
      <path d="M350 908h380" stroke="currentColor" strokeOpacity=".7" strokeWidth="2" />
      <g stroke="currentColor" strokeWidth={preview ? 9 : 5} strokeLinecap="round">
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
        {points.map((point, index) => index >= 11 && point ? <circle key={index} cx={point.x} cy={point.y} r={preview ? 10 : 7} /> : null)}
      </g>
      {knee && ankle && <g className="text-ink" stroke="currentColor" fill="none">
        <line x1={ankle.x} x2={ankle.x} y1={knee.y} y2={ankle.y} strokeWidth="4" strokeDasharray="10 9" opacity=".7" />
        <circle cx={ankle.x} cy={ankle.y} r="13" strokeWidth="4" />
        <circle cx={knee.x} cy={knee.y} r="19" strokeWidth="6" className="fill-panel" />
      </g>}
    </svg>
  );
}
