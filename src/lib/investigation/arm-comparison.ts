/** Controls which paired arm results Axivley shows after guided review. */

import type { MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { armComparisonMetrics } from "@/lib/biomechanics/arm-comparison";
import { armComparisonRules, type ArmComparisonDecision, type InvestigationState } from "./types";

/** Require both measurement support and completed confirmations before showing a paired comparison. */
export function armComparisonDecision(state: InvestigationState): ArmComparisonDecision {
  if (state.comparisonSupport === "not_applicable") return { status: "not_applicable" };
  if (state.comparisonSupport === "unavailable") return { status: "withheld",
    notice: "A comparison needs reliable peaks and both wrists visible throughout the same complete rep." };
  const { decision } = state;
  if (decision.status === "completed" && decision.currentStep === "arm_comparison") return { status: "confirmed" };
  if (decision.status === "completed" &&
    (decision.currentStep === "withheld_plane" || decision.currentStep === "withheld_visibility")) {
    return { status: "withheld", notice: decision.reason };
  }
  if (decision.status === "paused_for_symptoms") return { status: "withheld",
    notice: "Left-to-right comparison is withheld while movement review is paused." };
  return { status: "withheld", notice: "Left-to-right comparison is withheld until the movement plane and visibility are confirmed." };
}

/** Identify summary metrics that require paired arm confirmation. */
export const isArmComparisonMetric = (id: string) => armComparisonMetrics.some(metric => metric === id);
/** Identify observations that depend on a confirmed arm comparison. */
export const isArmComparisonRule = (id: string) => armComparisonRules.some(rule => rule === id);

/** Filter unconfirmed paired readings and observations without changing the underlying analysis. */
export function visibleMovementReview(analysis: MovementAnalysisResult, assessment: MovementAssessmentResult,
  comparison: ArmComparisonDecision) {
  if (comparison.status === "confirmed" && analysis.armComparison?.eligibleReps.length) return { analysis, assessment };
  const visibleAnalysis = { ...analysis, summaryMetrics: analysis.summaryMetrics
    .filter(({ id }) => !isArmComparisonMetric(id)) };
  const visibleAssessment: MovementAssessmentResult = assessment.status === "capture_guidance_only" ? assessment
    : { ...assessment, observations: assessment.observations.filter(({ id }) => !isArmComparisonRule(id)) };
  return { analysis: visibleAnalysis, assessment: visibleAssessment };
}
