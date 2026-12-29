/** Checks Axivley's synthetic review, shared evidence times and sample route selection. */

import { expect, it } from "vitest";
import { buildChartGroups } from "@/components/assess/analysis-view-model";
import { buildPoseExport } from "@/lib/benchmark/exportPose";
import { parsePoseExport } from "@/lib/benchmark/readPose";
import { advanceInvestigation } from "@/lib/investigation/session";
import { findNearestPoseFrame } from "@/lib/pose/find-nearest-pose-frame";
import { loadSampleSession } from "./session";
import { sampleKind } from "./source";

it("runs generated landmarks through 8.6 and keeps the chart, investigation, and replay on the same sample grid", () => {
  const { result, quality, analysis, assessment, investigation } = loadSampleSession(17);
  expect(parsePoseExport(buildPoseExport(result, quality))).toEqual(result);
  expect(analysis.configVersion).toBe("8.6");
  expect(assessment.rulesVersion).toBe("8.6");
  expect(quality.qualityStatus).toBe("usable");
  expect(analysis.completeRepCount).toBe(3);
  expect(analysis.viewCheck.effectiveProtocol).toBe("squat-front");
  const findings = assessment.observations.find(observation => observation.id === "front_squat_knee_medial_offset");
  expect(findings?.recurrence?.find(row => row.scope === "right")).toMatchObject({ eligibleReps: 3, affectedReps: 3 });
  if (!findings?.jumpTarget) throw new Error("Missing sample evidence");
  const { timestampMs } = findings.jumpTarget;
  const change = buildChartGroups(analysis.series).find(group => group.unit === "pp");
  expect(change?.rows.find(row => row.timestampMs === timestampMs)?.["rightKneeInwardChange-smoothed"]).toBeCloseTo(15);
  expect(findNearestPoseFrame(result.frames, timestampMs)).toMatchObject({ detected: true, timestampMs });
  expect(investigation).toMatchObject({ evidence: { kind: "knee", prior: null }, decision: { currentStep: "knee_setup" } });
  expect(advanceInvestigation(investigation, { runId: 17, revision: 0, type: "answer", step: "knee_setup", choice: "compare" })
    .decision.currentStep).toBe("matched_recheck");
});

it("accepts only one recognized sample selector", () => {
  expect(sampleKind(new URLSearchParams("sample=front-squat"))).toBe("real-video");
  expect(sampleKind(new URLSearchParams("sample=front-squat-synthetic"))).toBe("synthetic");
  expect(sampleKind(new URLSearchParams("sample=front-squat&sample=front-squat"))).toBeNull();
  expect(sampleKind(new URLSearchParams("sample=other"))).toBeNull();
});
