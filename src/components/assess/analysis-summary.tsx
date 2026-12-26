import type { FrontSquatReview, MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { protocolKeyFor, protocols } from "@/lib/pose/protocols";
import { directional, frontGuide, frontLabels, frontRows, positionIds } from "./front-squat-presentation";
import { formatMeasurement } from "./analysis-view-model";

export function assessmentLabel(analysis: MovementAnalysisResult, assessment: MovementAssessmentResult) {
  if (assessment.status === "assessed") return "Analysis complete";
  if (assessment.status === "limited") return "Limited analysis";
  if (analysis.countEligible && analysis.viewCheck.metricEligibility === "count_only" &&
    analysis.movementQuality.trackingQualityClass !== "unusable") return "Rep count only";
  return "Unable to assess";
}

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

export function AnalysisSummary({ analysis, assessment }: {
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
}) {
  const status = assessmentLabel(analysis, assessment);
  const partialCount = analysis.reps.filter(rep => rep.status === "partial").length;
  const { effectiveView, effectiveProtocol, status: viewStatus } = analysis.viewCheck;
  const { label } = protocols[effectiveProtocol ?? protocolKeyFor(analysis.movement, analysis.requestedView)];
  const limitations = new Set(analysis.limitations.filter(message => message !== analysis.viewAdaptationNotice));
  const unavailable = analysis.summaryMetrics.filter(metric => metric.value === null);
  const missing = assessment.suppressedCategories.filter(item =>
    item.reason !== "view" && item.reason !== "capture" && item.reason !== "no_complete_rep");

  return (
    <section aria-label="Movement analysis" className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="font-semibold">{effectiveView ? label : `Requested ${label}`}</h2>
        <p role="status" className={`text-sm font-semibold ${assessment.status === "assessed" ? "text-accent" : "text-caution"}`}>{status}</p>
      </div>
      <p className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">
        {analysis.countEligible ? `${analysis.completeRepCount} complete ${analysis.completeRepCount === 1 ? "rep" : "reps"}` : "Rep count unavailable"}
        {partialCount > 0 ? ` · ${partialCount} partial` : ""}
      </p>
      {viewStatus !== "matched" && <p className="text-sm text-muted">
        {viewStatus === "adapted" ? analysis.viewAdaptationNotice : viewLabels[viewStatus]}
      </p>}
      {effectiveView === "side" && <p className="text-sm text-muted">
        {analysis.measuredSide === "none" ? "Measured side unavailable" : `Measured side ${analysis.measuredSide}`}
        {analysis.facingDirection === "unknown" && <> · <span>Facing unclear</span></>}
      </p>}
      {(limitations.size > 0 || unavailable.length > 0 || missing.length > 0) && (
        <ul aria-label="Measurement limitations" className="grid gap-1 border-l-2 border-caution pl-3 text-sm text-muted">
          {Array.from(limitations, message => <li key={message}>{message}</li>)}
          {missing.map(item => <li key={item.id}>{item.detail}</li>)}
          {unavailable.length > 0 && <li>Measurements unavailable for {unavailable.map(metric =>
            frontLabels[metric.id] ?? metric.label).join(", ")}.</li>}
        </ul>
      )}
    </section>
  );
}

function effectiveTracking(analysis: MovementAnalysisResult) {
  if (analysis.viewCheck.effectiveView !== "side" || analysis.measuredSide === "none") return null;
  return <p className="text-sm text-muted">Facing {analysis.facingDirection} on screen</p>;
}

export function TechnicalSummary({ analysis, front, rulesVersion }: {
  analysis: MovementAnalysisResult;
  front?: FrontSquatReview;
  rulesVersion: string;
}) {
  const { scope, trackingQualityClass } = analysis.movementQuality;
  const tracking = { usable: "Usable", caution: "Review", unusable: "Unusable" }[trackingQualityClass];
  const source = scope.kind === "squat-front" ? "both sides" : scope.kind === "squat-side" ? scope.side + " side" : null;
  const chips = [
    source ? `Squat tracking · ${source} · ${tracking}` : `Movement tracking · ${tracking}`,
    `Config ${analysis.configVersion}`, `Rules ${rulesVersion}`,
  ];
  return (
    <section aria-label="Technical measurements" className="grid min-w-0 gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Measurements and tracking</h2>
      <ul aria-label="Analysis details" className="flex flex-wrap gap-2 text-xs text-muted">
        {chips.map(chip => <li key={chip}>{chip}</li>)}
      </ul>
      {effectiveTracking(analysis)}
      {front ? <>
        <p className="text-sm text-muted">{frontGuide}</p>
        <dl className="grid gap-2">
          {analysis.summaryMetrics.filter(metric => positionIds.includes(metric.id)).map(metric =>
            <div key={metric.id} className="flex flex-wrap justify-between gap-2">
              <dt>{frontLabels[metric.id]}</dt><dd>{directional(metric.value, "%")}</dd>
            </div>)}
        </dl>
        <h3 className="font-medium">Standing alignment and peak frames</h3>
          <dl className="mt-2 grid gap-2">
            {frontRows(front).filter(row => !row.label.endsWith("median positional peak")).map(row =>
              <div key={row.label}><dt className="text-muted">{row.label}</dt><dd>{row.value}</dd></div>)}
            {analysis.summaryMetrics.filter(metric => metric.units === "pp").map(metric =>
              <div key={metric.id}><dt>{frontLabels[metric.id]}</dt><dd>{directional(metric.value, "pp")}</dd></div>)}
          </dl>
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
      {analysis.summaryMetrics.length > 0 && <details>
        <summary className="cursor-pointer text-sm focus-visible:outline-2 focus-visible:outline-accent">Exact values and availability</summary>
        <dl className="grid gap-2 text-sm">
          {analysis.summaryMetrics.map(metric => <div key={metric.id}>
            <dt>Exact value for {frontLabels[metric.id] ?? metric.label}</dt>
            <dd className="wrap-anywhere font-mono">{metric.value === null ? "Unavailable" : `${metric.value} ${metric.units}`} · {metric.status}</dd>
          </div>)}
        </dl>
      </details>}
      {analysis.intendedArmPlane && analysis.series.length > 0 ? (
        <p className="text-xs text-muted">Both angles describe the upper arm in the 2D image. They combine motion at the shoulder joint with motion of the shoulder blade. Trunk position and movement toward or away from the camera can affect the readings.</p>
      ) : null}
    </section>
  );
}
