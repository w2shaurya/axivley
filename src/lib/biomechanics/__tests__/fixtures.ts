import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult, PoseLandmarkPoint, PoseProtocol } from "@/lib/pose/types";
import { analyzePoseExtraction } from "../analyze";
import { defaultConfig, type BiomechanicsConfig } from "../config";
import type { Side } from "../types";

type Options = {
  landscape?: boolean;
  mirror?: boolean;
  near?: Side;
  facing?: Side;
  count?: number;
  motion?: (index: number) => number;
  lean?: (index: number) => number;
  shift?: number;
  depth?: (index: number) => number;
};

export const centers = [60, 150, 240];

// The quadratic neighborhoods give each peak an exact value after quadratic filtering.
export function motion(i: number) {
  const distance = Math.min(...centers.map(c => Math.abs(c - i))) / 36;
  if (distance >= 1) return 0;
  return distance < 0.5 ? 1 - 2 * distance ** 2 : 2 * (1 - distance) ** 2;
}

export function fixture(movement: PoseProtocol["movement"], requestedView: PoseProtocol["requestedView"],
  options: Options = {}): PoseExtractionResult {
  const widthPx = options.landscape ? 1920 : 1080, heightPx = options.landscape ? 1080 : 1920;
  const count = options.count ?? 301;
  const frames = Array.from({ length: count }, (_, frameIndex) => {
    const landmarks = pose(frameIndex, movement, requestedView, options, widthPx, heightPx);
    return { frameIndex, timestampMs: Math.round(frameIndex * 1000 / 30), detected: true as const, landmarks };
  });
  return {
    clip: { fileName: "synthetic.mp4", durationS: count / 30, widthPx, heightPx, movement, requestedView,
      sampleFps: 30, sampledFrameCount: count },
    model: { packageVersion: "0.10.35", modelFileName: "synthetic.task", delegate: "CPU",
      modelLoadMs: 0, inferenceMs: 0, effectiveFps: 30 },
    frames,
  };
}

function pose(i: number, movement: PoseProtocol["movement"], view: PoseProtocol["requestedView"],
  options: Options, width: number, height: number) {
  const front = view === "front", squat = movement === "squat", d = options.facing === "left" ? -1 : 1;
  const point = (x: number, y: number, visibility = 0.95): PoseLandmarkPoint => ({
    x: (options.mirror ? width - x : x) / width, y: y / height, z: 0, visibility, presence: null,
  });
  const points = Array.from({ length: 33 }, () => point(540, 200, 0));
  const wave = options.motion ?? motion, m = wave(i), rad = Math.PI / 180;
  const y = 500 + (squat ? (options.depth?.(i) ?? 120) * m : 0);
  const lean = (options.lean?.(i) ?? 30 * m) * rad;
  for (const k of [0, 1]) {
    const side = k === 0 ? "left" : "right", sign = k === 0 ? 1 : -1;
    const v = front || side === (options.near ?? "right") ? 0.98 : 0.65;
    const ax = 540 + (front ? 60 : 8) * sign, hx = ax + (options.shift ?? 0) * m;
    const sx = front ? hx + 20 * sign : hx + d * 240 * Math.sin(lean);
    const sy = y - (front ? 240 : 240 * Math.cos(lean));
    const angle = squat ? 0 : (k === 0 ? 162 : 150) * wave(front && k === 0 ? i - 6 : i) * rad;
    const kx = front ? ax + k * 18 * m : ax + d * (900 - y) / 2 * Math.tan(95 * m * rad / 2);
    points[11 + k] = point(sx, sy, v);
    points[13 + k] = point(sx + sign * 100 * Math.sin(angle), sy + 100 * Math.cos(angle), v);
    points[15 + k] = point(sx + sign * 180 * Math.sin(angle), sy + 180 * Math.cos(angle), v);
    points[23 + k] = point(hx, y, v);
    points[25 + k] = point(kx, (900 + y) / 2, v);
    points[27 + k] = point(ax, 900, v);
    points[29 + k] = point(ax - d * 15, 900, v);
    points[31 + k] = point(ax + d * 55, 900, v);
    points[7 + k] = point(sx, sy - 60, v);
    if (side === (options.near ?? "right")) points[0] = point(sx + d * 40, sy - 60);
  }
  return points;
}

export function run(input: PoseExtractionResult, config: BiomechanicsConfig = defaultConfig) {
  return analyzePoseExtraction(input, evaluatePoseQuality(input), config);
}

export function obscure(input: PoseExtractionResult, indices: number[], start = 0, end = input.frames.length) {
  for (const frame of input.frames.slice(start, end)) {
    if (frame.detected) for (const index of indices) frame.landmarks[index].visibility = 0.1;
  }
}
