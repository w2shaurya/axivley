/** Checks Axivley's browser review against offline replay of the same pose export. */

import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { protocols } from "@/lib/pose/protocols";
import { type BenchmarkCase, isRecord } from "./manifest";
import { parsePoseExport } from "./readPose";

/**
 * Recompute the comparison snapshot after checking the requested protocol and reference times
 * against clip duration.
 */
export function replayParityCase(entry: BenchmarkCase, input: unknown) {
  const extraction = parsePoseExport(input);
  const { movement, requestedView } = protocols[entry.requestedProtocol];
  if (extraction.clip.movement !== movement || extraction.clip.requestedView !== requestedView ||
    entry.reps?.some(rep => rep.endMs > Math.round(extraction.clip.durationS * 1000))) {
    throw new Error("Pose export does not match the request or reference interval.");
  }
  const { quality, analysis, assessment } = reviewExtraction(extraction);
  const { qualityStatus, reasons, poseCoverageRatio, cropRiskRatio, maxGapMs } = quality;
  const { configVersion, viewCheck, countEligible, completeRepCount, reps, summaryMetrics } = analysis;
  return {
    configVersion, rulesVersion: assessment.rulesVersion,
    quality: { qualityStatus, reasons, poseCoverageRatio, cropRiskRatio, maxGapMs },
    measuredSide: analysis.measuredSide, facingDirection: analysis.facingDirection, trackingSource: analysis.trackingSource,
    movementQuality: analysis.movementQuality, analysisStatus: analysis.assessmentStatus, analysisReasons: analysis.reasons,
    viewCheck, countEligible, completeRepCount, partialRepCount: reps.filter(rep => rep.status === "partial").length,
    reps, summaryMetrics, assessmentStatus: assessment.status, frontSquat: assessment.frontSquat ?? null,
    observations: assessment.observations.map(({ id, title, detail, cue, severity, evidence, recurrence, jumpTarget }) => ({
      id, title, detail, cue, severity, evidence, recurrence: recurrence ?? [], jumpTarget: jumpTarget ?? null,
    })),
  };
}

export const missingPairReasons = [
  "browser_not_attempted", "browser_failed", "browser_snapshot_missing", "pose_path_missing",
  "pose_missing", "pose_unreadable", "pose_changed", "pose_invalid", "version_mismatch",
] as const;
export type MissingPairReason = typeof missingPairReasons[number];

/** Report exact field paths for mismatches, including array order and object shape. */
function differences(browser: unknown, replay: unknown, path: string): string[] {
  if (browser === replay) return [];
  if (Array.isArray(browser) && Array.isArray(replay)) {
    if (browser.length !== replay.length) return [path];
    return replay.flatMap((value, index) => differences(browser[index], value, `${path}[${index}]`));
  }
  if (isRecord(browser) && isRecord(replay)) {
    const keys = Object.keys(replay);
    if (Object.keys(browser).length !== keys.length) return [path];
    return keys.flatMap(key => differences(browser[key], replay[key], path ? `${path}.${key}` : key));
  }
  return [path || "snapshot"];
}

/**
 * Require matching configuration and rule versions before comparing exact results. Treat
 * unavailable snapshots as missing pairs.
 */
export function compareParity(browser: unknown, replay: ReturnType<typeof replayParityCase>) {
  if (!isRecord(browser)) return { status: "missing" as const, reason: "browser_snapshot_missing" as const };
  if (browser.configVersion !== replay.configVersion || browser.rulesVersion !== replay.rulesVersion) {
    return { status: "missing" as const, reason: "version_mismatch" as const };
  }
  const fields = differences(browser, replay, "");
  return fields.length ? { status: "different" as const, fields } : { status: "match" as const };
}
