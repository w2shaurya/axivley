import type { AssessmentObservation, MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult, Rep, SummaryMetric } from "@/lib/biomechanics/types";
import { protocolKeyFor, protocols, type ProtocolKey } from "@/lib/pose/protocols";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import type { PoseExtractionResult, PoseProtocol } from "@/lib/pose/types";
import { videoBasename, type ClipMetadata } from "@/lib/video/local-video";

export const historySchemaVersion = "kinema.history.v1";
export const historyNoteMaxLength = 240;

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

export function historyProtocolKey({ movement, requestedView }: PoseProtocol): ProtocolKey {
  return protocolKeyFor(movement, requestedView);
}

export function includesMediaUrl(text: string) {
  return /\b(?:blob:|file:\/\/|data:video\/)/i.test(text);
}

export function buildSavedSessionRecord({ id, savedAtIso, note, clip, quality, analysis, assessment }: {
  id: string;
  savedAtIso: string;
  note: string;
  clip: PoseExtractionResult["clip"];
  quality: PoseQualitySummary;
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
}): SavedSessionRecord {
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
    ])],
  };
}
