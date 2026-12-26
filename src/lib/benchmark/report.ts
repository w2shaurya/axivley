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
  const failed = Object.entries(result.failures).map(([reason, n]) => `${reason} ${n}/${caseCount}`);
  const reviews = Object.values(result.reviewObservations).reduce((sum, n) => sum + n, 0);
  return [
    `## ${title} (${caseCount})`, "",
    `- Failed inputs ${Object.values(result.failures).reduce((sum, n) => sum + n, 0)}/${caseCount}${failed.length ? ` (${failed.join(", ")})` : ""}.`,
    ...(["measuredSide", "facingDirection"] as const).map(key => {
      const match = result.matches[key];
      return `- ${key} matches ${match.matching}/${match.annotated}. Reference coverage ${match.annotated}/${caseCount}.`;
    }),
    ...Object.entries(result.assessmentStatuses).map(([status, n]) => `- ${status} assessments ${n}/${caseCount}.`),
    ...Object.entries(quality.predicted).map(([status, n]) => `- ${status} movement tracking results ${n}/${caseCount}.`),
    `- Review observations ${reviews} and highlighted samples ${result.totalHighlights} across ${caseCount} cases.`,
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

function caseDetails(clip: BenchmarkReport["clips"][number]) {
  const lines = [`### ${clip.clipId} (${clip.requestedProtocol})`, ""];
  if (clip.outcome === "failed") lines.push(`Input failed (${clip.failureReason}).`);
  else {
    const { quality } = clip;
    lines.push(`Config ${clip.configVersion}, rules ${clip.rulesVersion}. ${clip.qualityStatus} whole-pose tracking. ${clip.trackingQualityClass} movement tracking. ${clip.analysisStatus} analysis.`,
      `Pose coverage ${number(quality.poseCoverageRatio * 100)}%. Crop risk ${number(quality.cropRiskRatio * 100)}%. Maximum gap ${quality.maxGapMs} ms. Whole-pose reasons ${quality.reasons.join(", ") || "—"}. Movement reasons ${clip.movementQuality.reasons.join(", ") || "—"}.`);
  }
  lines.push(`Reference count ${clip.expectedCount ?? "—"}. Count error ${clip.countError ?? "—"}.`);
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
  return [...lines, "", ...clip.summaryMetrics.map(metric => `- ${metric.label} ${number(metric.value)} ${metric.units}`), ""];
}

export function formatBenchmarkMarkdown({ clips, aggregate, uniqueClips, crossViewRequests, crossViewPoseSources, evaluation }:
  BenchmarkReport & { evaluation?: { commit: string; deployment: string; attemptLogSha256: string } }) {
  const sources = { request_export: "Request export", browser_attempt: "Browser attempt", counterfactual: "Counterfactual replay",
    unavailable: "Unavailable" } as const;
  const crossViewSources = (Object.keys(sources) as (keyof typeof sources)[]).flatMap(key =>
    crossViewPoseSources[key] ? [`${sources[key]} ${crossViewPoseSources[key]}`] : []);
  return [
    "# Kinema benchmark", "",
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
