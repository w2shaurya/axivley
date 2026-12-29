/** Formats Axivley's benchmark results as Markdown tables and per-case evidence. */

import type { PositionReview } from "@/lib/assessment/types";
import { events } from "./manifest";
import type { BenchmarkReport } from "./run";
import { weakTemporalIouThreshold } from "./timing";

const number = (value: number | null) => value === null ? "—" : value.toFixed(3);
type Aggregate = BenchmarkReport["aggregate"];
type Confusion = Aggregate["confusion"]["view"];

function confusionTable(title: string, { matching, annotated, total, matrix }: Confusion) {
  const rows = Object.entries(matrix).flatMap(([expected, predictions]) =>
    Object.entries(predictions).map(([predicted, count]) => `| ${expected} | ${predicted} | ${count} |`));
  return [
    `### ${title}`, "", `Exact agreement ${matching}/${annotated}. Reference coverage ${annotated}/${total}.`, "",
    ...(rows.length ? ["| Reference | Prediction | Cases |", "| --- | --- | ---: |", ...rows, ""] : []),
  ];
}

function summary(title: string, result: Aggregate) {
  const { caseCount, count, timing, quality } = result;
  const failed = Object.entries(result.failedInputsByReason).map(([reason, n]) => `${reason} ${n}/${caseCount}`);
  const totals = result.outcomeTotals;
  const reasons = Object.entries(totals.suppressionsByReason).map(([reason, n]) => `${reason} ${n}`);
  return [
    `## ${title} (${caseCount})`, "",
    `- Failed inputs ${result.failedInputs}/${caseCount}${failed.length ? ` (${failed.join(", ")})` : ""}.`,
    ...(["measuredSide", "facingDirection"] as const).map(key => {
      const match = result.matches[key];
      return `- ${key} matches ${match.matching}/${match.annotated}. Reference coverage ${match.annotated}/${caseCount}.`;
    }),
    ...Object.entries(result.assessmentStatuses).map(([status, n]) => `- ${status} assessments ${n}/${caseCount}.`),
    ...Object.entries(quality.predicted).map(([status, n]) => `- ${status} movement tracking results ${n}/${caseCount}.`),
    `- Neutral observations ${totals.neutralObservations}. Review observations ${totals.reviewObservations}. Within band without observation ${totals.withinBandNoObservation}.`,
    `- Summary measurements available ${totals.availableMeasurements}, unavailable ${totals.unavailableMeasurements}.`,
    `- Rule suppressions ${totals.ruleSuppressions}${reasons.length ? ` (${reasons.join(", ")})` : ""}. Partial suppressions ${totals.partialSuppressions}.`,
    `- Applicable rules ${totals.applicableRules} = ${totals.neutralObservations} neutral + ${totals.reviewObservations} review + ${totals.withinBandNoObservation} within band without observation + ${totals.applicableSuppressions} suppressed.`,
    `- Highlighted samples ${result.totalHighlights} across ${caseCount} cases.`,
    `- Exact count matches ${count.matching}/${count.annotated}. Count MAE ${number(count.mae)} reps with coverage ${count.scored}/${count.annotated}. Unavailable ${count.unavailable}/${count.annotated}. Count reference coverage ${count.annotated}/${caseCount}.`,
    `- Timing reference coverage ${timing.annotatedCases}/${caseCount}. Prediction coverage ${timing.coveredCases}/${timing.annotatedCases}. Matched ${timing.matched}/${timing.referenceReps} reference reps and ${timing.matched}/${timing.predictedReps} predicted reps. Missed ${timing.unmatchedExpected}/${timing.referenceReps}. Extra ${timing.unmatchedPredicted}/${timing.predictedReps}.`,
    `- Temporal IoU across ${timing.overlap.matchedPairs} pairs. Mean ${number(timing.overlap.mean)}, median ${number(timing.overlap.median)}, minimum ${number(timing.overlap.minimum)}. Weak overlaps (<${weakTemporalIouThreshold}) ${timing.overlap.weakMatches}/${timing.overlap.matchedPairs}.`,
    "", "| Count expectation | Exact matches | Completed outcomes | Returned counts | Returned-count MAE (reps) | MAE pairs |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...(["expectedToCount", "expectedToWithhold"] as const).map(key => {
      const row = result.countByExpectation[key];
      const name = key === "expectedToCount" ? "Expected to count" : "Expected to withhold";
      return `| ${name} | ${row.matching}/${row.annotated} | ${row.completed}/${row.cases} | ${row.returned}/${row.cases} | ${number(row.mae)} | ${row.maeCases} |`;
    }),
    "", "| Event | Unit | Pairs | MAE | Median absolute error | Max absolute error | Mean signed error | Median signed error |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...events.flatMap(event => Object.entries(timing.events[event]).map(([unit, stats]) =>
      `| ${event} | ${unit} | ${timing.matched} | ${number(stats.mae)} | ${number(stats.medianAbsoluteError)} | ${number(stats.maxAbsoluteError)} | ${number(unit === "ms" ? timing.signedMs[event].mean : null)} | ${number(unit === "ms" ? timing.signedMs[event].median : null)} |`)),
    "",
    ...confusionTable("View status", result.confusion.view),
    ...confusionTable("Effective protocol", result.confusion.effectiveProtocol),
    ...confusionTable("Movement tracking quality class", quality.classes),
    ...confusionTable("Movement tracking acceptance", quality.acceptance),
  ];
}

type Clip = BenchmarkReport["clips"][number];

function precise(value: number, threshold?: number) {
  const rounded = Number(value.toPrecision(12));
  return threshold !== undefined && Math.abs(rounded) === threshold && Math.abs(value) !== threshold
    ? String(value) : String(rounded);
}

function positionRow(label: string, position: PositionReview) {
  const { peak, trigger, thresholdPct, medianOffsetPct, eligibleReps, crossingReps } = position;
  const change = trigger?.change;
  const relative = !change ? "—" : change.status === "available" ? `${precise(change.changePp)} pp` : "unavailable";
  const median = medianOffsetPct === null ? "unavailable" : `${precise(medianOffsetPct)}%`;
  const strongest = peak ? `${precise(peak.offsetPct, thresholdPct)}%` : "unavailable";
  return `| ${label} | ${median} | ${strongest} | ${trigger?.repIndex ?? "—"} | ${trigger?.timestampMs ?? "—"} | > ${thresholdPct}% | ${eligibleReps} | ${crossingReps ?? "—"} | ${relative} |`;
}

function frontSquatRows({ knees, hip }: NonNullable<Clip["frontSquat"]>) {
  const excursion = hip.maxExcursion;
  return [
    "", "Knee offsets are positive inward. Hip offsets are signed, positive to the left. The hip rule uses absolute offset.",
    "", "| Position | Clip median | Strongest eligible peak | Trigger rep | Trigger (ms) | Threshold | Eligible reps | Crossing reps | Change from standing at trigger |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    positionRow("Left knee", knees.left), positionRow("Right knee", knees.right), positionRow("Hip", hip),
    ...(excursion ? ["", `Largest hip excursion from standing ${precise(excursion.changePp)} pp in rep ${excursion.repIndex} at ${excursion.timestampMs} ms.`] : []),
  ];
}

function otherRuleRows(clip: Clip) {
  const observations = [...clip.neutralObservations, ...clip.reviewObservations];
  const rows = observations.flatMap(({ id, evidence, jumpTarget }) => {
    const counts = clip.ruleInputs.find(input => input.id === id)?.recurrence ?? [];
    return [
      `- ${id}${jumpTarget ? ` (rep ${jumpTarget.repIndex ?? "—"} at ${jumpTarget.timestampMs} ms)` : ""}`,
      ...evidence.map(item => `  - ${item.metricLabel} ${precise(item.observedValue)} ${item.unit}. ${item.ruleDescription}`),
      ...counts.map(row => `  - ${row.eligibleReps} eligible reps, ${row.affectedReps ?? "—"} crossing. Strongest ${row.extremeValue === null ? "unavailable" : precise(row.extremeValue)} ${row.unit}.`),
    ];
  });
  return [...rows, ...clip.withinBandNoObservation.map(({ id, threshold, recurrence }) => {
    const strongest = recurrence.extremeValue === null ? "unavailable" : precise(recurrence.extremeValue, threshold);
    return `- ${id} within band. Strongest ${strongest} ${recurrence.unit}, absolute limit ${threshold} ${recurrence.unit}. ${recurrence.eligibleReps} eligible reps, ${recurrence.affectedReps ?? "—"} crossing.`;
  })];
}

function caseOutcomes(clip: Clip) {
  const { neutralObservations, reviewObservations, withinBandNoObservation, ruleSuppressions, measurementAvailability } = clip;
  const list = (items: readonly string[]) => `${items.length}${items.length ? ` (${items.join(", ")})` : ""}`;
  const ids = (items: readonly { id: string }[]) => list(items.map(item => item.id));
  return [
    "", `- Neutral observations ${ids(neutralObservations)}. Review observations ${ids(reviewObservations)}.`,
    `- Within band without observation ${ids(withinBandNoObservation)}.`,
    `- Rule suppressions ${list(ruleSuppressions.map(item => `${item.id} [${item.reason}${item.scope === "partial" ? ", partial" : ""}]`))}. Applicable suppressions ${clip.applicableSuppressions} of ${clip.applicableRules} applicable rules.`,
    `- Summary measurements available ${list(measurementAvailability.available)}. Unavailable ${list(measurementAvailability.unavailable)}.`,
    ...(clip.frontSquat ? frontSquatRows(clip.frontSquat) : otherRuleRows(clip)),
  ];
}

function caseDetails(clip: Clip) {
  const lines = [`### ${clip.clipId} (${clip.requestedProtocol})`, ""];
  if (clip.outcome === "failed") lines.push(`Input failed (${clip.failureReason}).`);
  else {
    const { quality } = clip;
    lines.push(`Config ${clip.configVersion}, rules ${clip.rulesVersion}. ${clip.qualityStatus} whole-pose tracking. ${clip.trackingQualityClass} movement tracking. ${clip.analysisStatus} analysis.`,
      `Pose coverage ${number(quality.poseCoverageRatio * 100)}%. Crop risk ${number(quality.cropRiskRatio * 100)}%. Maximum gap ${quality.maxGapMs} ms. Whole-pose reasons ${quality.reasons.join(", ") || "—"}. Movement reasons ${clip.movementQuality.reasons.join(", ") || "—"}.`);
  }
  const countStatus = clip.outcome === "failed" ? "unavailable" : clip.countEligible ? "returned" : "withheld";
  lines.push(`Reference count ${clip.expectedCount ?? "—"}. Count error ${clip.countError ?? "—"}. Count prediction ${countStatus}.`);
  if (clip.timing) {
    const timing = clip.timing;
    lines.push(`Matched ${timing.pairs.length}/${timing.referenceReps} reference reps. Missed ${timing.unmatchedExpected}/${timing.referenceReps}. Extra ${timing.unmatchedPredicted}/${timing.predictedReps}.`);
    if (timing.pairs.length) {
      lines.push("", "| Predicted rep | Reference rep | Temporal IoU | Weak overlap | Start / turn / end signed error (ms) | Absolute error (ms) | Approx. sampled frames |",
        "| ---: | ---: | ---: | --- | --- | --- | --- |",
        ...timing.pairs.map(pair =>
          `| ${pair.predictedIndex + 1} | ${pair.expectedIndex + 1} | ${number(pair.temporalIou)} | ${pair.weakOverlap ? "yes" : "—"} | ${events.map(event => pair.errors[event].errorMs).join(" / ")} | ${events.map(event => Math.abs(pair.errors[event].errorMs)).join(" / ")} | ${events.map(event => number(pair.errors[event].errorFrames)).join(" / ")} |`));
    }
  }
  return [...lines, ...caseOutcomes(clip), "", ...clip.summaryMetrics.map(metric => `- ${metric.label} ${metric.value === null ? "unavailable" : `${number(metric.value)} ${metric.units}`}`), ""];
}

/**
 * Show all requests, unique primary clips and cross-view cases separately. Include evaluation
 * provenance when supplied.
 */
export function formatBenchmarkMarkdown({ clips, aggregate, uniqueClips, crossViewRequests, crossViewPoseSources, evaluation }:
  BenchmarkReport & { evaluation?: { commit: string; deployment: string; attemptLogSha256: string } }) {
  const sources = { request_export: "Request export", browser_attempt: "Browser attempt", counterfactual: "Counterfactual replay",
    unavailable: "Unavailable" } as const;
  const crossViewSources = (Object.keys(sources) as (keyof typeof sources)[]).flatMap(key =>
    crossViewPoseSources[key] ? [`${sources[key]} ${crossViewPoseSources[key]}`] : []);
  return [
    "# Axivley benchmark", "",
    ...(evaluation ? [`Evaluated commit ${evaluation.commit}. Production deployment ${evaluation.deployment}.`,
      `Attempt-log SHA-256 ${evaluation.attemptLogSha256}.`, ""] : []),
    "| Clip ID | Case role | Requested | Effective | View | Side / facing | Reps | Assessment | Reviews | Highlights | Pose source |",
    "| --- | --- | --- | --- | --- | --- | ---: | --- | --- | ---: | --- |",
    ...clips.map(clip => {
      const reviews = clip.reviewObservations.map(({ id }) => id).join(", ") || "—";
      return `| ${clip.clipId} | ${clip.caseRole} | ${clip.requestedProtocol} | ${clip.effectiveProtocol ?? "—"} | ${clip.viewCheck?.status ?? "unavailable"} | ${clip.measuredSide ?? "—"} / ${clip.facingDirection ?? "—"} | ${clip.completeRepCount ?? "—"} | ${clip.assessmentStatus ?? "unavailable"} | ${reviews} | ${clip.highlightCounts.total} | ${clip.poseSource ? sources[clip.poseSource] : "—"} |`;
    }),
    "", ...summary("All request cases", aggregate), ...summary("Unique clips using primary cases", uniqueClips),
    ...summary("Cross-view requests", crossViewRequests),
    ...(crossViewSources.length ? [`Secondary pose sources by request. ${crossViewSources.join(". ")}.`, ""] : []),
    "## Per-case measurements", "", ...clips.flatMap(caseDetails),
  ].join("\n");
}
