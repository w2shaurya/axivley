import type { SummaryMetric } from "@/lib/biomechanics/types";
import { protocols, type ProtocolKey } from "@/lib/pose/protocols";
import { historySchemaVersion, type SavedSessionRecord } from "./record";

export function savedMetric(value: number | null, units: SummaryMetric["units"] = "°", id = "angle"): SummaryMetric {
  return {
    id, label: id === "angle" ? "Projected angle" : "Hip drop", units, repValues: [],
    convention: "Positive in the direction of movement.",
    ...(value === null ? { status: "unavailable", value } : { status: "available", value }),
  };
}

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
