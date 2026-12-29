/** Selects Axivley's guided investigation path from supported measurements and recording limits. */

import type { FrontSquatReview } from "../assessment/types";
import { finite, inRep } from "@/lib/assessment/measurements";
import { ruleLabels, type AssessmentObservation, type MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult, Rep, Side, SummaryMetric } from "@/lib/biomechanics/types";
import { filterSessionsByProtocol, sortSessionsChronologically } from "@/lib/history/compare";
import type { SavedSessionRecord } from "@/lib/history/record";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import { armComparisonRules, type ArmEvidence, type Evidence, type KneeComparison, type KneeEvidence } from "./types";

const sides = ["left", "right"] as const;
const kneeRule = "front_squat_knee_medial_offset";
const metricPoint = (metrics: SummaryMetric[], id: string, unit: SummaryMetric["units"], rep: Rep) => {
  const metric = metrics.find(item => item.id === id && item.units === unit);
  const point = metric?.repValues.find(item => item.repIndex === rep.repIndex);
  return metric?.status !== "unavailable" && point && finite(point.value) &&
    finite(point.timestampMs) && inRep(point.timestampMs, rep)
    ? { value: point.value, timestampMs: point.timestampMs } : null;
};

/** Keep each strict inward crossing with its same-frame change and millisecond replay time. */
function kneeSamples({ knees }: FrontSquatReview, reps: Rep[]): KneeEvidence[] {
  return reps.flatMap(rep => sides.flatMap(side => {
    const review = knees[side];
    const event = review.events.find(point => point.repIndex === rep.repIndex);
    if (!event || event.offsetPct <= review.thresholdPct) return [];
    return [{ side, offsetPct: event.offsetPct, changePp: event.change.changePp, neutralPct: review.standing.alignmentPct,
      replay: { repIndex: rep.repIndex, timestampMs: event.timestampMs, label: `Rep ${rep.repIndex}, ${side} knee offset` } }];
  }));
}

function compatibleKnee(analysis: MovementAnalysisResult, saved: SavedSessionRecord, side: Side) {
  const pairs = [[`${side}KneeOffset`, "%"], [`${side}KneeInwardChange`, "pp"]] as const;
  const values = pairs.flatMap(([id, units]) => {
    const current = analysis.summaryMetrics.find(metric => metric.id === id && metric.units === units);
    const prior = saved.summaryMetrics.find(metric => metric.id === id && metric.units === units &&
      metric.convention === current?.convention);
    return finite(current?.value) && finite(prior?.value) ? [{ current: current.value, prior: prior.value }] : [];
  });
  if (values.length !== 2) return [];
  return [{
    prior: { side, offsetPct: values[0].prior, changePp: values[1].prior },
    current: { side, offsetPct: values[0].current, changePp: values[1].current },
  }];
}

/** Find the most recent usable front squat with matching units and conventions for an affected knee. */
function priorKnees(analysis: MovementAnalysisResult, sessions: readonly SavedSessionRecord[], affected: Side[]): KneeComparison | null {
  const front = sortSessionsChronologically(filterSessionsByProtocol(sessions, "squat-front")).reverse();
  for (const saved of front) {
    if (saved.qualityStatus === "unusable" || saved.assessmentStatus === "capture_guidance_only" ||
      saved.analysisStatus === "unable_to_assess" || !saved.completeRepCount) continue;
    const readings = affected.flatMap(side => compatibleKnee(analysis, saved, side));
    if (readings.length) return { savedAtIso: saved.savedAtIso, readings };
  }
  return null;
}

function armReps(analysis: MovementAnalysisResult, reps: Rep[], observations: readonly AssessmentObservation[]): ArmEvidence[] {
  const eligible = new Set(analysis.armComparison?.eligibleReps);
  const peaks = new Map<number, { left: number; right: number }>();
  for (const observation of observations) {
    for (const row of observation.recurrence ?? []) {
      if (row.scope !== "paired" || row.status !== "available" || !row.evidence.pairedPeakTimesMs) continue;
      if (eligible.has(row.evidence.repIndex)) peaks.set(row.evidence.repIndex, row.evidence.pairedPeakTimesMs);
    }
  }
  if (!peaks.size) {
    const first = reps.find(rep => eligible.has(rep.repIndex));
    const left = first && metricPoint(analysis.summaryMetrics, "leftArmElevation", "°", first);
    const right = first && metricPoint(analysis.summaryMetrics, "rightArmElevation", "°", first);
    if (first && left && right) peaks.set(first.repIndex, { left: left.timestampMs, right: right.timestampMs });
  }
  return reps.flatMap(rep => {
    const pair = peaks.get(rep.repIndex);
    if (!pair || !inRep(pair.left, rep) || !inRep(pair.right, rep)) return [];
    const readings = sides.map(side => {
      const vertical = metricPoint(analysis.summaryMetrics, `${side}ArmElevation`, "°", rep);
      const torso = metricPoint(analysis.summaryMetrics, `${side}ArmTorsoRelativeAngle`, "°", rep);
      return { side, verticalDeg: vertical?.timestampMs === pair[side] ? vertical.value : null, peakMs: pair[side],
        torsoDeg: torso?.value ?? null, torsoPeakMs: torso?.timestampMs ?? null };
    });
    return [{ repIndex: rep.repIndex, sides: readings, jumps: sides.map(side => ({
      repIndex: rep.repIndex, timestampMs: pair[side], label: `Rep ${rep.repIndex}, ${side} arm peak`,
    })) }];
  });
}

const trackingCorrections = {
  no_pose: "Keep your whole body in frame and use even lighting.",
  low_coverage: "Keep your whole body in frame from the starting position through the last rep.",
  frame_edge: "Move the camera farther back so the relevant joints stay inside the frame.",
  low_visibility: "Use even lighting and clothing that stands out from the background.",
  detection_gap: "Keep the camera still and clear objects between you and the camera.",
} satisfies Record<PoseQualitySummary["reasons"][number], string>;

function cameraAngle(analysis: MovementAnalysisResult) {
  return (analysis.viewCheck.effectiveView ?? analysis.requestedView) === "front"
    ? "Place the camera straight in front of you." : "Place the camera directly to your side.";
}

function capture(analysis: MovementAnalysisResult, quality: PoseQualitySummary, assessment: MovementAssessmentResult) {
  const { viewCheck: view } = analysis;
  if (view.status === "conflict") return {
    reason: `The recording shows a ${view.detectedView} view and the selected arm raise uses a ${view.requestedView} view.`,
    correction: assessment.captureGuidance[1] ?? "Confirm the arm movement and choose the matching camera view.",
    target: "protocol" as const,
  };
  if (quality.qualityStatus === "unusable") {
    const priority = ["no_pose", "frame_edge", "low_coverage", "detection_gap", "low_visibility"] as const;
    const cause = priority.find(item => quality.reasons.includes(item));
    const reason = cause ? quality.messages[quality.reasons.indexOf(cause)] : undefined;
    return { reason: reason ?? "Tracking could not support movement review.",
      correction: cause ? trackingCorrections[cause] : trackingCorrections.no_pose, target: "file" as const };
  }
  if (view.status === "uncertain") {
    if (view.reason === "low_torso_coverage") return {
      reason: "Too few frames show both shoulders and hips together.",
      correction: `Keep both shoulders and hips visible. ${cameraAngle(analysis)}`, target: "file" as const,
    };
    if (view.reason === "front_back_ambiguous") return {
      reason: "The recording did not establish that you faced the camera.",
      correction: "Face the camera with your face visible and mirroring turned off.", target: "file" as const,
    };
    return { reason: "The torso view was diagonal or changed too much to establish a clear camera angle.",
      correction: cameraAngle(analysis), target: "file" as const };
  }
  return { reason: analysis.movementQuality.messages.at(-1) ?? analysis.limitations[0] ?? "The recording did not support a reliable movement trace.",
    correction: assessment.captureGuidance[0] ?? cameraAngle(analysis), target: "file" as const };
}

function secondaryLimits(analysis: MovementAnalysisResult, assessment: MovementAssessmentResult) {
  const withheld: { label: string; detail: string }[] = assessment.suppressedCategories.flatMap(({ id, reason, detail }) =>
    reason === "missing_metric" || reason === "unknown_facing" || reason === "wrist_visibility"
      ? [{ label: ruleLabels[id], detail }] : []);
  const { summaryMetrics: metrics } = analysis;
  for (const metric of metrics) {
    if (metric.status === "available") continue;
    if (metric.id.endsWith("KneeInwardChange") || metric.id === "hipLateralExcursion" || metric.id === "hipChangeAtOffsetPeak" || metric.id.endsWith("NeutralAlignment")) {
      withheld.push({ label: metric.label, detail: "Some reps lack a reliable standing reference or movement trace." });
    } else if (metric.id.endsWith("ArmTorsoRelativeAngle")) {
      withheld.push({ label: metric.label, detail: "Some reps lack a reliable shoulder, elbow or hip trace." });
    }
  }
  return withheld;
}

/**
 * Choose the review path from view, tracking, complete reps and observations. Use supplied History
 * only for compatible comparisons.
 */
export function deriveEvidence(analysis: MovementAnalysisResult, assessment: MovementAssessmentResult,
  quality: PoseQualitySummary, history: readonly SavedSessionRecord[]) {
  const observations = assessment.observations.filter(item => item.severity === "review");
  const reps = analysis.reps.filter(rep => rep.status === "complete");
  const { viewCheck, countEligible } = analysis;
  const viewBlocked = viewCheck.status === "uncertain" && !countEligible;
  if (quality.qualityStatus === "unusable" || viewCheck.status === "conflict" || viewBlocked || !countEligible) {
    const { reason, correction, target } = capture(analysis, quality, assessment);
    return { evidence: { kind: "capture", correction, target } satisfies Evidence, reason, observations, reps };
  }
  const knee = observations.find(({ id }) => id === kneeRule);
  if (knee) {
    const rows = [...(knee.recurrence ?? [])];
    const affected = sides.filter(side => rows.some(row => row.scope === side && (row.affectedReps ?? 0) > 0));
    const samples = assessment.frontSquat ? kneeSamples(assessment.frontSquat, reps) : [];
    const prior = priorKnees(analysis, history, affected);
    return { evidence: { kind: "knee", rows, samples, prior } satisfies Evidence, observations, reps,
      reason: knee.detail };
  }
  const arms = observations.filter(({ id }) => armComparisonRules.some(rule => rule === id));
  if (analysis.armComparison?.eligibleReps.length) {
    return { evidence: { kind: "arm", reps: armReps(analysis, reps, arms) } satisfies Evidence,
      reason: arms.length ? "The front recording flagged a difference between arm peaks. Confirm the task before comparing them."
        : "Confirm the movement and wrist visibility to compare your arm peaks.", observations, reps };
  }
  const hip = observations.find(item => item.id === "front_squat_lateral_hip_shift");
  if (hip) return { evidence: { kind: "summary", outcome: "other_findings" } satisfies Evidence, observations, reps, reason: hip.detail };
  const limitations = secondaryLimits(analysis, assessment);
  const countOnly = viewCheck.metricEligibility === "count_only";
  if (countOnly || (reps.length && limitations.length)) {
    const adjustment = countOnly ? capture(analysis, quality, assessment) : null;
    return {
      evidence: { kind: "timing",
        limitations: adjustment ? [{ label: "View-specific measurements", detail: adjustment.reason }] : limitations,
        correction: adjustment?.correction ?? assessment.captureGuidance[0] ??
          `${cameraAngle(analysis)} Keep the joints needed for the measurement visible through the whole rep.`,
      } satisfies Evidence,
      reason: "This recording provides a count and any available rep timing. The measurements below need clearer evidence.", observations, reps,
    };
  }
  return { evidence: { kind: "summary", outcome: observations.length ? "other_findings" : "no_findings" } satisfies Evidence,
    reason: observations.length ? "The standard review shows the available observations for this recording."
      : reps.length ? "No review items were flagged in the measurements this recording supports."
        : "No complete reps were available for movement review. No review items were flagged.",
    observations, reps };
}
