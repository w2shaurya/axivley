/** Prepares Axivley's movement report from a completed review and a single print request. */

import type { MovementAssessmentResult, RepRecurrence } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { armComparisonDecision, visibleMovementReview } from "@/lib/investigation/arm-comparison";
import { stepOrder, type InvestigationState } from "@/lib/investigation/types";
import { protocolKeyFor, protocols } from "@/lib/pose/protocols";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import { realDisclosure, realSampleLabel, syntheticSampleLabel, type SessionSource } from "@/lib/sample/source";
import { assessmentLabel } from "../assess/analysis-summary";
import { directional, frontGuide, frontLabels, frontRows, repRows } from "../assess/front-squat-presentation";
import { metricDisplay, evidenceDisplay } from "../assess/measurement-display";
import { formatMeasurement, formatTime, turningPointLabel } from "../assess/analysis-view-model";
import { answerLabel, questions, summaries } from "../assess/investigation-copy";
import type { PrintRequest } from "./print-controls";

type ReportInput = {
  source: SessionSource;
  example?: { kind: "real-video" | "synthetic" };
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
  quality: PoseQualitySummary;
  investigation: InvestigationState;
};

const qualityLabels = { usable: "Usable tracking", caution: "Review tracking", unusable: "Unable to assess" };
const scopeLabels = { left: "Left", right: "Right", paired: "Both arms", overall: "Overall" };
const investigationPaths = {
  capture: "Recording setup", timing: "Repetition timing", knee: "Knee position",
  arm: "Arm peaks", summary: "Movement summary",
};

const percent = (value: number) => formatMeasurement(value * 100, "%");
const exactTime = (ms: number) => `${formatTime(ms)} (${ms} ms)`;

/**
 * Describe eligible and affected reps with signed evidence and exact times when available. Keep
 * separate peak times for paired arms.
 */
function recurrenceRow(rep: RepRecurrence, front: boolean) {
  const counts = `${rep.eligibleReps} of ${rep.completedReps} complete reps eligible`;
  const affected = rep.affectedReps === null ? "" : `. ${rep.affectedReps} of ${rep.eligibleReps} eligible reps ${front ? "above the review range" : "affected"}`;
  const sides = rep.sideEligibleReps
    ? ` Left arm eligible in ${rep.sideEligibleReps.left} reps. Right arm eligible in ${rep.sideEligibleReps.right} reps.` : "";
  if (rep.status === "unavailable") return `${scopeLabels[rep.scope]} · ${counts}. Measurement unavailable.${sides}`;
  const times = rep.evidence.pairedPeakTimesMs;
  const pair = times ? ` Left peak ${exactTime(times.left)}. Right peak ${exactTime(times.right)}.` : "";
  const median = formatMeasurement(rep.medianValue, rep.unit);
  const extreme = formatMeasurement(rep.extremeValue, rep.unit);
  return `${scopeLabels[rep.scope]} · ${counts}${affected}. Median ${median}. ${front ? "Positional peak" : "Extreme"} ${extreme} at rep ${rep.evidence.repIndex}, ${exactTime(rep.evidence.timestampMs)}.${sides}${pair}`;
}

/**
 * Use the current investigation branch and include a paused symptom note only with consent for
 * this print.
 */
function summarizeInvestigation(state: InvestigationState, consent: PrintRequest["note"]) {
  const { decision } = state;
  if (decision.status === "paused_for_symptoms") return {
    title: "Movement review paused",
    reason: decision.reason,
    answers: [],
    note: consent === "include" ? decision.note.trim() : "",
  };
  const title = decision.status === "active" ? questions[decision.currentStep]
    : decision.status === "completed" ? summaries[decision.currentStep] : "Investigation stopped";
  return {
    title, reason: decision.reason, path: investigationPaths[state.evidence.kind], note: "",
    answers: stepOrder.flatMap(step => {
      const answer = state.answers[step];
      return answer ? [{ label: questions[step], value: answerLabel(step, answer) }] : [];
    }),
  };
}

/**
 * Apply the live comparison decision to printed measurements and label example sources. A symptom
 * pause hides cues and recording suggestions.
 */
export function movementReport(input: ReportInput, request: PrintRequest) {
  const { source, quality, investigation } = input;
  const comparison = armComparisonDecision(investigation);
  const comparisonNotice = comparison.status === "withheld" ? comparison.notice : null;
  const { analysis, assessment } = visibleMovementReview(input.analysis, input.assessment, comparison);
  const paused = investigation.decision.status === "paused_for_symptoms";
  const requested = protocolKeyFor(analysis.movement, analysis.requestedView);
  const effective = analysis.viewCheck.effectiveProtocol;
  const partial = analysis.reps.filter(rep => rep.status === "partial").length;
  const real = source === "sample" && input.example?.kind === "real-video";
  return {
    sourceLabel: real ? realSampleLabel : source === "sample" ? syntheticSampleLabel : "Local recording",
    generatedAt: request.generatedAt,
    session: [
      ...(real ? [{ label: "Example", value: realDisclosure }] : []),
      { label: "Requested protocol", value: protocols[requested].label },
      { label: "Effective protocol", value: effective ? protocols[effective].label : "Unable to assess view-specific measurements" },
      { label: "Whole-pose tracking", value: qualityLabels[quality.qualityStatus] },
      ...(quality.messages.length ? [{ label: "Whole-pose diagnostic", value: quality.messages.join(" ") }] : []),
      { label: "Movement tracking", value: qualityLabels[analysis.movementQuality.trackingQualityClass] },
      { label: "Measurement availability", value: analysis.assessmentStatus.replaceAll("_", " ") },
      { label: "Assessment", value: assessmentLabel(analysis, assessment) },
      ...(analysis.viewCheck.effectiveView === "side" ? [
        { label: "Measured side", value: analysis.measuredSide },
        { label: "Facing on screen", value: analysis.facingDirection },
      ] : []),
      { label: "Pose coverage", value: percent(quality.poseCoverageRatio) },
      { label: "Near frame edge", value: percent(quality.cropRiskRatio) },
      { label: "Longest tracking gap", value: formatMeasurement(quality.maxGapMs, "ms") },
      { label: "Complete reps", value: analysis.countEligible ? String(analysis.completeRepCount) : "Unavailable" },
      { label: "Partial reps", value: analysis.countEligible || partial ? String(partial) : "Unavailable" },
      { label: "Measurement configuration", value: analysis.configVersion },
      { label: "Assessment rules", value: assessment.rulesVersion },
    ],
    front: assessment.frontSquat ? { guide: frontGuide, rows: frontRows(assessment.frontSquat),
      reps: analysis.reps.filter(rep => rep.status === "complete").map(rep => ({ repIndex: rep.repIndex,
        rows: repRows(assessment.frontSquat!, rep.repIndex) })) } : null,
    metrics: analysis.summaryMetrics.map(({ id, label, value, units, status, convention }) => ({
      label: frontLabels[id] ?? label, value: frontLabels[id] && (units === "%" || units === "pp")
        ? directional(value, units) : metricDisplay(id, value, units), status, convention,
    })),
    turningPoint: turningPointLabel(analysis.movement),
    reps: analysis.reps.map(rep => ({ ...rep, start: exactTime(rep.startMs), turn: exactTime(rep.peakOrBottomMs), end: exactTime(rep.endMs) })),
    findings: assessment.observations.map(observation => ({
      id: observation.id, title: observation.title, detail: observation.detail,
      cue: paused ? null : observation.cue,
      readings: observation.evidence.map(item => ({
        label: item.metricLabel,
        value: [evidenceDisplay(item, observation.id.startsWith("front_squat_")), item.sample && `Rep ${item.sample.repIndex} at ${exactTime(item.sample.timestampMs)}`,
          item.ruleDescription].filter(Boolean).join(" · "),
      })),
      recurrence: observation.recurrence?.map(row => recurrenceRow(row, observation.id.startsWith("front_squat_"))) ?? [],
      jump: observation.jumpTarget && `${observation.jumpTarget.label} · ${exactTime(observation.jumpTarget.timestampMs)}`,
    })),
    comparisonNotice,
    limitations: [...new Set([assessment.scopeDisclaimer,
      "Camera angle and what stays in frame affect these measurements.", ...analysis.limitations,
      ...assessment.suppressedCategories.filter(item => item.reason !== "view").map(item => item.detail)])],
    captureGuidance: paused ? [] : assessment.captureGuidance,
    investigation: summarizeInvestigation(investigation, request.note),
  };
}
