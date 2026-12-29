/** Displays Axivley's regional intake questions, answer review and printable symptom summary. */

import { brand } from "@/lib/brand";
import { useId, useRef, type Dispatch, type RefObject } from "react";
import { currentPrompt, intakeSummary, selfReportScope, symptomNoteLimit, updateIntake, type Intake } from "@/lib/symptoms/intake";
import type { AnatomyRegion } from "@/lib/anatomy/regions";
import { PrintControls, printDate, type PrintRequest } from "@/components/report/print-controls";
import { ReportRows } from "@/components/report/report-rows";

type Action = Parameters<typeof updateIntake>[1];
const controlClass = "min-h-11 rounded-control border border-line bg-canvas px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-accent";
const inputClass = `w-full min-w-0 ${controlClass}`;

/**
 * Use the current prompt to choose a labeled control and dispatch edits. Announce guidance for a
 * positive screening answer.
 */
function Question({ state, send }: { state: Extract<Intake, { status: "questions" }>; send: Dispatch<Action> }) {
  const id = useId();
  const prompt = currentPrompt(state);
  const value = state.answers[prompt.id];
  const text = typeof value === "string" ? value : "";
  const selected = Array.isArray(value) ? value : [];
  const answer = (value: string | string[]) => send({ type: "answer", value });

  if (prompt.kind === "note") return (
    <>
      <label htmlFor={id} className="sr-only">{prompt.label} (optional)</label>
      <textarea id={id} className={inputClass} maxLength={symptomNoteLimit} rows={3} autoComplete="off" spellCheck={false}
        aria-describedby={`${id}-limit`} value={text} onChange={event => answer(event.currentTarget.value)} />
      <p id={`${id}-limit`} className="text-xs text-muted">{text.length} / {symptomNoteLimit} characters. Your note is for your records.</p>
    </>
  );
  if (prompt.kind === "multiple" || prompt.kind === "check") {
    const options = prompt.kind === "multiple" ? prompt.options : ["Yes", "No", "Unsure"].map(label => ({ label, value: label }));
    return (
      <fieldset className="grid min-w-0 gap-1">
        <legend className="sr-only">{prompt.title}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {options.map(option => <label key={option.value} className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input name={id} type={prompt.kind === "check" ? "radio" : "checkbox"}
              className="accent-accent focus-visible:outline-2 focus-visible:outline-accent"
              checked={prompt.kind === "check" ? text === option.value : selected.includes(option.value)}
              onChange={event => answer(prompt.kind === "check" ? option.value : event.currentTarget.checked
                ? [...selected, option.value] : selected.filter(value => value !== option.value))} />
            {option.label}
          </label>)}
        </div>
        {prompt.kind === "check" && <div role="status" className="text-sm">{text === "Yes" && <p className="border-l-2 border-caution pl-3">{prompt.guidance}</p>}</div>}
      </fieldset>
    );
  }

  return (
    <>
      <label htmlFor={id} className="sr-only">{prompt.label}</label>
      <select id={id} className={inputClass} value={text} onChange={event => answer(event.currentTarget.value)}>
        <option value="">Choose an answer</option>
        {prompt.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </>
  );
}

function FlagList({ flags }: { flags: ReturnType<typeof intakeSummary>["flags"] }) {
  if (!flags.length) return null;
  return (
    <section className="report-section grid gap-2">
      <h3 className="font-semibold">Items to bring up</h3>
      <ul className="grid list-disc gap-2 pl-5 text-sm">
        {flags.map(({ question, guidance }) => <li key={question}>
          <p>{question} Yes.</p>
          <p>{guidance}</p>
        </li>)}
      </ul>
    </section>
  );
}

/** Build the printable answer list and screening items using the current request's note choice. */
function SymptomHandout({ state, request }: { state: Extract<Intake, { status: "review" }>; request: PrintRequest }) {
  const { rows, flags } = intakeSummary(state, request.note);
  return (
    <>
      <header>
        <h1>{brand.reportTitleSymptom}</h1>
        <p>{selfReportScope}</p>
        <p>Printed {printDate(request.generatedAt)}</p>
      </header>
      {rows.length ? <ReportRows rows={rows} /> : <p>No details recorded.</p>}
      <FlagList flags={flags} />
    </>
  );
}

/**
 * Use the parent's draft and dispatch function. Move focus to the next heading after a transition
 * or back to the start button after clearing.
 */
export function SymptomIntake({ state, region, dispatch, heading }: {
  state: Intake;
  region: AnatomyRegion | undefined;
  dispatch: Dispatch<Action>;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const promptHeading = useRef<HTMLHeadingElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const { status } = state;
  const transition = (action: Action) => {
    dispatch(action);
    requestAnimationFrame(() => {
      if (action.type === "clear") start.current?.focus();
      else promptHeading.current?.focus();
    });
  };
  const summary = status === "review" ? intakeSummary(state, "include") : null;
  const hasAnswer = status === "questions" && Boolean(state.answers[state.field]?.length);

  return (
    <section aria-labelledby="symptom-intake-heading" className="grid min-w-0 gap-3 rounded-panel border border-line bg-panel p-4 sm:p-6">
      <h2 id="symptom-intake-heading" tabIndex={-1} ref={heading} className="scroll-mt-4 text-lg font-semibold">Describe your symptoms</h2>
      {status === "idle" ? <>
        <p className="text-sm text-muted">Record what you feel for a visit with a clinician. Your answers stay on this page until you clear them or leave.</p>
        <button ref={start} type="button" className={`justify-self-start ${controlClass}`} disabled={!region}
          onClick={() => region && transition({ type: "start", region })}>Get started</button>
      </> : <>
        <p className="text-sm text-muted">Map selection · {state.region.name}. Switching areas clears these answers.</p>
        <h3 ref={promptHeading} tabIndex={-1} className="scroll-mt-4 font-semibold focus-visible:outline-2 focus-visible:outline-accent">
          {status === "questions" ? currentPrompt(state).title : "Review your answers"}
        </h3>
        {status === "questions" && <Question key={state.field} state={state} send={dispatch} />}
        {summary && <>
          {summary.rows.length ? <ReportRows rows={summary.rows} /> : <p className="text-sm text-muted">No details recorded.</p>}
          <FlagList flags={summary.flags} />
        </>}
        <div className="flex flex-wrap gap-2">
          {status === "questions" ? <>
            <button type="button" className={controlClass} disabled={state.field === "location"} onClick={() => transition({ type: "back" })}>Previous</button>
            <button type="button" className={controlClass} disabled={!hasAnswer} onClick={() => transition({ type: "next" })}>Next</button>
            <button type="button" className={controlClass} onClick={() => transition({ type: "skip" })}>Skip</button>
            <button type="button" className={controlClass} onClick={() => transition({ type: "stop" })}>Stop</button>
          </> : <button type="button" className={controlClass} onClick={() => transition({ type: "edit" })}>Edit answers</button>}
          <button type="button" className={controlClass} onClick={() => transition({ type: "clear" })}>Clear intake</button>
        </div>
        {status === "review" && summary && (summary.rows.length > 0 || summary.flags.length > 0) &&
          <PrintControls label="Print symptom summary" noteAvailable={Boolean(String(state.answers.note ?? "").trim())}
            document={request => <SymptomHandout state={state} request={request} />} />}
      </>}
    </section>
  );
}
