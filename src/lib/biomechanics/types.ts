import type { PoseProtocol } from "@/lib/pose/types";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import type { ProtocolKey } from "@/lib/pose/protocols";
import type { BiomechanicsConfig } from "./config";

export type Side = "left" | "right";
export type MeasuredSide = Side | "none";
export type Facing = Side | "unknown";
export type TrackingSource = Side | "bilateral";
export type Point = { x: number; y: number };
export type PixelFrame = readonly (Point | null)[];
export type Sample = number | null;
type View = PoseProtocol["requestedView"];
export type ViewUncertainty = "low_torso_coverage" | "oblique" | "inconsistent" | "front_back_ambiguous";
export type ViewCheck = Pick<PoseProtocol, "requestedView"> & {
  shoulderRatio: Sample;
  hipRatio: Sample;
  torsoCoverage: number;
  viewAgreement: number;
} & (
  | { status: "matched" | "adapted"; detectedView: View; effectiveView: View;
      effectiveProtocol: ProtocolKey; metricEligibility: "protocol" }
  | { status: "conflict"; detectedView: View; effectiveView: null;
      effectiveProtocol: null; metricEligibility: "capture_only" }
  | { status: "uncertain"; detectedView: "uncertain"; reason: ViewUncertainty; effectiveView: null;
      effectiveProtocol: null; metricEligibility: "count_only" | "capture_only" }
);

export type Rep = {
  repIndex: number;
  startMs: number;
  peakOrBottomMs: number;
  endMs: number;
  durationMs: number;
  peakValue: Sample;
  status: "complete" | "partial";
};

export type Series = {
  id: string;
  label: string;
  units: "°" | "%" | "pp";
  raw: Sample[];
  smoothed: Sample[];
  timestampsMs: number[];
  reducedConfidenceMs: number[];
};

export type RepValue = { repIndex: number; value: Sample; timestampMs: Sample };
export type SummaryMetric = {
  id: string;
  label: string;
  units: Series["units"] | "ms";
  convention: string;
  repValues: RepValue[];
} & (
  | { status: "available" | "partial"; value: number }
  | { status: "unavailable"; value: null }
);

export type Highlight = { seriesId: string; frameIndex: number; timestampMs: number; value: number };
export type ArmComparisonSupport = { eligibleReps: number[]; sideEligibleReps: Record<Side, number> };
export type AnalysisReason = PoseQualitySummary["reasons"][number] | "invalid_input" |
  "uncertain_view" | "arm_view_conflict" | "no_measured_side" | "unknown_facing" |
  "insufficient_trace" | "invalid_baseline" | "low_wrist_visibility" |
  "incomplete_measurement" | "partial_rep";

export type MovementAnalysisResult = PoseProtocol & {
  configVersion: string;
  assessmentStatus: "assessed" | "partial" | "unable_to_assess";
  reasons: AnalysisReason[];
  limitations: string[];
  viewCheck: ViewCheck;
  intendedArmPlane: "frontal" | "sagittal" | null;
  viewAdaptationNotice: string | null;
  measuredSide: MeasuredSide;
  facingDirection: Facing;
  trackingSource: TrackingSource | "none";
  reps: Rep[];
  series: Series[];
  summaryMetrics: SummaryMetric[];
  highlights: Highlight[];
  armComparison?: ArmComparisonSupport;
} & (
  | { countEligible: true; completeRepCount: number }
  | { countEligible: false; completeRepCount: null }
);

export type Context = {
  frames: PixelFrame[];
  outOfFrame?: ReadonlySet<number>[];
  timestampsMs: number[];
  frameIndices: number[];
  fps: number;
  config: BiomechanicsConfig;
  facing: Facing;
};

export type Measures = Pick<MovementAnalysisResult, "reps" | "series" | "summaryMetrics" | "highlights" | "armComparison"> & {
  trackingSource?: TrackingSource;
  limitations?: string[];
};
export type MeasurementError = { error: "insufficient_trace" | "invalid_baseline" };
export type Pipeline = MeasurementError | Measures;
