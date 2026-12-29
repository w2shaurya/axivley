/**
 * Defines Axivley's rule outcomes, measurement evidence and replay targets shared by reviews and
 * reports.
 */

import type { AssessmentRulesConfig } from "./config";

export const ruleLabels = {
  front_squat_knee_medial_offset: "Knee position relative to the ankle",
  front_squat_lateral_hip_shift: "Hip position relative to the ankle midpoint",
  side_squat_knee_flexion_range: "Projected knee flexion",
  side_squat_forward_trunk_inclination: "Forward trunk inclination",
  side_squat_depth_consistency: "Depth consistency",
  front_arm_raise_bilateral_elevation: "Bilateral arm elevation",
  front_arm_raise_peak_elevation_difference: "Arm elevation difference",
  front_arm_raise_peak_timing_offset: "Arm peak timing",
  side_arm_raise_near_arm_elevation: "Near-arm elevation",
  side_arm_raise_trunk_change: "Trunk change at peak reach",
  front_view_knee_flexion: "Side-on knee flexion",
  side_view_bilateral_symmetry: "Left-to-right squat comparison",
  side_view_far_arm_comparison: "Far-arm comparison",
} as const;

export type SuppressedCategoryId = keyof typeof ruleLabels;
export type AssessmentRuleId = Exclude<SuppressedCategoryId,
  "front_view_knee_flexion" | "side_view_bilateral_symmetry" | "side_view_far_arm_comparison">;

export type RepEvidence = Readonly<{
  repIndex: number;
  timestampMs: number;
  pairedPeakTimesMs?: Readonly<{ left: number; right: number }>;
}>;

export type RepRecurrence = Readonly<{
  scope: "overall" | "left" | "right" | "paired";
  unit: AssessmentEvidence["unit"];
  completedReps: number;
  sideEligibleReps?: Readonly<{ left: number; right: number }>;
}> & (
  | Readonly<{ status: "available"; eligibleReps: number; affectedReps: number | null;
      medianValue: number; extremeValue: number; evidence: RepEvidence }>
  | Readonly<{ status: "unavailable"; eligibleReps: 0; affectedReps: null;
      medianValue: null; extremeValue: null; evidence: null }>
);

export type SuppressedCategory = Readonly<{
  id: SuppressedCategoryId;
  reason: "capture" | "view" | "no_complete_rep" | "too_few_reps" | "missing_metric" | "unknown_facing" | "wrist_visibility";
  detail: string;
  recurrence?: readonly RepRecurrence[];
}>;

export type AssessmentEvidence = Readonly<{
  metricLabel: string;
  observedValue: number;
  unit: "°" | "%" | "pp" | "ms";
  ruleDescription: string;
  sample?: RepEvidence;
}>;

export type AssessmentJumpTarget = Readonly<{ timestampMs: number; label: string; repIndex?: number }>;

export type AssessmentObservation = Readonly<{
  id: AssessmentRuleId;
  category: "tracking" | "depth_range" | "alignment" | "symmetry" | "consistency" | "compensation";
  severity: "neutral" | "review";
  title: string;
  detail: string;
  evidence: readonly AssessmentEvidence[];
  cue: string;
  jumpTarget?: AssessmentJumpTarget;
  recurrence?: readonly RepRecurrence[];
}>;

export type WithinBandRule = Readonly<{
  id: AssessmentRuleId;
  threshold: number;
  recurrence: RepRecurrence;
}>;

type AssessmentSummary = Readonly<{
  frontSquat?: FrontSquatReview;
  withinBandNoObservation?: readonly WithinBandRule[];
  rulesVersion: AssessmentRulesConfig["rulesVersion"];
  headline: string;
  summary: string;
  scopeDisclaimer: string;
  suppressedCategories: readonly SuppressedCategory[];
}>;

export type MovementAssessmentResult = AssessmentSummary & (
  | Readonly<{
    status: "assessed" | "limited";
    captureGuidance: readonly string[];
    observations: readonly AssessmentObservation[];
  }>
  | Readonly<{
    status: "capture_guidance_only";
    captureGuidance: readonly [string, ...string[]];
    observations: readonly [];
  }>
);

export type StandingReference =
  | { status: "available"; alignmentPct: number }
  | { status: "unavailable"; alignmentPct: null; reason: "insufficient_reference" | "not_recorded" };

export type FrameChange =
  | { status: "available"; changePp: number }
  | { status: "unavailable"; changePp: null; reason: "missing_reference" | "missing_sample" | "timestamp_mismatch" | "not_recorded" };

export type PositionEvent = { repIndex: number; timestampMs: number; offsetPct: number; change: FrameChange };
export type ExcursionEvent = { repIndex: number; timestampMs: number; changePp: number };

export type PositionReview = {
  thresholdPct: number;
  completedReps: number;
  standing: StandingReference;
  events: readonly PositionEvent[];
} & (
  | { status: "available"; eligibleReps: number; crossingReps: number; medianOffsetPct: number;
      peak: PositionEvent; trigger: PositionEvent | null }
  | { status: "unavailable"; eligibleReps: 0; crossingReps: null; medianOffsetPct: null; peak: null; trigger: null }
);

export type FrontSquatReview = {
  knees: Readonly<Record<"left" | "right", PositionReview>>;
  hip: PositionReview & { excursions: readonly ExcursionEvent[]; maxExcursion: ExcursionEvent | null };
};
