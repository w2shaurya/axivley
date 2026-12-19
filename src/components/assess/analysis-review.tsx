"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import type { MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { AssessmentPanel } from "./assessment-panel";
import { AnalysisSummary } from "./analysis-summary";
import { buildChartGroups, groupReviewHighlights, turningPointLabel } from "./analysis-view-model";
import { RepetitionBreakdown } from "./repetition-breakdown";
import type { ReplayClock } from "./replay-clock";

const AnalysisChart = dynamic(() => import("./analysis-chart").then((module) => module.AnalysisChart), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-muted">Loading chart…</p>,
});

export function AnalysisReview({ analysis, assessment, protocolLabel, durationMs, clock, onJump }: {
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
  protocolLabel: string;
  durationMs: number;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
}) {
  const groups = useMemo(() => buildChartGroups(analysis.series), [analysis.series]);
  const highlights = useMemo(() => groupReviewHighlights(analysis.highlights), [analysis.highlights]);
  return (
    <>
      <AnalysisSummary analysis={analysis} protocolLabel={protocolLabel} />
      <AssessmentPanel assessment={assessment} onJump={onJump} />
      {groups.length > 0 ? (
        <AnalysisChart groups={groups} reps={analysis.reps} turningPoint={turningPointLabel(analysis.movement)}
          highlights={highlights} durationMs={durationMs} clock={clock} onJump={onJump} />
      ) : null}
      <RepetitionBreakdown analysis={analysis} clock={clock} onJump={onJump} />
    </>
  );
}
