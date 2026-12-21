import type { MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { armComparisonMetrics, armComparisonRules } from "@/lib/investigation/types";

export function visibleMovementReview(analysis: MovementAnalysisResult, assessment: MovementAssessmentResult, comparisonNotice: string | null) {
  if (!comparisonNotice) return { analysis, assessment };
  const visibleAnalysis = { ...analysis, summaryMetrics: analysis.summaryMetrics
    .filter(({ id }) => !armComparisonMetrics.some(metric => metric === id)) };
  const suppressedCategories = assessment.suppressedCategories.filter(({ id }) => !armComparisonRules.some(rule => rule === id));
  const visibleAssessment: MovementAssessmentResult = assessment.status === "capture_guidance_only"
    ? { ...assessment, suppressedCategories }
    : { ...assessment, suppressedCategories,
      observations: assessment.observations.filter(({ id }) => !armComparisonRules.some(rule => rule === id)) };
  return { analysis: visibleAnalysis, assessment: visibleAssessment };
}
