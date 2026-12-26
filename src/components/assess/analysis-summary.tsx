import type { FrontSquatReview } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { protocolKeyFor, protocols } from "@/lib/pose/protocols";
import { directional, frontGuide, frontLabels, frontRows, positionIds } from "./front-squat-presentation";
import { formatMeasurement } from "./analysis-view-model";

const assessmentStatus = {
  assessed: { label: "Assessed", tone: "text-accent" },
  partial: { label: "Partial", tone: "text-caution" },
  unable_to_assess: { label: "Unable to assess", tone: "text-muted" },
};

const conventions: Record<string, string> = {
  leftKneeInwardChange: "From neutral · + more medial",
  rightKneeInwardChange: "From neutral · + more medial",
  hipDisplacement: "% of neutral pelvic width · + left of ankle midpoint",
  hipNeutralAlignment: "% of neutral pelvic width · + left of ankle midpoint",
  hipLateralExcursion: "From neutral alignment · + toward your left",
  kneeFlexion: "0° with a straight leg · + flexion",
  trunkInclination: "Largest magnitude per rep, with its sign · + forward",
  hipDrop: "% of standing hip-to-ankle span · + downward",
  depthRange: "Across complete reps · percentage points",
  depthSD: "Population standard deviation across complete reps",
  leftArmElevation: "From image vertical · 0° down · 90° horizontal · 180° up",
  rightArmElevation: "From image vertical · 0° down · 90° horizontal · 180° up",
  leftArmTorsoRelativeAngle: "From shoulder to hip · 0° down along torso · 180° overhead",
  rightArmTorsoRelativeAngle: "From shoulder to hip · 0° down along torso · 180° overhead",
  peakDifference: "Left peak minus right peak",
  peakTimingOffset: "+ left arm peaked later",
  trunkChange: "Largest magnitude per rep, with its sign · + forward from neutral",
};

const viewLabels = { matched: "View matches", uncertain: "View uncertain", conflict: "View differs from request" };
const summaryLabels: Record<string, string> = {
  trunkInclination: "Median of each rep’s largest trunk angle",
  trunkChange: "Median of each rep’s largest trunk change",
};

export function AnalysisSummary({ analysis, sourceLabel, front }: { front?: FrontSquatReview; analysis: MovementAnalysisResult; sourceLabel?: string }) {
  const status = assessmentStatus[analysis.assessmentStatus];
  const partialCount = analysis.reps.filter((rep) => rep.status === "partial").length;
  const { effectiveView, effectiveProtocol, status: viewStatus } = analysis.viewCheck;
  const { label } = protocols[effectiveProtocol ?? protocolKeyFor(analysis.movement, analysis.requestedView)];
  const chips: string[] = viewStatus === "adapted" ? [] : [viewLabels[viewStatus]];
  if (effectiveView === "side") {
    chips.push(analysis.measuredSide === "none" ? "Measured side unavailable" : `Measured side ${analysis.measuredSide}`);
    if (analysis.measuredSide !== "none") {
      chips.push(analysis.facingDirection === "unknown" ? "Facing unclear" : `Facing ${analysis.facingDirection} on screen`);
    }
  }
  const { scope, trackingQualityClass } = analysis.movementQuality;
  const tracking = { usable: "Usable", caution: "Review", unusable: "Unusable" }[trackingQualityClass];
  const source = scope.kind === "squat-front" ? "both sides" : scope.kind === "squat-side" ? scope.side + " side" : null;
  chips.push(source ? `Squat tracking · ${source} · ${tracking}` : `Movement tracking · ${tracking}`);
  chips.push(`Config ${analysis.configVersion}`);
  const limitations = new Set(analysis.limitations.filter(message => message !== analysis.viewAdaptationNotice));

  return (
    <section aria-labelledby="analysis-title" className="grid min-w-0 gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="analysis-title" className="text-lg font-semibold">Movement analysis</h2>
        <p role="status" className={`text-sm font-semibold ${status.tone}`}>{status.label}</p>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <p>{effectiveView ? label : `Requested ${label}`}</p>
        <p className="font-mono text-xs tabular-nums">
          {analysis.countEligible ? `${analysis.completeRepCount} complete ${analysis.completeRepCount === 1 ? "rep" : "reps"}` : "Rep count unavailable"}
          {partialCount > 0 ? ` · ${partialCount} partial` : ""}
        </p>
      </div>
      {analysis.viewAdaptationNotice ? (
        <p role="status" className="rounded-control border border-line bg-canvas p-3 text-sm text-muted">
          {analysis.viewAdaptationNotice}
        </p>
      ) : null}
      <ul aria-label="Analysis details" className="flex flex-wrap gap-2 text-xs text-muted">
        {sourceLabel && <li className="rounded-control border border-accent px-2 py-1 font-medium text-accent">{sourceLabel}</li>}
        {chips.map((chip) => <li key={chip} className="rounded-control border border-line bg-canvas px-2 py-1">{chip}</li>)}
      </ul>
      {limitations.size > 0 ? (
        <ul aria-label="Measurement limitations" className="grid gap-1 border-l-2 border-caution pl-3 text-sm text-muted">
          {Array.from(limitations, (message) => <li key={message}>{message}</li>)}
        </ul>
      ) : null}
      {front ? <>
        <p className="text-sm text-muted">{frontGuide}</p>
        <dl className="grid gap-2">
          {analysis.summaryMetrics.filter(metric => positionIds.includes(metric.id)).map(metric =>
            <div key={metric.id} className="flex flex-wrap justify-between gap-2">
              <dt>{frontLabels[metric.id]}</dt><dd>{directional(metric.value, "%")}</dd>
            </div>)}
        </dl>
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Standing alignment and peak frames</summary>
          <dl className="mt-2 grid gap-2">
            {frontRows(front).filter(row => !row.label.endsWith("median positional peak")).map(row =>
              <div key={row.label}><dt className="text-muted">{row.label}</dt><dd>{row.value}</dd></div>)}
            {analysis.summaryMetrics.filter(metric => metric.units === "pp").map(metric =>
              <div key={metric.id}><dt>{frontLabels[metric.id]}</dt><dd>{directional(metric.value, "pp")}</dd></div>)}
          </dl>
        </details>
      </> : analysis.summaryMetrics.length > 0 ? (
        <dl className="grid gap-px overflow-hidden rounded-control border border-line bg-line min-[410px]:grid-cols-2">
          {analysis.summaryMetrics.map((metric) => (
            <div key={metric.id} className="min-w-0 bg-canvas p-3">
              <dt className="text-sm text-muted">{summaryLabels[metric.id] ?? metric.label}</dt>
              <dd className="mt-1 font-mono text-lg tabular-nums">
                {formatMeasurement(metric.value, metric.units)}
                {metric.status === "partial" ? <span className="ml-2 font-sans text-xs text-caution">Partial</span> : null}
              </dd>
              <dd className="mt-1 text-xs text-muted">{conventions[metric.id] ?? metric.convention}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {analysis.intendedArmPlane && analysis.series.length > 0 ? (
        <p className="text-xs text-muted">Both angles describe the upper arm in the 2D image. They combine motion at the shoulder joint with motion of the shoulder blade. Trunk position and movement toward or away from the camera can affect the readings.</p>
      ) : null}
    </section>
  );
}
