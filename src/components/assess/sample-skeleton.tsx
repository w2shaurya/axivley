import { isInFrame } from "@/lib/pose/image-support";
import { lowVisibility } from "@/lib/pose/quality";
import type { PoseFrame } from "@/lib/pose/types";
import { poseConnections } from "./pose-overlay";

export function SampleSkeleton({ frame, width, height, variant = "replay" }: {
  frame: PoseFrame | undefined; width: number; height: number; variant?: "preview" | "replay";
}) {
  const preview = variant === "preview";
  const points = frame?.detected ? frame.landmarks.map(point => isInFrame(point) && point.visibility >= lowVisibility
    ? { x: point.x * width, y: point.y * height } : null) : [];
  const leftShoulder = points[11], rightShoulder = points[12], leftEar = points[7], rightEar = points[8];
  const head = leftShoulder && rightShoulder && leftEar && rightEar
    ? { x: (leftShoulder.x + rightShoulder.x) / 2, y: (leftEar.y + rightEar.y) / 2, shoulders: (leftShoulder.y + rightShoulder.y) / 2 }
    : null;
  return (
    <svg aria-hidden="true" viewBox={preview ? "335 260 410 705" : "335 160 410 805"}
      className={preview ? "w-full text-accent" : "mx-auto block h-[min(52vh,26rem)] w-full text-accent"}>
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
    </svg>
  );
}
