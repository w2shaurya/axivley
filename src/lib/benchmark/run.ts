import { assessMovementAnalysis } from "@/lib/assessment/assess";
import { analyzePoseExtraction } from "@/lib/biomechanics/analyze";
import { protocolKeyFor, protocols } from "@/lib/pose/protocols";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { BenchmarkCase } from "./manifest";
import { parsePoseExport } from "./readPose";
import { scoreTiming, summarizeTiming } from "./timing";

export function runBenchmarkCase(entry: BenchmarkCase, input: unknown) {
  const extraction = parsePoseExport(input);
  const { movement, requestedView } = protocols[entry.requestedProtocol];
  if (extraction.clip.movement !== movement) throw new Error("The requested movement differs from the pose export.");
  const { sampleFps, durationS } = extraction.clip;
  if (entry.reps?.some(rep => rep.endMs > Math.round(durationS * 1000))) {
    throw new Error("A reference repetition ends after the clip.");
  }
  const requested = { ...extraction, clip: { ...extraction.clip, requestedView } };
  const quality = evaluatePoseQuality(requested);
  const analysis = analyzePoseExtraction(requested, quality);
  const assessment = assessMovementAnalysis(analysis, quality);
  const { viewCheck, measuredSide, facingDirection, completeRepCount } = analysis;
  const effectiveProtocol = viewCheck.effectiveView ? protocolKeyFor(movement, viewCheck.effectiveView) : null;
  const expectedCount = entry.completeRepCount ?? null;
  const countError = expectedCount === null || completeRepCount === null ? null : completeRepCount - expectedCount;
  return {
    clipId: entry.clipId, tags: entry.tags, requestedProtocol: entry.requestedProtocol, effectiveProtocol,
    configVersion: analysis.configVersion, rulesVersion: assessment.rulesVersion, sampleFps,
    expectedEffectiveProtocol: entry.expectedEffectiveProtocol, expectedViewStatus: entry.expectedViewStatus,
    expectedMeasuredSide: entry.expectedMeasuredSide ?? null, expectedFacingDirection: entry.expectedFacingDirection ?? null,
    viewCheck, measuredSide, facingDirection, trackingSource: analysis.trackingSource,
    matches: {
      effectiveProtocol: effectiveProtocol === entry.expectedEffectiveProtocol,
      view: viewCheck.status === entry.expectedViewStatus,
      measuredSide: entry.expectedMeasuredSide === undefined ? null : measuredSide === entry.expectedMeasuredSide,
      facingDirection: entry.expectedFacingDirection === undefined ? null : facingDirection === entry.expectedFacingDirection,
    },
    qualityStatus: quality.qualityStatus, analysisStatus: analysis.assessmentStatus, assessmentStatus: assessment.status,
    countEligible: analysis.countEligible, completeRepCount, expectedCount, countError,
    timing: entry.reps == null ? null : scoreTiming(analysis.reps.filter(rep => rep.status === "complete"), entry.reps, sampleFps),
    reps: analysis.reps, summaryMetrics: analysis.summaryMetrics,
    reviewObservations: assessment.observations.filter(item => item.severity === "review")
      .map(({ id, evidence, jumpTarget }) => ({ id, evidence, jumpTarget })),
    highlightCounts: {
      total: analysis.highlights.length,
      bySeries: Object.fromEntries(analysis.series.map(({ id }) => [id, analysis.highlights.filter(h => h.seriesId === id).length])),
    },
  };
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

export function aggregateBenchmarks(clips: readonly ClipBenchmark[]) {
  const countCases = clips.filter(clip => clip.expectedCount !== null);
  const errors = countCases.flatMap(clip => clip.countError === null ? [] : [clip.countError]);
  const countMatches = matchRate(countCases.map(clip => clip.countError === 0));
  const timingCases = clips.flatMap(clip => clip.timing ?? []);
  const pairs = timingCases.flatMap(timing => timing.pairs);
  return {
    caseCount: clips.length,
    assessmentStatuses: frequencies(clips.map(clip => clip.assessmentStatus)),
    reviewObservations: frequencies(clips.flatMap(clip => clip.reviewObservations.map(({ id }) => id))),
    totalHighlights: clips.reduce((sum, clip) => sum + clip.highlightCounts.total, 0),
    matches: {
      view: matchRate(clips.map(clip => clip.matches.view)),
      effectiveProtocol: matchRate(clips.map(clip => clip.matches.effectiveProtocol)),
      measuredSide: matchRate(clips.map(clip => clip.matches.measuredSide)),
      facingDirection: matchRate(clips.map(clip => clip.matches.facingDirection)),
    },
    count: {
      ...countMatches, scored: errors.length, unavailable: countCases.length - errors.length,
      mae: errors.length ? errors.reduce((sum, error) => sum + Math.abs(error), 0) / errors.length : null,
    },
    timing: {
      annotatedCases: timingCases.length, matched: pairs.length,
      unmatchedPredicted: timingCases.reduce((sum, timing) => sum + timing.unmatchedPredicted, 0),
      unmatchedExpected: timingCases.reduce((sum, timing) => sum + timing.unmatchedExpected, 0),
      events: summarizeTiming(pairs),
    },
  };
}

export function buildBenchmarkReport(clips: readonly ClipBenchmark[]) {
  return { clips, aggregate: aggregateBenchmarks(clips) };
}

export type BenchmarkReport = ReturnType<typeof buildBenchmarkReport>;
