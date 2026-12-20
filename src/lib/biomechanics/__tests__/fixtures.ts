import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult } from "@/lib/pose/types";
import { analyzePoseExtraction } from "../analyze";
import { defaultConfig, type BiomechanicsConfig } from "../config";

export { centers, fixture, motion } from "@/lib/benchmark/synthetic-pose";

export function run(input: PoseExtractionResult, config: BiomechanicsConfig = defaultConfig) {
  return analyzePoseExtraction(input, evaluatePoseQuality(input), config);
}

export function obscure(input: PoseExtractionResult, indices: number[], start = 0, end = input.frames.length) {
  for (const frame of input.frames.slice(start, end)) {
    if (frame.detected) for (const index of indices) frame.landmarks[index].visibility = 0.1;
  }
}
