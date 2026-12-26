import { defaultAssessmentRules as rules } from "@/lib/assessment/config";
import type { AssessmentEvidence } from "@/lib/assessment/types";
import { formatMeasurement } from "@/lib/format/numbers";
import { directional } from "./front-squat-presentation";

const limits: Record<string, number[]> = {
  leftKneeOffset: [rules.medialKneeOffsetPct],
  rightKneeOffset: [rules.medialKneeOffsetPct],
  hipDisplacement: [rules.lateralHipOffsetPct],
  kneeFlexion: [rules.moderateKneeFlexionDeg, rules.deepKneeFlexionDeg],
  trunkInclination: [rules.forwardSquatLeanDeg],
  depthRange: [rules.depthRangePp],
  peakDifference: [rules.armElevationDifferenceDeg],
  peakTimingOffset: [rules.armTimingOffsetMs],
  trunkChange: [rules.armTrunkChangeDeg],
};

export function metricDisplay(id: string, value: number | null | undefined, unit: AssessmentEvidence["unit"]) {
  return formatMeasurement(value, unit, unit === "pp", limits[id]);
}

const evidenceMetrics: Record<string, string> = {
  "Median peak knee flexion": "kneeFlexion",
  "Depth range": "depthRange",
  "Peak elevation difference from vertical": "peakDifference",
  "Peak timing offset": "peakTimingOffset",
  "Trunk change from neutral at peak near-arm reach": "trunkChange",
};

export function observationText(text: string) {
  return text.replace(/At \d+\.\d{3} s in rep /g, "In rep ");
}

export function evidenceDisplay(item: Pick<AssessmentEvidence, "metricLabel" | "unit" | "observedValue">, front: boolean) {
  const { metricLabel, unit, observedValue } = item;
  if (front && (unit === "%" || unit === "pp")) return directional(observedValue, unit);
  const id = metricLabel.includes("forward trunk") ? "trunkInclination" : evidenceMetrics[metricLabel];
  return metricDisplay(id, observedValue, unit);
}
