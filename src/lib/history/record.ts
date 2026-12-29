/** Defines the compact session record Axivley saves and exposes to History. */

import type { AssessmentObservation, MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult, Rep, SummaryMetric } from "@/lib/biomechanics/types";
import { armComparisonConvention, armComparisonMetrics } from "@/lib/biomechanics/arm-comparison";
import { isArmComparisonMetric, isArmComparisonRule, visibleMovementReview } from "@/lib/investigation/arm-comparison";
import type { ArmComparisonDecision } from "@/lib/investigation/types";
import { protocolKeyFor, protocols, type ProtocolKey } from "@/lib/pose/protocols";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import type { PoseExtractionResult, PoseProtocol } from "@/lib/pose/types";
import { videoBasename, type ClipMetadata } from "@/lib/video/local-video";

export const historySchemaVersion = "kinema.history.v1";
export const historyNoteMaxLength = 240;
export const unknownArmComparison = "Arm comparison confirmation is unknown for this saved session.";

export type SavedSessionRecord = {
  schemaVersion: typeof historySchemaVersion;
  id: string;
  savedAtIso: string;
  note?: string;
  clipMeta: ClipMetadata & { sampleFps: number };
  protocol: PoseProtocol & { label: string };
  configVersion: string;
  rulesVersion: string;
  qualityStatus: PoseQualitySummary["qualityStatus"];
  analysisStatus: MovementAnalysisResult["assessmentStatus"];
  assessmentStatus: MovementAssessmentResult["status"];
  completeRepCount: MovementAnalysisResult["completeRepCount"];
  partialRepCount: number;
  measuredSide: MovementAnalysisResult["measuredSide"];
  facingDirection: MovementAnalysisResult["facingDirection"];
  summaryMetrics: SummaryMetric[];
  reps: Omit<Rep, "peakValue">[];
  observations: (Pick<AssessmentObservation, "category" | "severity" | "title"> & { id: string;
    evidence: Pick<AssessmentObservation["evidence"][number], "metricLabel" | "observedValue" | "unit">[];
  })[];
  limitations: string[];
};

/** Map a saved movement and view to the protocol used for comparisons. */
export function historyProtocolKey({ movement, requestedView }: PoseProtocol): ProtocolKey {
  return protocolKeyFor(movement, requestedView);
}

/** Detect blob, local file and video data URLs in text before saving. */
export function includesMediaUrl(text: string) {
  return /\b(?:blob:|file:\/\/|data:video\/)/i.test(text);
}

/**
 * Keep clip metadata, rep times, measurements and visible observations. Exclude video, landmarks
 * and unconfirmed arm comparisons.
 */
export function buildSavedSessionRecord({ id, savedAtIso, note, clip, quality, analysis: rawAnalysis, assessment: rawAssessment,
  comparison = { status: "not_applicable" } }: {
  id: string;
  savedAtIso: string;
  note: string;
  clip: PoseExtractionResult["clip"];
  quality: PoseQualitySummary;
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
  comparison?: ArmComparisonDecision;
}): SavedSessionRecord {
  const { analysis, assessment } = visibleMovementReview(rawAnalysis, rawAssessment, comparison);
  const { fileName, durationS, widthPx, heightPx, sampleFps } = clip;
  const { movement, viewCheck } = analysis;
  const protocol = protocols[viewCheck.effectiveProtocol ?? protocolKeyFor(movement, analysis.requestedView)];
  const normalizedNote = note.trim().slice(0, historyNoteMaxLength).trimEnd();
  return {
    schemaVersion: historySchemaVersion, id, savedAtIso,
    ...(normalizedNote ? { note: normalizedNote } : {}),
    clipMeta: { fileName: videoBasename(fileName.replace(/^[a-z]:/i, "")), durationS, widthPx, heightPx, sampleFps },
    protocol: { movement, requestedView: protocol.requestedView, label: protocol.label },
    configVersion: analysis.configVersion,
    rulesVersion: assessment.rulesVersion,
    qualityStatus: quality.qualityStatus,
    analysisStatus: analysis.assessmentStatus,
    assessmentStatus: assessment.status,
    completeRepCount: analysis.completeRepCount,
    partialRepCount: analysis.reps.filter(({ status }) => status === "partial").length,
    measuredSide: analysis.measuredSide,
    facingDirection: analysis.facingDirection,
    summaryMetrics: analysis.summaryMetrics.map(({ id, label, units, convention, status, value, repValues }) => ({
      id, label, units, convention, ...(status === "unavailable" ? { status, value: null } : { status, value }),
      repValues: repValues.map(({ repIndex, value, timestampMs }) => ({ repIndex, value, timestampMs })),
    })),
    reps: analysis.reps.map(({ repIndex, startMs, peakOrBottomMs, endMs, durationMs, status }) => ({
      repIndex, startMs, peakOrBottomMs, endMs, durationMs, status,
    })),
    observations: assessment.observations.map(({ id, category, severity, title, evidence }) => ({
      id, category, severity, title,
      evidence: evidence.map(({ metricLabel, observedValue, unit }) => ({ metricLabel, observedValue, unit })),
    })),
    limitations: [...new Set([
      ...analysis.limitations,
      ...assessment.captureGuidance,
      ...assessment.suppressedCategories.map(({ detail }) => detail),
      ...(comparison.status === "withheld" && rawAnalysis.armComparison?.eligibleReps.length
        ? ["Arm comparison was unconfirmed when this session was saved."] : []),
    ])],
  };
}

/**
 * Hide legacy paired arm readings unless both metrics have confirmed conventions. Preserve the
 * original record.
 */
export function visibleSavedSession(session: SavedSessionRecord): SavedSessionRecord {
  const { summaryMetrics, observations } = session;
  if (!summaryMetrics.some(({ id }) => isArmComparisonMetric(id)) && !observations.some(({ id }) => isArmComparisonRule(id))) {
    return session;
  }
  const confirmed = armComparisonMetrics.every((id, i) =>
    summaryMetrics.some(metric => metric.id === id && metric.value !== null && metric.convention === armComparisonConvention[i]));
  return confirmed ? session : {
    ...session,
    summaryMetrics: summaryMetrics.filter(({ id }) => !isArmComparisonMetric(id)),
    observations: observations.filter(({ id }) => !isArmComparisonRule(id)),
    limitations: [...new Set([...session.limitations, unknownArmComparison])],
  };
}
