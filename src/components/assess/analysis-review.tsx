/** Combines Axivley's movement summary, guided review, technical evidence and replay controls. */

"use client";

import dynamic from "next/dynamic";
import { useMemo, type ReactNode } from "react";
import { ruleLabels, type MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { isArmComparisonRule, visibleMovementReview } from "@/lib/investigation/arm-comparison";
import type { ArmComparisonDecision } from "@/lib/investigation/types";
import { evidenceDisplay } from "./measurement-display";
import { formatMeasurement, formatTime } from "@/lib/format/numbers";
import { AssessmentPanel } from "./assessment-panel";
import { AnalysisSummary, TechnicalSummary } from "./analysis-summary";
import { buildChartGroups, groupReviewHighlights, turningPointLabel } from "./analysis-view-model";
import { RepetitionBreakdown } from "./repetition-breakdown";
import type { ReplayClock } from "./replay-clock";

const AnalysisChart = dynamic(() => import("./analysis-chart").then((module) => module.AnalysisChart), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-muted">Loading chart…</p>,
});

/**
 * Apply arm confirmation to visible results and share one millisecond clock across the chart and
 * rep table. Callers supply actions, guidance and optional diagnostics.
 */
export function AnalysisReview({ analysis, assessment, durationMs, clock, onJump,
  comparison = { status: "not_applicable" }, movementPaused = false, actions, guided, diagnostics }: {
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
  durationMs: number;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
  comparison?: ArmComparisonDecision;
  movementPaused?: boolean;
  actions?: ReactNode;
  guided?: ReactNode;
  diagnostics?: ReactNode;
}) {
  const groups = useMemo(() => buildChartGroups(analysis.series), [analysis.series]);
  const highlights = useMemo(() => groupReviewHighlights(analysis.highlights), [analysis.highlights]);
  const { analysis: visibleAnalysis, assessment: visibleAssessment } = visibleMovementReview(analysis, assessment, comparison);
  return (
    <>
      <div className="grid min-w-0 gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5">
        <AnalysisSummary analysis={visibleAnalysis} assessment={visibleAssessment} />
        <AssessmentPanel assessment={visibleAssessment} onJump={onJump} movementPaused={movementPaused} />
        {comparison.status === "withheld" && <p className="border-l-2 border-caution pl-3 text-sm text-muted">{comparison.notice}</p>}
        {actions && <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">{actions}</div>}
      </div>
      {guided}
      <details className="order-2 min-w-0 lg:col-span-2 rounded-panel border border-line bg-panel">
        <summary className="cursor-pointer rounded-panel p-4 font-semibold focus-visible:outline-2 focus-visible:outline-accent">
          Technical measurements and charts
        </summary>
        <div className="grid min-w-0 gap-4 p-2 sm:p-4">
          <TechnicalSummary front={visibleAssessment.frontSquat} analysis={visibleAnalysis} rulesVersion={assessment.rulesVersion} />
          {visibleAssessment.withinBandNoObservation?.filter(rule =>
            comparison.status === "confirmed" || !isArmComparisonRule(rule.id)).map(rule => (
            <p className="text-sm text-muted" key={rule.id}>
              {ruleLabels[rule.id]} · Review threshold {formatMeasurement(rule.threshold, rule.recurrence.unit, false)}
            </p>
          ))}
          {visibleAssessment.observations.map(observation => (
            <section key={observation.id} className="grid gap-2 text-sm">
              <h3 className="font-semibold">{ruleLabels[observation.id]}</h3>
              {observation.evidence.map(item => (
                <p key={item.metricLabel} className="wrap-anywhere">
                  {item.metricLabel} · {evidenceDisplay(item, observation.id.startsWith("front_squat_"))}. {item.ruleDescription}
                  {item.sample && ` Rep ${item.sample.repIndex} at ${formatTime(item.sample.timestampMs)}.`}
                </p>
              ))}
            </section>
          ))}
          {groups.length > 0 ? (
            <AnalysisChart front={visibleAssessment.frontSquat} groups={groups} reps={analysis.reps}
              turningPoint={turningPointLabel(analysis.movement)} highlights={highlights}
              durationMs={durationMs} clock={clock} onJump={onJump} />
          ) : null}
          <RepetitionBreakdown front={visibleAssessment.frontSquat} analysis={visibleAnalysis} clock={clock} onJump={onJump} />
          {diagnostics}
        </div>
      </details>
    </>
  );
}
