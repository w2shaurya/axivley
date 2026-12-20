import { events } from "./manifest";
import type { BenchmarkReport } from "./run";

const number = (value: number | null) => value === null ? "—" : value.toFixed(3);

export function formatBenchmarkMarkdown({ clips, aggregate }: BenchmarkReport) {
  const lines = [
    "# Kinema benchmark", "",
    "| Clip ID | Requested | Effective | View | Side / facing | Reps | Assessment | Reviews | Highlights |",
    "| --- | --- | --- | --- | --- | ---: | --- | --- | ---: |",
    ...clips.map(clip => {
      const reviews = clip.reviewObservations.map(({ id }) => id).join(", ") || "—";
      return `| ${clip.clipId} | ${clip.requestedProtocol} | ${clip.effectiveProtocol ?? "—"} | ${clip.viewCheck.status} | ${clip.measuredSide} / ${clip.facingDirection} | ${clip.completeRepCount ?? "—"} | ${clip.assessmentStatus} | ${reviews} | ${clip.highlightCounts.total} |`;
    }),
    "", "## Aggregate", "",
    ...Object.entries(aggregate.matches).map(([key, result]) => `- ${key} matches ${result.matching}/${result.annotated}`),
    ...Object.entries(aggregate.assessmentStatuses).map(([status, count]) => `- ${status} assessments ${count}`),
    `- Review observations ${Object.values(aggregate.reviewObservations).reduce((sum, count) => sum + count, 0)}. Highlighted samples ${aggregate.totalHighlights}.`,
    `- Exact count matches ${aggregate.count.matching}/${aggregate.count.annotated}. Count MAE ${number(aggregate.count.mae)} across ${aggregate.count.scored} scored cases. ${aggregate.count.unavailable} unavailable.`,
    `- Timing uses ${aggregate.timing.matched} matched reps from ${aggregate.timing.annotatedCases} annotated cases. Unmatched predictions ${aggregate.timing.unmatchedPredicted}. Unmatched references ${aggregate.timing.unmatchedExpected}.`,
    "", "| Event | Unit | MAE | Median absolute error | Max absolute error |", "| --- | --- | ---: | ---: | ---: |",
    ...events.flatMap(event => Object.entries(aggregate.timing.events[event]).map(([unit, stats]) =>
      `| ${event} | ${unit} | ${number(stats.mae)} | ${number(stats.medianAbsoluteError)} | ${number(stats.maxAbsoluteError)} |`)),
    "", "## Per-case measurements", "",
  ];
  for (const clip of clips) {
    lines.push(`### ${clip.clipId} (${clip.requestedProtocol})`, "",
      `Config ${clip.configVersion}, rules ${clip.rulesVersion}. ${clip.qualityStatus} tracking. ${clip.analysisStatus} analysis.`,
      `Count error ${clip.countError ?? "—"}. Matched ${clip.timing?.pairs.length ?? "—"}, unmatched predictions ${clip.timing?.unmatchedPredicted ?? "—"}, unmatched references ${clip.timing?.unmatchedExpected ?? "—"}.`,
      "", ...clip.summaryMetrics.map(metric => `- ${metric.label} ${number(metric.value)} ${metric.units}`), "");
  }
  return lines.join("\n");
}
