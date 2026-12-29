/** Tests how Axivley's knee measurement window affects evidence on development and tuning clips. */

import { defaultAssessmentRules } from "@/lib/assessment/config";
import { analyzePoseExtraction } from "@/lib/biomechanics/analyze";
import { defaultConfig } from "@/lib/biomechanics/config";
import { quantile } from "@/lib/biomechanics/signal";
import type { MovementAnalysisResult, Side } from "@/lib/biomechanics/types";
import { protocols } from "@/lib/pose/protocols";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import { buildPoseExport } from "./exportPose";
import { parseAnnotationManifest, resolveCaseSplit, type BenchmarkCase } from "./manifest";
import { parsePoseExport } from "./readPose";
import { syntheticBenchmarkCases } from "./synthetic";
import { fixture } from "./synthetic-pose";

export const cutoffs = [5, 8, 10, 12, 15, 20] as const;
const baselinePct = defaultConfig.kneeOffsetMinHipDropPct;
const reviewPct = defaultAssessmentRules.medialKneeOffsetPct;
const legs = ["left", "right"] as const;
export type TuningSplit = "development" | "tuning";
type TuningCase = BenchmarkCase & { split: TuningSplit };
type Analysis = MovementAnalysisResult;

function assertTuningSplit(value: unknown): asserts value is TuningSplit {
  if (typeof value === "string" && /^held[-_]out$/iu.test(value.trim())) {
    throw new Error("Held-out data is outside the tuning runner scope.");
  }
  if (value !== "development" && value !== "tuning") {
    throw new Error("Tuning requires explicit development or tuning splits.");
  }
}

/**
 * Require explicit development or tuning splits and reject empty selections. Held-out cases are
 * outside the sweep.
 */
export function selectTuningCases(input: unknown, splits: readonly TuningSplit[]): TuningCase[] {
  splits.forEach(assertTuningSplit);
  const selected = parseAnnotationManifest(input, { requireExplicitSplit: true }).cases.flatMap(entry => {
    const { split } = entry;
    assertTuningSplit(split);
    return splits.includes(split) ? [{ ...entry, split }] : [];
  });
  if (!selected.length) throw new Error("No cases match the requested tuning splits.");
  return selected;
}

export type TuningInput = { pose: unknown } | {
  failure: "unextracted" | "pose_missing" | "pose_unreadable" | "pose_invalid";
};

type Peak = { positionPct: number; deltaKPp: number | null; timestampMs: number; aboveReviewBand: boolean };
type KneeRep = { repIndex: number; left: Peak | null; right: Peak | null };

function repTimes({ reps }: Analysis) {
  return reps.map(({ repIndex, status, startMs, peakOrBottomMs, endMs }) =>
    ({ repIndex, status, startMs, peakOrBottomMs, endMs }));
}

function countTimingMatch(baseline: Analysis, candidate: Analysis) {
  return baseline.countEligible === candidate.countEligible && baseline.completeRepCount === candidate.completeRepCount &&
    JSON.stringify(repTimes(baseline)) === JSON.stringify(repTimes(candidate));
}

/**
 * Pair each eligible knee offset in percent with its same-frame change in percentage points by rep
 * and side.
 */
function kneePeaks(analysis: Analysis): KneeRep[] {
  const [left, right] = legs.map(side => {
    const position = analysis.summaryMetrics.find(metric => metric.id === `${side}KneeOffset`);
    const change = analysis.summaryMetrics.find(metric => metric.id === `${side}KneeInwardChange`);
    const changes = new Map(change?.repValues.map(point => [point.repIndex, point]));
    return new Map(position?.repValues.flatMap(({ repIndex, value, timestampMs }) => {
      if (value === null || timestampMs === null) return [];
      const delta = changes.get(repIndex);
      return [[repIndex, { positionPct: value, timestampMs, deltaKPp: delta?.timestampMs === timestampMs ? delta.value : null,
        aboveReviewBand: value > reviewPct }] as const];
    }));
  });
  return analysis.reps.filter(rep => rep.status === "complete").map(({ repIndex }) =>
    ({ repIndex, left: left.get(repIndex) ?? null, right: right.get(repIndex) ?? null }));
}

function summarizeLeg(reps: readonly KneeRep[], side: Side) {
  const peaks = reps.flatMap(rep => rep[side] ?? []);
  return { eligibleReps: peaks.length, completedReps: reps.length, aboveReviewBandReps: peaks.filter(peak => peak.aboveReviewBand).length,
    medianPositionPct: quantile(peaks.map(peak => peak.positionPct)), medianDeltaKPp: quantile(peaks.map(peak => peak.deltaKPp)) };
}

function summarize(reps: readonly KneeRep[]) {
  return { left: summarizeLeg(reps, "left"), right: summarizeLeg(reps, "right") };
}

function legChanges(reps: KneeRep[], baselineReps: KneeRep[], side: Side) {
  const baseline = new Map(baselineReps.map(rep => [rep.repIndex, rep[side]]));
  return reps.flatMap(({ repIndex, [side]: current }) => {
    const previous = baseline.get(repIndex) ?? null;
    const availability = Boolean(previous) === Boolean(current) ? null : current ? "gained" : "withheld";
    const peakShift = previous !== null && current !== null &&
      (previous.positionPct !== current.positionPct || previous.timestampMs !== current.timestampMs || previous.deltaKPp !== current.deltaKPp);
    const ruleChanged = previous?.aboveReviewBand !== current?.aboveReviewBand;
    const ruleCrossing = ruleChanged && previous && current ? current.aboveReviewBand ? "above" : "within" : null;
    return availability || peakShift || ruleChanged ? [{ repIndex, side, availability, peakShift, ruleCrossing, previous, current }] : [];
  });
}

/**
 * Vary the filtered hip-drop cutoff and compare knee evidence while checking count and millisecond
 * timing parity.
 */
function sweep(extraction: ReturnType<typeof parsePoseExport>, quality: ReturnType<typeof evaluatePoseQuality>, baseline: Analysis) {
  const baselineReps = kneePeaks(baseline);
  const baselineLegs = summarize(baselineReps);
  return cutoffs.map(cutoffPct => {
    const current = cutoffPct === baselinePct ? baseline : analyzePoseExtraction(extraction, quality,
      { ...defaultConfig, kneeOffsetMinHipDropPct: cutoffPct });
    const reps = kneePeaks(current);
    const summary = summarize(reps);
    return { cutoffPct, countTimingMatch: countTimingMatch(baseline, current), repTimes: repTimes(current), reps, summary,
      changes: legs.flatMap(side => legChanges(reps, baselineReps, side)),
      clipRuleChanges: legs.filter(side => (baselineLegs[side].aboveReviewBandReps > 0) !== (summary[side].aboveReviewBandReps > 0)) };
  });
}

function readExtraction(input: TuningInput) {
  if ("failure" in input) return input;
  try {
    return { extraction: parsePoseExport(input.pose) };
  } catch {
    return { failure: "pose_invalid" as const };
  }
}

function analyzeCase(entry: TuningCase, input: TuningInput) {
  const { clipId, split, requestedProtocol, actualView, expectedViewStatus, expectedEffectiveProtocol, referenceQualityClass } = entry;
  const { requestedView, movement } = protocols[requestedProtocol];
  const identity = { clipId, split, requestedProtocol, requestedView, actualView: actualView ?? null,
    expectedViewStatus, expectedEffectiveProtocol, referenceQualityClass: referenceQualityClass ?? null };
  const parsed = readExtraction(input);
  if ("failure" in parsed) return { ...identity, failure: parsed.failure, view: null, qualityClass: null,
    completeRepCount: null, sweep: null };
  const { extraction: pose } = parsed;
  if (pose.clip.movement !== movement) throw new Error("The requested movement differs from the pose export.");
  const extraction = { ...pose, clip: { ...pose.clip, requestedView } };
  const quality = evaluatePoseQuality(extraction);
  const baseline = analyzePoseExtraction(extraction, quality);
  return { ...identity, failure: null, counterfactual: pose.clip.requestedView !== requestedView,
    view: baseline.viewCheck, qualityClass: baseline.movementQuality.trackingQualityClass,
    completeRepCount: baseline.completeRepCount,
    sweep: baseline.viewCheck.effectiveProtocol === "squat-front" && baseline.countEligible
      ? sweep(extraction, quality, baseline) : null };
}

/**
 * Validate splits before analysis and pool primary cases only. Retain per-request results and
 * unavailable comparisons.
 */
export function buildTuningReport(cases: readonly { entry: TuningCase; input: TuningInput }[]) {
  for (const { entry } of cases) assertTuningSplit(resolveCaseSplit(entry.clipId, entry.split, true));
  const primary = new Map<string, TuningCase>();
  for (const { entry } of cases) {
    if (entry.caseRole === "primary" || (entry.caseRole !== "cross-view" && !primary.has(entry.clipId))) primary.set(entry.clipId, entry);
  }
  const clips = cases.map(({ entry, input }) => ({ ...analyzeCase(entry, input), primary: primary.get(entry.clipId) === entry }));
  const aggregate = cutoffs.map((cutoffPct, index) => {
    const swept = clips.flatMap(clip => clip.sweep ? [clip.sweep[index]] : []);
    const pooled = clips.flatMap(clip => clip.primary && clip.sweep ? [clip.sweep[index]] : []);
    return { cutoffPct, primaryClips: pooled.length, comparedCases: swept.length,
      parityCases: swept.filter(row => row.countTimingMatch).length, ...summarize(pooled.flatMap(row => row.reps)) };
  });
  return { configVersion: defaultConfig.configVersion, rulesVersion: defaultAssessmentRules.rulesVersion, baselinePct, reviewPct,
    parityPassed: aggregate.every(row => row.comparedCases > 0 && row.parityCases === row.comparedCases), aggregate, clips };
}

type TuningReport = ReturnType<typeof buildTuningReport>;

function formatNumber(value: number | null | undefined) {
  return value == null ? "—" : Number(value.toFixed(3)).toString();
}

/**
 * Present cutoff sensitivity, coverage and parity with knee offsets in percent and changes in
 * percentage points.
 */
export function formatTuningMarkdown(report: TuningReport) {
  const header = "| Cutoff (%) | Left eligible / complete | Left peak (%) | Left ΔK (pp) | Right eligible / complete | Right peak (%) | Right ΔK (pp) | Rep parity |";
  const divider = "| --- | --- | --- | --- | --- | --- | --- | --- |";
  const metrics = (item: ReturnType<typeof summarize>) => legs.map(side => {
    const leg = item[side];
    return `${leg.eligibleReps} / ${leg.completedReps} | ${formatNumber(leg.medianPositionPct)} | ${formatNumber(leg.medianDeltaKPp)}`;
  }).join(" | ");
  const lines = ["# Front squat knee sensitivity", "", `Configuration ${report.configVersion} and rules ${report.rulesVersion} use a ${report.baselinePct}% baseline and a strict >${report.reviewPct}% positional review band.`,
    "", "## View and quality by request", "",
    "| Clip | Split | Request / view | Annotated view | Expected status / protocol | Detected orientation | View status / reason | Effective protocol | Torso coverage | Agreement | Shoulder ratio | Hip ratio | Movement tracking / reference | Completed reps | Input |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"];
  for (const clip of report.clips) {
    const v = clip.view;
    const status = v?.status === "uncertain" ? `${v.status} / ${v.reason}` : v?.status;
    const input = clip.failure ?? (clip.counterfactual ? "counterfactual replay" : "request export");
    lines.push(`| ${clip.clipId} | ${clip.split} | ${clip.requestedProtocol} / ${clip.requestedView} | ${clip.actualView ?? "—"} | ${clip.expectedViewStatus ?? "—"} / ${clip.expectedEffectiveProtocol ?? "—"} | ${v?.detectedView ?? "—"} | ${status ?? "—"} | ${v?.effectiveProtocol ?? "—"} | ${formatNumber(v?.torsoCoverage)} | ${formatNumber(v?.viewAgreement)} | ${formatNumber(v?.shoulderRatio)} | ${formatNumber(v?.hipRatio)} | ${clip.qualityClass ?? "—"} / ${clip.referenceQualityClass ?? "—"} | ${clip.completeRepCount ?? "—"} | ${input} |`);
  }
  lines.push("", "## Pooled primary clip results", "", `${report.aggregate[0].primaryClips} primary front-squat clips. Parity includes all swept requests.`, "", header, divider);
  for (const row of report.aggregate) lines.push(`| ${row.cutoffPct} | ${metrics(row)} | ${row.parityCases} / ${row.comparedCases} cases |`);
  for (const clip of report.clips) {
    if (!clip.sweep) continue;
    lines.push("", `## ${clip.clipId} · ${clip.requestedProtocol}${clip.primary ? " · primary" : ""}`, "", header, divider);
    for (const row of clip.sweep) lines.push(`| ${row.cutoffPct} | ${metrics(row.summary)} | ${row.countTimingMatch ? "Exact" : "Mismatch"} |`);
    for (const row of clip.sweep) {
      if (!row.changes.length) continue;
      lines.push("", `**${row.cutoffPct}% compared with ${report.baselinePct}%**`);
      for (const change of row.changes) {
        const peak = (value: Peak | null) => value ? `${formatNumber(value.positionPct)}% at ${value.timestampMs} ms (ΔK ${formatNumber(value.deltaKPp)} pp, ${value.aboveReviewBand ? "above" : "within"} band)` : "unavailable";
        const crossing = change.ruleCrossing === "above" ? " · crossed above the review band"
          : change.ruleCrossing === "within" ? " · returned within the review band" : "";
        lines.push(`- Rep ${change.repIndex}, ${change.side} · ${peak(change.previous)} → ${peak(change.current)}${crossing}`);
      }
      for (const side of row.clipRuleChanges) lines.push(`- Clip ${side} knee review ${row.summary[side].aboveReviewBandReps ? "now crosses" : "no longer crosses"} the band.`);
    }
  }
  lines.push("", "Values are descriptive comparisons of synthetic, development, or tuning cases. The aggregate pools complete rep readings from primary cases.", "");
  return lines.join("\n");
}

/** Generate a front squat whose knee readings vary across the tested hip-drop windows. */
export function syntheticSensitivityCase() {
  const motion = (index: number) => {
    const distance = Math.abs(index - 150) / 120;
    return distance >= 1 ? 0 : distance < 0.5 ? 1 - 2 * distance ** 2 : 2 * (1 - distance) ** 2;
  };
  const extraction = fixture("squat", "front", { motion, depth: () => 240 });
  for (const frame of extraction.frames) {
    if (!frame.detected) continue;
    const drop = 60 * motion(frame.frameIndex);
    frame.landmarks[25].x = (600 - 1.2 * (22 - drop)) / extraction.clip.widthPx;
    frame.landmarks[26].x = (480 + 1.2 * (3 + 0.2 * drop)) / extraction.clip.widthPx;
  }
  const entry: TuningCase = { clipId: "SYN_KNEE_SWEEP", posePath: null, split: "tuning", requestedProtocol: "squat-front",
    expectedEffectiveProtocol: "squat-front", expectedViewStatus: "matched", actualView: "front", tags: ["clean"] };
  return { entry, input: { pose: buildPoseExport(extraction, evaluatePoseQuality(extraction)) } };
}

/** Combine generated regression cases and the sensitivity fixture under the development split. */
export function syntheticTuningCases() {
  return [...syntheticBenchmarkCases().map(({ entry, pose }) => ({
    entry: { ...entry, split: "development" as const }, input: { pose },
  })), syntheticSensitivityCase()];
}
