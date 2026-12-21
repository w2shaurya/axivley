"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { armComparisonMetrics, armComparisonRules } from "@/lib/investigation/types";
import { AssessmentPanel } from "./assessment-panel";
import { AnalysisSummary } from "./analysis-summary";
import { buildChartGroups, groupReviewHighlights, turningPointLabel } from "./analysis-view-model";
import { RepetitionBreakdown } from "./repetition-breakdown";
import type { ReplayClock } from "./replay-clock";

const AnalysisChart = dynamic(() => import("./analysis-chart").then((module) => module.AnalysisChart), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-muted">Loading chart…</p>,
});

export function AnalysisReview({ analysis, assessment, durationMs, clock, onJump, comparisonNotice = null, movementPaused = false }: {
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
  durationMs: number;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
  comparisonNotice?: string | null;
  movementPaused?: boolean;
}) {
  const groups = useMemo(() => buildChartGroups(analysis.series), [analysis.series]);
  const highlights = useMemo(() => groupReviewHighlights(analysis.highlights), [analysis.highlights]);
  const visibleAnalysis = comparisonNotice ? { ...analysis, summaryMetrics: analysis.summaryMetrics
    .filter(({ id }) => !armComparisonMetrics.some(metric => metric === id)) } : analysis;
  const visibleAssessment = comparisonNotice && assessment.status !== "capture_guidance_only"
    ? { ...assessment, observations: assessment.observations.filter(({ id }) => !armComparisonRules.some(rule => rule === id)) }
    : assessment;
  return (
    <>
      {comparisonNotice ? <p className="rounded-control border-l-2 border-accent bg-panel px-3 py-2 text-sm text-muted">{comparisonNotice}</p> : null}
      <AnalysisSummary analysis={visibleAnalysis} />
      <AssessmentPanel assessment={visibleAssessment} onJump={onJump} movementPaused={movementPaused} />
      {groups.length > 0 ? (
        <AnalysisChart groups={groups} reps={analysis.reps} turningPoint={turningPointLabel(analysis.movement)}
          highlights={highlights} durationMs={durationMs} clock={clock} onJump={onJump} />
      ) : null}
      <RepetitionBreakdown analysis={visibleAnalysis} clock={clock} onJump={onJump} />
    </>
  );
}
