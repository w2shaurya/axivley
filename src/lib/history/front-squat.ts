/** Reconstructs Axivley's front squat review from compatible History summaries. */

import { frontSquatReview } from "../assessment/front-squat";
import type { SavedSessionRecord } from "./record";

const offset = "Peak offset from the ankle at ≥ 15% filtered hip drop, in % of neutral pelvic width. The neutral hip axis fixes the medial-positive direction.";
const change = "Peak change from neutral at ≥ 15% filtered hip drop, in percentage points. Positive is more medial.";
const definitions: Record<string, [string, string]> = {
  leftKneeOffset: ["%", offset], rightKneeOffset: ["%", offset],
  leftKneeInwardChange: ["pp", change], rightKneeInwardChange: ["pp", change],
  hipDisplacement: ["%", "Largest displacement from ankle midpoint in % of baseline pelvic width. Left is positive."],
  hipNeutralAlignment: ["%", "Neutral hip midpoint offset from the ankle midpoint in % of neutral pelvic width. Left is positive."],
  hipLateralExcursion: ["pp", "Largest signed change from neutral alignment in percentage points. Left is positive."],
  leftKneeNeutralAlignment: ["%", "Standing left knee offset from its ankle in % of neutral pelvic width. Medial is positive."],
  rightKneeNeutralAlignment: ["%", "Standing right knee offset from its ankle in % of neutral pelvic width. Medial is positive."],
  hipChangeAtOffsetPeak: ["pp", "Signed change from neutral hip alignment at the largest-magnitude hip offset from the ankle midpoint, in percentage points. Left is positive."],
};

/**
 * Use complete reps and recognized definitions only. Match percent offsets and percentage-point
 * changes by clip time in milliseconds, including legacy v8.5 records.
 */
export function savedFrontSquat(session: SavedSessionRecord) {
  const { protocol, rulesVersion, configVersion, assessmentStatus } = session;
  if (protocol.movement !== "squat" || protocol.requestedView !== "front" ||
    !["8.5", "8.6"].includes(rulesVersion) || rulesVersion !== configVersion ||
    assessmentStatus === "capture_guidance_only" || session.analysisStatus === "unable_to_assess") return null;
  const reps = session.reps.filter(rep => rep.status === "complete").map(rep => ({ ...rep, peakValue: null }));
  const summaryMetrics = session.summaryMetrics.filter(({ id, units, convention }) =>
    definitions[id]?.[0] === units && definitions[id]?.[1] === convention);
  if (!reps.length || !summaryMetrics.length) return null;
  return frontSquatReview({ analysis: { summaryMetrics }, reps }, undefined, rulesVersion === "8.5" ? "8.5" : "live");
}
