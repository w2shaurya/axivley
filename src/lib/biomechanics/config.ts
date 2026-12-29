/**
 * Defines Axivley's versioned measurement settings for visibility, filtering, view checks and
 * cycle detection.
 */

import { lowVisibility } from "@/lib/pose/quality";

export type CycleThresholds = Readonly<{ entry: number; returnBand: number }>;

const settings = {
  configVersion: "8.6",
  minVisibility: lowVisibility,
  minLengthPx: 1e-6,
  maxGapMs: 150,
  smoothingMs: 367,
  minWindow: 5,
  minTorsoCoverage: 0.5,
  minViewAgreement: 0.75,
  frontShoulderMin: 0.55,
  frontHipMin: 0.35,
  sideShoulderMax: 0.35,
  sideHipMax: 0.25,
  minCueRatio: 0.05,
  minCueAgreement: 0.75,
  minCueFrames: 5,
  baselineMs: 500,
  baselineQuantile: 0.1,
  squatPct: Object.freeze<CycleThresholds>({ entry: 12, returnBand: 5 }),
  kneeOffsetMinHipDropPct: 15,
  armDeg: Object.freeze<CycleThresholds>({ entry: 35, returnBand: 15 }),
  minDurationMs: 500,
  debounceMs: 250,
  medialHighlightPct: 10,
  minTraceCoverage: 0.8,
};

export type BiomechanicsConfig = Readonly<typeof settings>;
export const defaultConfig: BiomechanicsConfig = Object.freeze(settings);
