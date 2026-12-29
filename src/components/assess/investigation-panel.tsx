/** Presents Axivley's guided investigation and symptom handoff within a completed movement review. */

import Link from "next/link";
import { useEffect, useId, useRef, type Dispatch } from "react";
import { anatomyRegions, anatomyScope } from "@/lib/anatomy/regions";
import { symptomNoteLimit } from "@/lib/investigation/session";
import { stepOrder, type ArmComparisonDecision, type ArmEvidence, type Evidence, type InvestigationAction,
  type InvestigationState, type ReplayEvidence } from "@/lib/investigation/types";
import type { SessionSource } from "@/lib/sample/source";
import { observationText } from "./measurement-display";
import { directional, hipRows } from "./front-squat-presentation";
import { formatMeasurement, formatTime } from "./analysis-view-model";
import { buttonClass, primaryButtonClass } from "./workbench-styles";
import { choices, questions, summaries } from "./investigation-copy";

type SetupTarget = "protocol" | "file";
type PanelProps = { state: InvestigationState; comparison: ArmComparisonDecision; dispatch: Dispatch<InvestigationAction>;
  onJump: (timestampMs: number) => void; onSetup: (target: SetupTarget) => void; source?: SessionSource };

const fieldClass = "min-h-11 w-full min-w-0 rounded-control border border-line bg-canvas px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent";

/** Send the evidence timestamp in milliseconds to the shared replay control. */
function Jump({ evidence, onJump }: { evidence: ReplayEvidence; onJump: PanelProps["onJump"] }) {
  return <button type="button" className={buttonClass} onClick={() => onJump(evidence.timestampMs)}>
    Replay {evidence.label} at {formatTime(evidence.timestampMs)}
  </button>;
}

/** Show standing alignment, measured offset and change at the marked frame for each affected knee. */
function KneeReadings({ evidence, onJump }: { evidence: Extract<Evidence, { kind: "knee" }>; onJump: PanelProps["onJump"] }) {
  return (
    <div className="grid min-w-0 gap-3">
      {evidence.rows.length ? <ul aria-label="Knee recurrence" className="grid gap-1 text-sm">
        {evidence.rows.map(row => (
          <li key={row.scope} className="capitalize">
            {row.status === "available" && row.affectedReps !== null
              ? <>{row.scope} knee <span className="normal-case">· {row.affectedReps} of {row.eligibleReps} eligible reps
                {row.affectedReps > 1 ? " · Repeated" : row.affectedReps === 1 ? " · One rep" : ""}</span></>
              : <>{row.scope} knee <span className="normal-case">· Measurement unavailable</span></>}
          </li>
        ))}
      </ul> : null}
      <p className="text-sm text-muted">Offset is the knee’s position relative to its ankle. Change from standing is in percentage points.
        A positive change means the knee was farther inward than standing at that frame.</p>
      {evidence.samples.length ? <details className="min-w-0 rounded-control border border-line bg-canvas p-3" open>
        <summary className="cursor-pointer rounded-control text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent">Affected rep evidence</summary>
        <ul className="mt-3 grid gap-3">
          {evidence.samples.map(sample => (
            <li key={sample.replay.label} className="grid min-w-0 justify-items-start gap-1.5 border-t border-line pt-2 text-sm">
              <p className="font-medium capitalize">Rep {sample.replay.repIndex} · {sample.side} knee</p>
              <p>Standing reference {formatMeasurement(sample.neutralPct, "%")} · Measured offset {directional(sample.offsetPct, "%")}
                {" · "}Change from standing {directional(sample.changePp, "pp")}</p>
              <p className="text-muted">{sample.changePp === null ? "A reliable change from standing was unavailable."
                : sample.changePp === 0 ? "The knee position matched standing at this frame."
                : `At this frame, your knee was inside your ankle and farther ${sample.changePp < 0 ? "outward" : "inward"} than while standing.`}</p>
              <Jump evidence={sample.replay} onJump={onJump} />
            </li>
          ))}
        </ul>
      </details> : null}
    </div>
  );
}

/**
 * Compare compatible saved and current median peaks by side, keeping percent offsets distinct from
 * percentage-point changes.
 */
function SavedKnees({ prior }: { prior: NonNullable<Extract<Evidence, { kind: "knee" }>["prior"]> }) {
  const date = prior.savedAtIso.slice(0, 10);
  return (
    <div className="grid gap-2 text-sm">
      <p>Saved front squat from <time dateTime={prior.savedAtIso}>{date}</time>. These are clip summaries across available complete reps.</p>
      <ul className="grid gap-2">
        {prior.readings.map(({ prior: baseline, current }) => (
          <li key={current.side} className="min-w-0 rounded-control border border-line bg-canvas p-3">
            <p className="font-medium capitalize">{current.side} knee</p>
            <p>Saved median peaks · Offset {formatMeasurement(baseline.offsetPct, "%")} · Change {formatMeasurement(baseline.changePp, "pp")}</p>
            <p>Current median peaks · Offset {formatMeasurement(current.offsetPct, "%")} · Change {formatMeasurement(current.changePp, "pp")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Show paired arm evidence after confirmation. Vertical and torso-relative peaks may have
 * different replay times.
 */
function ArmReadings({ reps, onJump }: { reps: ArmEvidence[]; onJump: PanelProps["onJump"] }) {
  if (!reps.length) return <p className="text-sm text-muted">Paired rep evidence is unavailable.</p>;
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-muted">Angles are projected in 2D. Each torso-relative peak has its own time and may occur at a different frame from the peak measured from vertical.</p>
      {reps.map(rep => (
        <div key={rep.repIndex} className="grid gap-2 rounded-control border border-line bg-canvas p-3">
          <p className="font-medium">Rep {rep.repIndex}</p>
          <ul className="grid gap-1">
            {rep.sides.map(side => <li key={side.side}>
              <span className="font-medium capitalize">{side.side}</span> · From vertical {formatMeasurement(side.verticalDeg, "°")} at {formatTime(side.peakMs)}
              {" · "}From torso {formatMeasurement(side.torsoDeg, "°")}{side.torsoPeakMs === null ? "" : ` at ${formatTime(side.torsoPeakMs)}`}
            </li>)}
          </ul>
          <div className="flex flex-wrap gap-2">{rep.jumps.map(jump => <Jump key={jump.label} evidence={jump} onJump={onJump} />)}</div>
        </div>
      ))}
    </div>
  );
}

/**
 * Present supported rep timing and recording limits when the investigation follows the timing
 * branch.
 */
function Timing({ state, onJump }: Pick<PanelProps, "state" | "onJump">) {
  const { evidence, reps } = state;
  if (evidence.kind !== "timing") return null;
  return (
    <div className="grid min-w-0 gap-2 text-sm">
      {!!reps.length && <details className="rounded-control border border-line bg-canvas p-3">
        <summary className="cursor-pointer rounded-control font-medium focus-visible:outline-2 focus-visible:outline-accent">Available rep timing</summary>
        <ul className="mt-2 grid gap-2">
          {reps.map(rep => <li key={rep.repIndex}>
            <Jump evidence={{ repIndex: rep.repIndex, timestampMs: rep.startMs, label: `Rep ${rep.repIndex}, start` }} onJump={onJump} />
            <span className="block text-xs text-muted">From {formatTime(rep.startMs)} to {formatTime(rep.endMs)}</span>
          </li>)}
        </ul>
      </details>}
      <ul className="grid gap-2 text-muted">
        {evidence.limitations.map(({ label, detail }) => <li key={label}><strong>{label}</strong> · {detail}</li>)}
      </ul>
      <p>{evidence.correction}</p>
    </div>
  );
}

type Symptoms = Extract<InvestigationState["decision"], { status: "paused_for_symptoms" }>;
/**
 * Keep optional region and note edits within the paused review. Skipping clears the details and
 * focuses the symptom map link.
 */
function SymptomDetails({ decision, send }: { decision: Symptoms; send: (action:
  { type: "set_region" | "set_note"; value: string | null } | { type: "clear_symptoms" }) => void }) {
  const handoff = useRef<HTMLAnchorElement>(null);
  const region = anatomyRegions.find(item => item.id === decision.region);
  return (
    <div className="grid justify-items-start gap-3 text-sm">
      <label className="grid w-full gap-1">Body region (optional)
        <select className={fieldClass} value={decision.region ?? ""} onChange={event => send({ type: "set_region", value: event.currentTarget.value || null })}>
          <option value="">Choose a region</option>
          {anatomyRegions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className="grid w-full gap-1">Discomfort note (optional)
        <textarea className={fieldClass} value={decision.note} rows={2} autoComplete="off" maxLength={symptomNoteLimit}
          onChange={event => send({ type: "set_note", value: event.currentTarget.value })} />
      </label>
      <p className="text-muted">These details stay in this review until it closes.</p>
      <div className="flex flex-wrap gap-2">
        <button className={buttonClass} type="button" onClick={() => send({ type: "clear_symptoms" })}>Clear details</button>
        <button className={buttonClass} type="button" onClick={() => { send({ type: "clear_symptoms" }); handoff.current?.focus(); }}>Skip details</button>
      </div>
      <p className="text-muted">{anatomyScope}</p>
      {region ? <ul className="grid list-disc gap-1 pl-4">{region.seekCareGuidance.map(line => <li key={line}>{line}</li>)}</ul> : null}
      <Link ref={handoff} href="/symptoms" className={primaryButtonClass}>Open symptom map</Link>
    </div>
  );
}

type LocalAction<T = InvestigationAction> = T extends InvestigationAction ? Omit<T, "runId" | "revision"> : never;

/**
 * Dispatch actions with the current run and revision. On a new step, open the disclosure and focus
 * its heading or return to the requested setup control.
 */
export function InvestigationPanel({ state, comparison, dispatch, onJump, onSetup, source = "local" }: PanelProps) {
  const headingId = useId();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const previousRevision = useRef(state.revision);
  const { decision, evidence, runId, revision } = state;
  useEffect(() => {
    if (previousRevision.current === revision) return;
    previousRevision.current = revision;
    if (disclosure.current) disclosure.current.open = true;
    if (decision.currentStep === "retry_capture" && evidence.kind === "capture") onSetup(evidence.target);
    else if (decision.currentStep === "adjust_timing") onSetup("file");
    else stepHeading.current?.focus();
  }, [decision.currentStep, evidence, onSetup, revision]);
  const send = (action: LocalAction) => dispatch({ ...action, runId, revision });
  const title = decision.status === "active" ? questions[decision.currentStep]
    : decision.status === "completed" ? summaries[decision.currentStep]
    : decision.status === "stopped" ? "Investigation stopped" : "Movement review paused";
  const editing = decision.status === "active" || decision.status === "completed";
  const retake = decision.status === "completed" &&
    (decision.currentStep === "withheld_plane" || decision.currentStep === "withheld_visibility" || decision.currentStep === "matched_recheck");
  return (
    <div className="order-2 grid min-w-0 gap-2 lg:col-span-2">
      <details ref={disclosure} className="min-w-0">
          <summary className="cursor-pointer rounded-control py-3 font-semibold focus-visible:outline-2 focus-visible:outline-accent">
            Explore possible recording factors
          </summary>
          <section aria-labelledby={headingId} className="grid min-w-0 gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5">
            <header>
              <h2 id={headingId} className="font-semibold">Guided investigation</h2>
              <p className="text-sm text-muted">{source === "sample"
                ? "This is an example investigation. You can skip any question."
                : "You can review this clip on its own. Skip any question that needs a previous recording."}</p>
            </header>
            <div className="grid gap-1">
              <h3 tabIndex={-1} ref={stepHeading} className="rounded-control text-lg font-semibold focus-visible:outline-2 focus-visible:outline-accent">{title}</h3>
              <p role="status" className="text-sm text-muted">{observationText(decision.reason)}</p>
            </div>
            {decision.status === "paused_for_symptoms" ? <SymptomDetails decision={decision} send={send} /> : <>
              {state.completeRepCount !== null && (evidence.kind === "summary" || evidence.kind === "timing")
                ? <p className="text-sm">{state.completeRepCount} complete {state.completeRepCount === 1 ? "rep" : "reps"}</p> : null}
              {evidence.kind === "capture" ? <p className="text-sm">{evidence.correction}</p> : null}
              {evidence.kind === "timing" ? <Timing state={state} onJump={onJump} /> : null}
              {evidence.kind === "knee" ? <KneeReadings evidence={evidence} onJump={onJump} /> : null}
              {evidence.kind === "knee" && evidence.prior && decision.currentStep === "compare_saved"
                ? <SavedKnees prior={evidence.prior} /> : null}
              {state.hip?.trigger && <section className="grid gap-2 text-sm">
                <h4 className="font-medium">{state.hip.trigger.change.status === "available"
                  ? "Where were your hips relative to your ankles while standing and at the marked frame?"
                  : "Where were your hips relative to your ankles at the marked frame?"}</h4>
                {hipRows(state.hip).map(row => <p key={row.label}>{row.label} · {row.value}</p>)}
                <Jump evidence={{ ...state.hip.trigger, label: `Rep ${state.hip.trigger.repIndex}, hip offset` }} onJump={onJump} />
                {state.hip.maxExcursion && <Jump evidence={{ ...state.hip.maxExcursion,
                  label: `Rep ${state.hip.maxExcursion.repIndex}, largest hip excursion` }} onJump={onJump} />}
              </section>}
              {evidence.kind === "arm" && comparison.status === "confirmed"
                ? <ArmReadings reps={evidence.reps} onJump={onJump} /> : null}
              <p className="text-xs text-muted">These readings describe movement in a 2D image. Camera angle and what stays in frame affect what can be measured.</p>
              {decision.status === "active" ? <div className="flex flex-wrap gap-2">
                {Object.entries(choices[decision.currentStep]).map(([choice, label]) =>
                  <button key={choice} type="button" className={choice === "skip" ? buttonClass : primaryButtonClass}
                    onClick={() => send({ type: "answer", step: decision.currentStep, choice })}>{label}</button>)}
                <button type="button" className={buttonClass} onClick={() => send({ type: "stop" })}>Stop</button>
              </div> : null}
              {retake ? <div><button className={buttonClass} type="button" onClick={() => onSetup("file")}>Choose another recording</button></div> : null}
              {editing ? <div className="flex flex-wrap gap-2 empty:hidden">
                {stepOrder.filter(step => Object.hasOwn(state.answers, step)).map(step =>
                  <button className={buttonClass} type="button" key={step} onClick={() => send({ type: "revise", step })}>
                    Change answer · {step === "arm_plane" ? "Movement plane" : step === "arm_visibility" ? "Visibility" : "Setup"}
                  </button>)}
              </div> : null}
            </>}
          </section>
      </details>
      {decision.status !== "paused_for_symptoms" && <button className={`${buttonClass} justify-self-start`} type="button"
        onClick={() => send({ type: "report_symptoms" })}>I felt pain or discomfort</button>}
    </div>
  );
}
