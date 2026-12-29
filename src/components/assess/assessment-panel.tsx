/** Displays Axivley's observations, recording guidance and reasons for withheld measurements. */

import { ruleLabels, type AssessmentEvidence, type AssessmentObservation, type MovementAssessmentResult, type RepRecurrence } from "@/lib/assessment/types";
import { evidenceDisplay, observationText } from "./measurement-display";
import { formatMeasurement, formatTime } from "./analysis-view-model";
import { buttonClass } from "./workbench-styles";

const disclosureClass = "cursor-pointer rounded-control py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent";

/**
 * Show a formatted reading and its evidence time, with the exact rule input available when
 * rounding changes the value.
 */
function EvidenceChip({ evidence, front }: { evidence: AssessmentEvidence; front: boolean }) {
  const { metricLabel, observedValue, unit, ruleDescription, sample } = evidence;
  const rounded = Number(observedValue.toFixed(unit === "ms" ? 0 : 1));
  return (
    <div className="min-w-0 rounded-control border border-line bg-canvas px-3 py-2">
      <dt className="text-xs text-muted">{metricLabel}</dt>
      <dd className="mt-1 font-mono text-sm tabular-nums">{evidenceDisplay(evidence, front)}</dd>
      <dd className="mt-1 text-xs text-muted">{ruleDescription}</dd>
      {sample ? <dd className="mt-1 text-xs text-muted">Rep {sample.repIndex} at {formatTime(sample.timestampMs)}</dd> : null}
      {rounded !== observedValue ? (
        <dd>
          <details>
            <summary className={`${disclosureClass} text-xs text-muted`}>Value used by the rule</summary>
            <p className="break-all font-mono text-xs tabular-nums">{String(observedValue)} {unit}</p>
          </details>
        </dd>
      ) : null}
    </div>
  );
}

const recurrenceLabels = { overall: null, left: "Left", right: "Right", paired: "Both arms" };

function RecurrenceRow({ row, front }: { row: RepRecurrence; front: boolean }) {
  const { scope, unit, sideEligibleReps, eligibleReps, completedReps } = row;
  const label = recurrenceLabels[scope];
  const count = row.status === "unavailable" ? "Measurement unavailable"
    : row.affectedReps === null ? `${eligibleReps} of ${completedReps} complete reps measured`
      : `${row.affectedReps} of ${eligibleReps} eligible ${eligibleReps === 1 ? "rep" : "reps"}`;
  const pairs = row.evidence?.pairedPeakTimesMs;
  return (
    <li className="grid gap-1 text-xs text-muted">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {label ? <span className="font-medium">{label}</span> : null}
        <span className="rounded-control border border-line bg-canvas px-2 py-1 font-medium text-ink">{count}{front && row.status === "available" ? " above the review range" : ""}</span>
        {row.affectedReps !== null && eligibleReps < completedReps ? <span>{completedReps} complete reps</span> : null}
      </div>
      {sideEligibleReps ? <p>Reps eligible by arm · Left {sideEligibleReps.left} of {completedReps} · Right {sideEligibleReps.right} of {completedReps}</p> : null}
      {row.status === "available" ? (
        <p>Median {formatMeasurement(row.medianValue, unit)} · {front ? "Positional peak" : "Extreme"} {formatMeasurement(row.extremeValue, unit)} · Rep {row.evidence.repIndex} at {formatTime(row.evidence.timestampMs)}</p>
      ) : null}
      {pairs ? <p>Peak times · Left {formatTime(pairs.left)} · Right {formatTime(pairs.right)}</p> : null}
    </li>
  );
}

function Recurrence({ rows, front = false }: { rows: readonly RepRecurrence[]; front?: boolean }) {
  return (
    <ul aria-label="Detailed repetition evidence" className="grid gap-2">
      {rows.map(row => <RecurrenceRow key={row.scope} row={row} front={front} />)}
    </ul>
  );
}

/**
 * Keep the visible rep and time in the jump button's accessible name. Send exact milliseconds to
 * replay and hide cues during a symptom pause.
 */
function ObservationCard({ observation, onJump, movementPaused }: {
  observation: AssessmentObservation;
  onJump: (timestampMs: number) => void;
  movementPaused: boolean;
}) {
  const front = observation.id.startsWith("front_squat_");
  const { title, detail, evidence, cue, jumpTarget, recurrence } = observation;
  return (
    <li className="grid min-w-0 gap-2 border-l-2 border-accent bg-canvas px-3 py-3">
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="text-sm text-muted">{observationText(detail)}</p>
      {recurrence?.length ? <div role="group" aria-label="Repetition evidence" className="grid gap-1">
        {recurrence.map(row => (
          <p key={row.scope} className="text-sm font-medium">
            {recurrenceLabels[row.scope] && `${recurrenceLabels[row.scope]}${front && row.scope !== "overall" ? " knee" : ""} · `}
            {row.status === "unavailable" ? "Measurement unavailable" : row.affectedReps === null
              ? `${row.eligibleReps} of ${row.completedReps} complete reps measured`
              : `Flagged in ${row.affectedReps} of ${row.eligibleReps} measured ${row.eligibleReps === 1 ? "rep" : "reps"}`}
          </p>
        ))}
        {recurrence.some(row => row.affectedReps !== null) && <p className="text-xs text-muted">A flag marks a measurement for review. It carries no clinical conclusion.</p>}
      </div> : null}
      {jumpTarget && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={buttonClass} onClick={() => onJump(jumpTarget.timestampMs)}
            aria-label={`View rep ${jumpTarget.repIndex} at ${formatTime(jumpTarget.timestampMs, 1)} · ${jumpTarget.label}`}>
            View rep {jumpTarget.repIndex} at {formatTime(jumpTarget.timestampMs, 1)}
          </button>
        </div>
      )}
      <details>
        <summary className={disclosureClass} aria-label={`What does this mean? ${title}`}>What does this mean?</summary>
        <p className="mb-2 text-sm text-muted">
          These measurements describe positions in the image. Camera angle and visibility affect the readings.
          A review range cannot tell you whether a movement is healthy or what caused it.
        </p>
        {!movementPaused && <p className="mb-2 text-sm">{cue}</p>}
        {front && <p className="text-sm text-muted">The comparison uses one frame. Position may change direction elsewhere in the rep.</p>}
        <details>
          <summary className={disclosureClass}>Measurements and review criteria</summary>
          {recurrence?.length ? <Recurrence rows={recurrence} front={front} /> : null}
          <dl className="grid gap-2 @min-[28rem]:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
            {evidence.map(item => <EvidenceChip key={item.metricLabel} evidence={item} front={front} />)}
          </dl>
        </details>
      </details>
    </li>
  );
}

/**
 * Render the supplied assessment and scope note. A pause hides movement prompts while preserving
 * observations and capture-only guidance.
 */
export function AssessmentPanel({ assessment, onJump, movementPaused = false }: {
  assessment: MovementAssessmentResult;
  onJump: (timestampMs: number) => void;
  movementPaused?: boolean;
}) {
  return (
    <section aria-labelledby="assessment-title" className="@container grid min-w-0 gap-3">
      <h2 id="assessment-title" className="sr-only">Movement observations</h2>
      {movementPaused && <p className="text-sm text-muted">Movement prompts are paused.</p>}
      {!movementPaused && !assessment.observations.length && assessment.status === "capture_guidance_only" && <div>
        <p className="font-medium">{assessment.headline}</p>
        <p className="text-sm text-muted">{assessment.summary}</p>
      </div>}
      {(!movementPaused || assessment.status === "capture_guidance_only") && assessment.captureGuidance.length ? (
        <div className="grid gap-1 border-l-2 border-caution bg-canvas px-3 py-2 text-sm">
          <h3 className="font-semibold">For your next recording</h3>
          <ul className="grid list-disc gap-1 pl-4 text-muted">
            {assessment.captureGuidance.map(tip => <li key={tip}>{tip}</li>)}
          </ul>
        </div>
      ) : null}
      {assessment.observations.length ? (
        <ul aria-label="Movement observations" className="grid gap-2">
          {assessment.observations.map(observation => <ObservationCard key={observation.id} observation={observation}
            onJump={onJump} movementPaused={movementPaused} />)}
        </ul>
      ) : null}
      <p className="text-xs text-muted">{assessment.scopeDisclaimer}</p>
      {!movementPaused && assessment.suppressedCategories.length ? (
        <details className="border-t border-line pt-2">
          <summary className={disclosureClass}>Not evaluated in this view</summary>
          <dl className="mt-2 grid gap-2 text-sm">
            {assessment.suppressedCategories.map(({ id, detail, recurrence }) => (
              <div key={id}>
                <dt className="font-medium">{ruleLabels[id]}</dt>
                <dd className="grid gap-2 text-muted">
                  <p>{detail}</p>
                  {recurrence?.length ? <Recurrence rows={recurrence} /> : null}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </section>
  );
}
