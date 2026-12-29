/** Defines Axivley's guided review evidence, decisions and revision-scoped actions. */

import type { RegionId } from "@/lib/anatomy/regions";
import type { AssessmentObservation, RepRecurrence } from "@/lib/assessment/types";
import type { Rep, Side } from "@/lib/biomechanics/types";

export const armComparisonRules = [
  "front_arm_raise_peak_elevation_difference", "front_arm_raise_peak_timing_offset",
] as const;

export type ReplayEvidence = { repIndex: number; timestampMs: number; label: string };
type KneeReading = { side: Side; offsetPct: number; changePp: number };

export type KneeEvidence = {
  side: Side;
  offsetPct: number;
  changePp: number | null;
  neutralPct: number | null;
  replay: ReplayEvidence;
};

export type KneeComparison = {
  savedAtIso: string;
  readings: { prior: KneeReading; current: KneeReading }[];
};

export type ArmEvidence = {
  repIndex: number;
  sides: { side: Side; verticalDeg: number | null; peakMs: number;
    torsoDeg: number | null; torsoPeakMs: number | null }[];
  jumps: ReplayEvidence[];
};

export type Evidence =
  | { kind: "capture"; correction: string; target: "protocol" | "file" }
  | { kind: "timing"; limitations: { label: string; detail: string }[]; correction: string }
  | { kind: "knee"; rows: RepRecurrence[]; samples: KneeEvidence[]; prior: KneeComparison | null }
  | { kind: "arm"; reps: ArmEvidence[] }
  | { kind: "summary"; outcome: "no_findings" | "other_findings" };

export const stepOrder = ["capture_setup", "timing_setup", "knee_setup", "arm_plane", "arm_visibility"] as const;
export type Step = (typeof stepOrder)[number];

export type Choices = {
  capture_setup: "retry" | "skip";
  timing_setup: "adjust" | "keep_timing" | "skip";
  knee_setup: "compare" | "changed" | "unsure" | "skip";
  arm_plane: "confirmed" | "unsure" | "skip";
  arm_visibility: "confirmed" | "unsure" | "skip";
};
export type Answers = Partial<Choices>;
export type Outcome = "retry_capture" | "finish_capture" | "adjust_timing" | "finish_timing" |
  "compare_saved" | "matched_recheck" | "setup_changed" | "setup_unsure" | "knee_summary" |
  "arm_comparison" | "withheld_plane" | "withheld_visibility" | "no_findings" | "other_findings";

export type Decision =
  | { [K in Step]: { status: "active"; currentStep: K;
    nextStep: Record<Choices[K], Outcome | (K extends "arm_plane" ? "arm_visibility" : never)>; reason: string } }[Step]
  | { status: "completed"; currentStep: Outcome; nextStep: null; reason: string }
  | { status: "paused_for_symptoms"; currentStep: "symptoms"; nextStep: null; reason: string;
    region: RegionId | null; note: string }
  | { status: "stopped"; currentStep: "stop"; nextStep: null; reason: string };

export type InvestigationState = {
  runId: number;
  revision: number;
  hip?: import("../assessment/types").FrontSquatReview["hip"];
  observations: readonly AssessmentObservation[];
  evidence: Evidence;
  completeRepCount: number | null;
  reps: Pick<Rep, "repIndex" | "startMs" | "peakOrBottomMs" | "endMs" | "durationMs">[];
  initialReason: string;
  answers: Answers;
  decision: Decision;
  comparisonSupport: "available" | "unavailable" | "not_applicable";
};

export type ArmComparisonDecision =
  | { status: "confirmed" | "not_applicable" }
  | { status: "withheld"; notice: string };

export type InvestigationAction = { runId: number; revision: number } & (
  | { type: "answer"; step: Step; choice: unknown }
  | { type: "revise"; step: Step }
  | { type: "stop" | "report_symptoms" }
  | { type: "set_region" | "set_note"; value: unknown }
  | { type: "clear_symptoms" }
);
