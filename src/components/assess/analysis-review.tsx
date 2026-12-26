"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { visibleMovementReview } from "@/lib/investigation/arm-comparison";
import type { ArmComparisonDecision } from "@/lib/investigation/types";
import { syntheticSampleLabel, type SessionSource } from "@/lib/sample/source";
import { AssessmentPanel } from "./assessment-panel";
import { AnalysisSummary } from "./analysis-summary";
import { buildChartGroups, groupReviewHighlights, turningPointLabel } from "./analysis-view-model";
import { RepetitionBreakdown } from "./repetition-breakdown";
import type { ReplayClock } from "./replay-clock";

const AnalysisChart = dynamic(() => import("./analysis-chart").then((module) => module.AnalysisChart), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-muted">Loading chart…</p>,
});

export function AnalysisReview({ analysis, assessment, durationMs, clock, onJump,
  comparison = { status: "not_applicable" }, movementPaused = false, source = "local" }: {
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
  durationMs: number;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
  comparison?: ArmComparisonDecision;
  movementPaused?: boolean;
  source?: SessionSource;
}) {
  const groups = useMemo(() => buildChartGroups(analysis.series), [analysis.series]);
  const highlights = useMemo(() => groupReviewHighlights(analysis.highlights), [analysis.highlights]);
  const { analysis: visibleAnalysis, assessment: visibleAssessment } = visibleMovementReview(analysis, assessment, comparison);
  return (
    <>
      {comparison.status === "withheld" && <p className="rounded-control border-l-2 border-accent bg-panel px-3 py-2 text-sm text-muted">{comparison.notice}</p>}
      <AnalysisSummary front={visibleAssessment.frontSquat} analysis={visibleAnalysis} sourceLabel={source === "sample" ? syntheticSampleLabel : undefined} />
      <AssessmentPanel assessment={visibleAssessment} onJump={onJump} movementPaused={movementPaused} />
      {groups.length > 0 ? (
        <AnalysisChart front={visibleAssessment.frontSquat} groups={groups} reps={analysis.reps} turningPoint={turningPointLabel(analysis.movement)}
          highlights={highlights} durationMs={durationMs} clock={clock} onJump={onJump} />
      ) : null}
      <RepetitionBreakdown front={visibleAssessment.frontSquat} analysis={visibleAnalysis} clock={clock} onJump={onJump} />
    </>
  );
}
