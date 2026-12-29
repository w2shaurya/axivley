/** Presents Axivley's assessment status, measurement limits and technical tables. */

import type { FrontSquatReview, MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { defaultConfig } from "@/lib/biomechanics/config";
import { protocolKeyFor, protocols } from "@/lib/pose/protocols";
import { directional, frontGuide, frontLabels, hipRows, time } from "./front-squat-presentation";
import { formatMeasurement } from "@/lib/format/numbers";
import { metricDisplay } from "./measurement-display";

/**
 * Distinguish count-only squats from limited analysis and unavailable results for both screen and
 * print.
 */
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

/**
 * Show the effective protocol when available and explain missing measurements. Distinguish zero
 * complete reps from an unavailable count.
 */
export function AnalysisSummary({ analysis, assessment }: {
  analysis: MovementAnalysisResult;
  assessment: MovementAssessmentResult;
}) {
  const status = assessmentLabel(analysis, assessment);
  const partialCount = analysis.reps.filter(rep => rep.status === "partial").length;
  const { effectiveView, effectiveProtocol, status: viewStatus } = analysis.viewCheck;
  const { label } = protocols[effectiveProtocol ?? protocolKeyFor(analysis.movement, analysis.requestedView)];
  const limitations = new Set(analysis.limitations.filter(message => message !== analysis.viewAdaptationNotice &&
    !message.includes("standing alignment needs") && !message.startsWith("Some measurements are unavailable")));
  if (analysis.limitations.some(message => message.includes("standing alignment needs"))) {
    limitations.add("Some standing references are unavailable. Keep your hips, knees and ankles visible while standing.");
  }
  const complete = analysis.countEligible && analysis.completeRepCount > 0;
  const unavailable = analysis.summaryMetrics.filter(metric => metric.value === null);
  const missing = assessment.suppressedCategories.some(item => item.reason === "missing_metric");
  if (analysis.countEligible && !complete) {
    limitations.add(partialCount ? "Only partial reps were detected. Record a full rep from start to finish."
      : "No complete repetitions detected. Record the full movement, including the return to your starting position.");
    limitations.add(analysis.movement === "squat" ? "Knee and hip measurements are unavailable." : "Arm measurements are unavailable.");
  } else if (complete && analysis.viewCheck.metricEligibility === "count_only") {
    limitations.add("You can review rep timing. The camera view limits joint measurements.");
  } else if (complete && (unavailable.length || missing || analysis.reasons.includes("incomplete_measurement"))) {
    const knees = unavailable.filter(metric => /KneeOffset$/.test(metric.id));
    if (knees.length) {
      const subject = knees.length === 2 ? "Both knee readings are" : "The " + knees[0].id.split("Knee")[0] + " knee reading is";
      limitations.add(subject + ` unavailable. Knee readings need a clear view of the knees and ankles and at least ${defaultConfig.kneeOffsetMinHipDropPct}% hip drop.`);
    }
    const hip = unavailable.some(metric => metric.id === "hipDisplacement");
    if (hip) limitations.add("Hip position is unavailable. Keep both hips and ankles in frame.");
    if (!knees.length && !hip) limitations.add("Some measurements are unavailable. See Technical measurements for details.");
  }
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
      {limitations.size > 0 && (
        <ul aria-label="Measurement limitations" className="grid gap-1 border-l-2 border-caution pl-3 text-sm text-muted">
          {Array.from(limitations, message => <li key={message}>{message}</li>)}
        </ul>
      )}
    </section>
  );
}

function effectiveTracking(analysis: MovementAnalysisResult) {
  if (analysis.viewCheck.effectiveView !== "side" || analysis.measuredSide === "none") return null;
  return <p className="text-sm text-muted">Facing {analysis.facingDirection} on screen</p>;
}

type Reading = { label: string; cells: string[] };

/** Keep row and column headers associated with readings inside a keyboard-scrollable region. */
function MeasurementTable({ title, columns, rows }: { title: string; columns: string[]; rows: Reading[] }) {
  return (
    <div role="region" aria-label={title} tabIndex={0} className="min-w-0 overflow-x-auto focus-visible:outline-2">
      <table aria-label={title} className="w-full min-w-96 text-left text-sm tabular-nums [&_td]:p-2 [&_th]:p-2">
        <thead>
          <tr>
            <th scope="col">Measurement</th>
            {columns.map(name => <th scope="col" key={name}>{name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => <tr key={row.label} className="border-t border-line align-top">
            <th scope="row" className="font-medium text-muted">{row.label}</th>
            {row.cells.map((value, index) => <td key={columns[index]}>{value}</td>)}
          </tr>)}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Pair left and right knee readings by definition. Show hip excursion separately from change at
 * the positional peak.
 */
function FrontTables({ front, analysis }: { front: FrontSquatReview; analysis: MovementAnalysisResult }) {
  const knees = [front.knees.left, front.knees.right];
  const readings = knees.map((joint, index) => {
    const { standing, peak, thresholdPct, eligibleReps, crossingReps } = joint;
    const median = analysis.summaryMetrics.find(metric => metric.id === (index === 0 ? "leftKneeInwardChange" : "rightKneeInwardChange"));
    return {
      "Standing alignment": standing.status === "available" ? directional(standing.alignmentPct, "%") :
        standing.reason === "not_recorded" ? "Standing alignment wasn’t saved in this session." : "Standing reference unavailable",
      "Median positional peak": directional(joint.medianOffsetPct, "%", thresholdPct),
      "Positional peak": peak ? `${directional(peak.offsetPct, "%", thresholdPct)} · ${time(peak)}` : "Unavailable",
      "Change from standing at positional peak": peak?.change.status === "available"
        ? `${directional(peak.change.changePp, "pp")} · ${time(peak)}` : "Unavailable",
      "Repetitions flagged": peak ? `${crossingReps} of ${eligibleReps} eligible reps above ${formatMeasurement(thresholdPct, "%")}` : "Unavailable",
      "Median change at positional peaks": directional(median?.value ?? null, "pp"),
    };
  });
  const hip = hipRows(front.hip).map(row => ({ label: row.label, cells: [row.value] }));
  for (const metric of analysis.summaryMetrics) {
    if (metric.id.startsWith("hip") && metric.units === "pp") {
      hip.push({ label: frontLabels[metric.id] ?? metric.label, cells: [directional(metric.value, "pp")] });
    }
  }
  return <>
    <MeasurementTable title="Knee measurements" columns={["Left knee", "Right knee"]}
      rows={Object.keys(readings[0]).map(label => ({
        label, cells: readings.map(values => values[label as keyof typeof values]),
      }))} />
    <MeasurementTable title="Hip measurements" columns={["Reading"]} rows={hip} />
  </>;
}

/**
 * Display tracking scope, versions and units with exact values available on demand. Use dedicated
 * tables for front squats.
 */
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
        <FrontTables front={front} analysis={analysis} />
      </> : analysis.summaryMetrics.length > 0 ? (
        <MeasurementTable title="Movement measurements" columns={["Reading", "Definition"]} rows={analysis.summaryMetrics.map(metric => ({
          label: summaryLabels[metric.id] ?? metric.label,
          cells: [metricDisplay(metric.id, metric.value, metric.units) + (metric.status === "partial" ? " · Partial" : ""),
            conventions[metric.id] ?? metric.convention],
        }))} />
      ) : null}
      {analysis.limitations.length > 0 && <details>
        <summary className="cursor-pointer text-sm">Tracking and measurement limitations</summary>
        <ul className="list-disc pl-4 text-sm">{analysis.limitations.map(message => <li key={message}>{message}</li>)}</ul>
      </details>}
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
