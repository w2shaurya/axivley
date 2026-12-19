import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { formatMeasurement } from "./analysis-view-model";

const assessmentStatus = {
  assessed: { label: "Assessed", tone: "text-accent" },
  partial: { label: "Partial", tone: "text-caution" },
  unable_to_assess: { label: "Unable to assess", tone: "text-muted" },
};

const conventions: Record<string, string> = {
  leftKneeOffset: "% of pelvic width · + medial",
  rightKneeOffset: "% of pelvic width · + medial",
  hipDisplacement: "% of pelvic width · + toward your left",
  kneeFlexion: "0° with a straight leg · + flexion",
  trunkInclination: "0° upright · + forward",
  hipDrop: "% of standing hip-to-ankle span · + downward",
  depthRange: "Across complete reps · percentage points",
  depthSD: "Across complete reps · percentage points",
  leftArmElevation: "0° at your side · 180° overhead",
  rightArmElevation: "0° at your side · 180° overhead",
  peakDifference: "Left peak minus right peak",
  peakTimingOffset: "+ left arm peaked later",
  trunkChange: "0° at neutral · + forward",
};

export function AnalysisSummary({ analysis, protocolLabel }: {
  analysis: MovementAnalysisResult;
  protocolLabel: string;
}) {
  const status = assessmentStatus[analysis.assessmentStatus];
  const partialCount = analysis.reps.filter((rep) => rep.status === "partial").length;
  const { apparentView, viewMismatch } = analysis.viewCheck;
  const viewLabel = apparentView === "uncertain" ? "View uncertain"
    : viewMismatch ? `View mismatch · Appears ${apparentView}` : "View matches";
  const chips = [viewLabel];
  if (analysis.requestedView === "side" && apparentView === "side" && !viewMismatch) {
    chips.push(analysis.measuredSide === "none" ? "Measured side unavailable" : `Measured side ${analysis.measuredSide}`);
    if (analysis.measuredSide !== "none") {
      chips.push(analysis.facingDirection === "unknown" ? "Facing unclear" : `Facing ${analysis.facingDirection} on screen`);
    }
  }
  chips.push(`Config ${analysis.configVersion}`);

  return (
    <section aria-labelledby="analysis-title" className="grid min-w-0 gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="analysis-title" className="text-lg font-semibold">Movement analysis</h2>
        <p role="status" className={`text-sm font-semibold ${status.tone}`}>{status.label}</p>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <p>{protocolLabel}</p>
        <p className="font-mono text-xs tabular-nums">
          {analysis.countEligible ? `${analysis.completeRepCount} complete ${analysis.completeRepCount === 1 ? "rep" : "reps"}` : "Rep count unavailable"}
          {partialCount > 0 ? ` · ${partialCount} partial` : ""}
        </p>
      </div>
      <ul aria-label="Analysis details" className="flex flex-wrap gap-2 text-xs text-muted">
        {chips.map((chip) => <li key={chip} className="rounded-control border border-line bg-canvas px-2 py-1">{chip}</li>)}
      </ul>
      {analysis.limitations.length > 0 ? (
        <ul aria-label="Measurement limitations" className="grid gap-1 border-l-2 border-caution pl-3 text-sm text-muted">
          {Array.from(new Set(analysis.limitations), (message) => <li key={message}>{message}</li>)}
        </ul>
      ) : null}
      {analysis.summaryMetrics.length > 0 ? (
        <dl className="grid gap-px overflow-hidden rounded-control border border-line bg-line min-[410px]:grid-cols-2">
          {analysis.summaryMetrics.map((metric) => (
            <div key={metric.id} className="min-w-0 bg-canvas p-3">
              <dt className="text-sm text-muted">{metric.label}</dt>
              <dd className="mt-1 font-mono text-lg tabular-nums">
                {formatMeasurement(metric.value, metric.units)}
                {metric.status === "partial" ? <span className="ml-2 font-sans text-xs text-caution">Partial</span> : null}
              </dd>
              <dd className="mt-1 text-xs text-muted">{conventions[metric.id] ?? metric.convention}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </section>
  );
}
