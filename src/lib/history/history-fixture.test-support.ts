/** Supplies Axivley's History tests with synthetic summaries and versioned squat records. */

import { frontReviewFixture } from "../biomechanics/__tests__/fixtures";
import { reviewExtraction } from "../investigation/review-extraction";
import { buildSavedSessionRecord } from "./record";
import type { SummaryMetric } from "@/lib/biomechanics/types";
import { protocols, type ProtocolKey } from "@/lib/pose/protocols";
import { historySchemaVersion, type SavedSessionRecord } from "./record";

/** Build a summary in the supplied units, marking null values unavailable. */
export function savedMetric(value: number | null, units: SummaryMetric["units"] = "°", id = "angle"): SummaryMetric {
  return {
    id, label: id === "angle" ? "Projected angle" : "Hip drop", units, repValues: [],
    convention: "Positive in the direction of movement.",
    ...(value === null ? { status: "unavailable", value } : { status: "available", value }),
  };
}

/** Create a synthetic record for the chosen protocol with optional field overrides. */
export function savedSession(id: string, overrides: Partial<SavedSessionRecord> = {}, protocolKey: ProtocolKey = "squat-side"): SavedSessionRecord {
  const { movement, requestedView, label } = protocols[protocolKey];
  return {
    schemaVersion: historySchemaVersion, id, savedAtIso: "2026-12-18T12:00:00.000Z",
    clipMeta: { fileName: `${id}.mp4`, durationS: 2, widthPx: 1080, heightPx: 1920, sampleFps: 30 },
    protocol: { movement, requestedView, label },
    configVersion: "3a.1", rulesVersion: "4.1", qualityStatus: "usable", analysisStatus: "assessed", assessmentStatus: "assessed",
    completeRepCount: 1, partialRepCount: 0, measuredSide: "left", facingDirection: "right",
    summaryMetrics: [savedMetric(40), savedMetric(25, "%", "depth")],
    reps: [{ repIndex: 1, status: "complete", startMs: 0, peakOrBottomMs: 500, endMs: 1000, durationMs: 1000 }],
    observations: [{ id: "side_squat_knee_flexion_range", category: "depth_range", severity: "neutral", title: "Projected knee flexion",
      evidence: [{ metricLabel: "Median peak flexion", observedValue: 40, unit: "°" }] }],
    limitations: ["Only the near side was measured."],
    ...overrides,
  };
}

/** Model a v8.5 front squat with legacy offset definitions and millisecond evidence times. */
export function legacyFrontSquat() {
  const offset = "Peak offset from the ankle at ≥ 15% filtered hip drop, in % of neutral pelvic width. The neutral hip axis fixes the medial-positive direction.";
  const change = "Peak change from neutral at ≥ 15% filtered hip drop, in percentage points. Positive is more medial.";
  const metric = (id: string, units: "%" | "pp", value: number, convention: string, timestampMs: number | null): SummaryMetric =>
    ({ id, label: id, units, value, convention, status: "available", repValues: [{ repIndex: 1, value, timestampMs }] });
  return savedSession("legacy", {
    configVersion: "8.5", rulesVersion: "8.5", measuredSide: "none", facingDirection: "unknown",
    observations: [{ id: "front_squat_knee_medial_offset", title: "Medial knee offset", severity: "review",
      category: "alignment", evidence: [{ metricLabel: "Right peak medial offset", unit: "%", observedValue: 15 }] }],
    limitations: [],
    summaryMetrics: [
      metric("leftKneeOffset", "%", 0, offset, 500), metric("rightKneeOffset", "%", 15, offset, 500),
      metric("hipDisplacement", "%", 13, "Largest displacement from ankle midpoint in % of baseline pelvic width. Left is positive.", 450),
      metric("leftKneeInwardChange", "pp", 0, change, 500), metric("rightKneeInwardChange", "pp", -12.5, change, 500),
      metric("hipNeutralAlignment", "%", 12, "Neutral hip midpoint offset from the ankle midpoint in % of neutral pelvic width. Left is positive.", null),
      metric("hipLateralExcursion", "pp", -4, "Largest signed change from neutral alignment in percentage points. Left is positive.", 600),
    ],
  }, "squat-front");
}

/** Run a synthetic front squat through the current review and History serializer. */
export function currentFrontSquat() {
  const result = reviewExtraction(frontReviewFixture());
  return buildSavedSessionRecord({ ...result, id: "current", savedAtIso: "2026-12-19T12:00:00.000Z",
    clip: result.result.clip, note: "" });
}
