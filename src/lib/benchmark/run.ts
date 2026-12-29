/** Runs Axivley's review against annotated cases and aggregates benchmark results. */

import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { protocols } from "@/lib/pose/protocols";
import type { BenchmarkCase } from "./manifest";
import { caseOutcomes, outcomeTotals } from "./outcomes";
import { parsePoseExport } from "./readPose";
import { scoreTiming, scoreUnavailableTiming, summarizeOverlap, summarizeSignedTiming, summarizeTiming } from "./timing";

/**
 * Check movement and reference times against the clip. Replay with the requested view, including
 * counterfactual requests.
 */
function analyzeBenchmarkCase(entry: BenchmarkCase, extraction: ReturnType<typeof parsePoseExport>) {
  const { movement, requestedView } = protocols[entry.requestedProtocol];
  if (extraction.clip.movement !== movement) throw new Error("The requested movement differs from the pose export.");
  const { sampleFps, durationS } = extraction.clip;
  if (entry.reps?.some(rep => rep.endMs > Math.round(durationS * 1000))) {
    throw new Error("A reference repetition ends after the clip.");
  }
  const requested = { ...extraction, clip: { ...extraction.clip, requestedView } };
  const { quality, analysis, assessment } = reviewExtraction(requested);
  const { viewCheck, measuredSide, facingDirection, completeRepCount } = analysis;
  const { effectiveProtocol } = viewCheck;
  return {
    outcome: "completed" as const, effectiveProtocol,
    configVersion: analysis.configVersion, rulesVersion: assessment.rulesVersion, sampleFps,
    viewCheck, measuredSide, facingDirection, trackingSource: analysis.trackingSource,
    qualityStatus: quality.qualityStatus, analysisStatus: analysis.assessmentStatus, assessmentStatus: assessment.status,
    movementQuality: analysis.movementQuality, trackingQualityClass: analysis.movementQuality.trackingQualityClass,
    quality, countEligible: analysis.countEligible, completeRepCount,
    reps: analysis.reps, summaryMetrics: analysis.summaryMetrics,
    ...caseOutcomes(assessment, analysis.summaryMetrics),
    reviewObservations: assessment.observations.filter(item => item.severity === "review")
      .map(({ id, evidence, jumpTarget }) => ({ id, evidence, jumpTarget })),
    highlightCounts: {
      total: analysis.highlights.length,
      bySeries: Object.fromEntries(analysis.series.map(({ id }) => [id, analysis.highlights.filter(h => h.seriesId === id).length])),
    },
  };
}

type FailureReason = "unextracted" | "pose_missing" | "pose_unreadable" | "pose_invalid" | "pose_mismatch" |
  "pose_digest_mismatch" | "attempt_missing" | "attempt_failed" | "attempt_skipped" | "attempt_provenance_mismatch";
type PoseSource = "request_export" | "browser_attempt" | "counterfactual";

function failedPrediction(failureReason: FailureReason) {
  return {
    outcome: "failed" as const, failureReason, effectiveProtocol: null,
    configVersion: null, rulesVersion: null, sampleFps: null,
    viewCheck: null, measuredSide: null, facingDirection: null, trackingSource: null,
    qualityStatus: null, quality: null, movementQuality: null, trackingQualityClass: null, analysisStatus: null, assessmentStatus: null,
    countEligible: false, completeRepCount: null,
    ...caseOutcomes(),
    reps: [], summaryMetrics: [], reviewObservations: [], highlightCounts: { total: 0, bySeries: {} },
  };
}

/**
 * Compare eligible counts and timings with available references. Keep failed or withheld results
 * distinct from a measured zero.
 */
export function scoreBenchmarkCase(entry: BenchmarkCase,
  prediction: ReturnType<typeof analyzeBenchmarkCase> | ReturnType<typeof failedPrediction>, poseSource?: PoseSource) {
  const available = prediction.outcome === "completed";
  const viewAnnotated = entry.expectedViewStatus !== null;
  const expectedCount = entry.countEligible === false ? null : entry.completeRepCount ?? null;
  const count = prediction.countEligible ? prediction.completeRepCount : null;
  const timing = entry.reps == null ? null : prediction.countEligible && available
    ? scoreTiming(prediction.reps.filter(rep => rep.status === "complete"), entry.reps, prediction.sampleFps)
    : scoreUnavailableTiming(entry.reps);
  const referenceQualityClass = entry.referenceQualityClass ?? null;
  return {
    ...prediction, poseSource, clipId: entry.clipId, tags: entry.tags, requestedProtocol: entry.requestedProtocol,
    split: entry.split, actualView: entry.actualView, caseRole: entry.caseRole,
    expectedEffectiveProtocol: entry.expectedEffectiveProtocol, expectedViewStatus: entry.expectedViewStatus,
    expectedMeasuredSide: entry.expectedMeasuredSide ?? null, expectedFacingDirection: entry.expectedFacingDirection ?? null,
    referenceCountEligible: entry.countEligible ?? null, referenceCount: entry.completeRepCount ?? null,
    referenceQualityClass,
    referenceQualityEligible: entry.referenceQualityEligible ?? (referenceQualityClass === null ? null : referenceQualityClass !== "unusable"),
    expectedCount, countError: expectedCount === null || count === null ? null : count - expectedCount, timing,
    timingCovered: timing !== null && prediction.countEligible,
    matches: {
      effectiveProtocol: viewAnnotated ? available && prediction.effectiveProtocol === entry.expectedEffectiveProtocol : null,
      view: viewAnnotated ? available && prediction.viewCheck.status === entry.expectedViewStatus : null,
      measuredSide: entry.expectedMeasuredSide === undefined ? null : prediction.measuredSide === entry.expectedMeasuredSide,
      facingDirection: entry.expectedFacingDirection === undefined ? null : prediction.facingDirection === entry.expectedFacingDirection,
    },
  };
}

/** Preserve a failed request and its reference data in the scoring denominator. */
export function failedBenchmarkCase(entry: BenchmarkCase, reason: FailureReason) {
  return scoreBenchmarkCase(entry, failedPrediction(reason));
}

/** Validate an exported pose before scoring. Record invalid input as a failed case. */
export function runBenchmarkCase(entry: BenchmarkCase, input: unknown) {
  let extraction;
  try {
    extraction = parsePoseExport(input);
  } catch {
    return failedBenchmarkCase(entry, "pose_invalid");
  }
  return runParsedBenchmarkCase(entry, extraction);
}

/** Score a validated extraction with its pose source and requested protocol. */
export function runParsedBenchmarkCase(entry: BenchmarkCase, extraction: ReturnType<typeof parsePoseExport>, poseSource?: PoseSource) {
  return scoreBenchmarkCase(entry, analyzeBenchmarkCase(entry, extraction), poseSource);
}

export type ClipBenchmark = ReturnType<typeof runBenchmarkCase>;

function matchRate(values: (boolean | null)[]) {
  const annotated = values.filter(match => match !== null).length;
  const matching = values.filter(Boolean).length;
  return { annotated, matching, rate: annotated ? matching / annotated : null };
}

function frequencies(values: readonly string[]) {
  const counts: Record<string, number> = {};
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

function confusion(entries: readonly { expected: string; predicted: string }[], total: number) {
  const matrix: Record<string, Record<string, number>> = {};
  for (const { expected, predicted } of entries) {
    const row = matrix[expected] ??= {};
    row[predicted] = (row[predicted] ?? 0) + 1;
  }
  return { ...matchRate(entries.map(({ expected, predicted }) => expected === predicted)), total, matrix };
}

function categoricalSummary(clips: readonly ClipBenchmark[]) {
  const labeledViews = clips.filter(clip => clip.expectedViewStatus !== null);
  return {
    view: confusion(labeledViews.map(clip => ({
      expected: clip.expectedViewStatus!, predicted: clip.viewCheck?.status ?? "unavailable",
    })), clips.length),
    effectiveProtocol: confusion(labeledViews.map(clip => ({
      expected: clip.expectedEffectiveProtocol ?? "none",
      predicted: clip.outcome === "failed" ? "unavailable" : clip.effectiveProtocol ?? "none",
    })), clips.length),
  };
}

function qualitySummary(clips: readonly ClipBenchmark[]) {
  return {
    predicted: frequencies(clips.map(clip => clip.trackingQualityClass ?? "unavailable")),
    classes: confusion(clips.flatMap(clip => clip.referenceQualityClass === null ? [] : [{
      expected: clip.referenceQualityClass,
      predicted: clip.trackingQualityClass ?? "unavailable",
    }]), clips.length),
    acceptance: confusion(clips.flatMap(clip => clip.referenceQualityEligible === null ? [] : [{
      expected: clip.referenceQualityEligible ? "accepted" : "rejected",
      predicted: clip.trackingQualityClass === null ? "unavailable" : clip.trackingQualityClass === "unusable" ? "rejected" : "accepted",
    }]), clips.length),
  };
}

/**
 * Separate expected counts from expected refusals so missing predictions cannot inflate count
 * accuracy.
 */
function countByExpectation(clips: readonly ClipBenchmark[]) {
  const expectWithhold = (clip: ClipBenchmark) => clip.referenceCountEligible === false ||
    protocols[clip.requestedProtocol].movement === "arm-raise" &&
    (clip.expectedViewStatus === "conflict" || clip.expectedViewStatus === "uncertain");
  const withhold = clips.filter(expectWithhold);
  const count = clips.filter(clip => !expectWithhold(clip) &&
    (clip.referenceCountEligible === true || clip.referenceCount !== null));
  function summarize(cases: readonly ClipBenchmark[], withholdExpected: boolean) {
    const completed = cases.filter(clip => clip.outcome === "completed");
    const returns = completed.filter(clip => clip.countEligible && clip.completeRepCount !== null);
    const errors = returns.flatMap(clip => clip.referenceCount === null ? []
      : [Math.abs(clip.completeRepCount! - clip.referenceCount)]);
    const matching = withholdExpected ? completed.length - returns.length : returns.filter(clip =>
      clip.referenceCount === clip.completeRepCount).length;
    const annotated = withholdExpected ? cases.length : cases.filter(clip => clip.referenceCount !== null).length;
    return { cases: cases.length, matching, annotated, completed: completed.length, returned: returns.length,
      maeCases: errors.length, mae: errors.length ? errors.reduce((sum, error) => sum + error, 0) / errors.length : null };
  }
  return { expectedToCount: summarize(count, false), expectedToWithhold: summarize(withhold, true) };
}

/**
 * Summarize counts, view and quality outcomes, rule coverage and matched rep timing for the
 * supplied cases.
 */
export function aggregateBenchmarks(clips: readonly ClipBenchmark[]) {
  const failures = clips.flatMap(clip => clip.outcome === "failed" ? [clip.failureReason] : []);
  const countCases = clips.filter(clip => clip.expectedCount !== null);
  const errors = countCases.flatMap(clip => clip.countError === null ? [] : [clip.countError]);
  const countMatches = matchRate(countCases.map(clip => clip.countError === 0));
  const timingCases = clips.flatMap(clip => clip.timing ?? []);
  const pairs = timingCases.flatMap(timing => timing.pairs);
  return {
    caseCount: clips.length,
    failures: frequencies(failures),
    failedInputs: failures.length,
    failedInputsByReason: frequencies(failures.map(reason => reason === "unextracted" ? "pose_path_missing" : reason)),
    outcomeTotals: outcomeTotals(clips),
    assessmentStatuses: frequencies(clips.map(clip => clip.assessmentStatus ?? "unavailable")),
    reviewObservations: frequencies(clips.flatMap(clip => clip.reviewObservations.map(({ id }) => id))),
    totalHighlights: clips.reduce((sum, clip) => sum + clip.highlightCounts.total, 0),
    matches: {
      view: matchRate(clips.map(clip => clip.matches.view)),
      effectiveProtocol: matchRate(clips.map(clip => clip.matches.effectiveProtocol)),
      measuredSide: matchRate(clips.map(clip => clip.matches.measuredSide)),
      facingDirection: matchRate(clips.map(clip => clip.matches.facingDirection)),
    },
    confusion: categoricalSummary(clips), quality: qualitySummary(clips),
    count: {
      ...countMatches, scored: errors.length, unavailable: countCases.length - errors.length,
      mae: errors.length ? errors.reduce((sum, error) => sum + Math.abs(error), 0) / errors.length : null,
    },
    countByExpectation: countByExpectation(clips),
    timing: {
      annotatedCases: timingCases.length, coveredCases: clips.filter(clip => clip.timingCovered).length,
      matched: pairs.length,
      referenceReps: timingCases.reduce((sum, timing) => sum + timing.referenceReps, 0),
      predictedReps: timingCases.reduce((sum, timing) => sum + timing.predictedReps, 0),
      unmatchedPredicted: timingCases.reduce((sum, timing) => sum + timing.unmatchedPredicted, 0),
      unmatchedExpected: timingCases.reduce((sum, timing) => sum + timing.unmatchedExpected, 0),
      events: summarizeTiming(pairs), signedMs: summarizeSignedTiming(pairs), overlap: summarizeOverlap(pairs),
    },
  };
}

/** Report all requests, one primary case per clip and cross-view requests with their pose sources. */
export function buildBenchmarkReport(clips: readonly ClipBenchmark[]) {
  const primary = new Map<string, ClipBenchmark>();
  for (const clip of clips) {
    if (clip.caseRole === "primary" || (clip.caseRole !== "cross-view" && !primary.has(clip.clipId))) {
      primary.set(clip.clipId, clip);
    }
  }
  const primaryCases = [...primary.values()];
  const primarySet = new Set(primaryCases);
  const cases = clips.map(clip => ({ ...clip, caseRole: primarySet.has(clip) ? "primary" as const : "cross-view" as const }));
  const crossView = cases.filter(clip => clip.caseRole === "cross-view");
  return {
    clips: cases, aggregate: aggregateBenchmarks(cases),
    uniqueClips: aggregateBenchmarks(primaryCases),
    crossViewRequests: aggregateBenchmarks(crossView),
    crossViewPoseSources: frequencies(crossView.flatMap(clip =>
      clip.poseSource ? [clip.poseSource] : clip.outcome === "failed" ? ["unavailable"] : [])),
  };
}

export type BenchmarkReport = ReturnType<typeof buildBenchmarkReport>;
