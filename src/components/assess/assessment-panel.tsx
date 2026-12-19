import { ruleLabels, type AssessmentEvidence, type AssessmentObservation, type MovementAssessmentResult } from "@/lib/assessment/types";
import { formatMeasurement, formatTime } from "./analysis-view-model";
import { buttonClass } from "./workbench-styles";

const statusStyles = {
  assessed: { label: "Assessed", tone: "border-accent text-accent" },
  limited: { label: "Limited", tone: "border-caution text-caution" },
  capture_guidance_only: { label: "Capture guidance only", tone: "border-caution text-caution" },
};

const disclosureClass = "cursor-pointer rounded-control py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-accent";

function EvidenceChip({ evidence }: { evidence: AssessmentEvidence }) {
  const { metricLabel, observedValue, unit, ruleDescription } = evidence;
  const rounded = Number(observedValue.toFixed(unit === "ms" ? 0 : 1));
  return (
    <div className="min-w-0 rounded-control border border-line bg-canvas px-3 py-2">
      <dt className="text-xs text-muted">{metricLabel}</dt>
      <dd className="mt-1 font-mono text-sm tabular-nums">{formatMeasurement(observedValue, unit)}</dd>
      <dd className="mt-1 text-xs text-muted">{ruleDescription}</dd>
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

function ObservationCard({ observation, onJump }: { observation: AssessmentObservation; onJump: (timestampMs: number) => void }) {
  const { title, severity, detail, evidence, cue, jumpTarget } = observation;
  return (
    <li className="grid min-w-0 gap-3 rounded-control border border-line p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-semibold">{title}</h3>
        <span className={`text-xs font-medium ${severity === "review" ? "text-caution" : "text-muted"}`}>
          {severity === "review" ? "Review" : "Neutral"}
        </span>
      </div>
      <p className="text-sm text-muted">{detail}</p>
      <dl className="grid gap-2 @min-[28rem]:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
        {evidence.map(item => <EvidenceChip key={item.metricLabel} evidence={item} />)}
      </dl>
      <p className="text-sm">{cue}</p>
      {jumpTarget ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button type="button" className={buttonClass} onClick={() => onJump(jumpTarget.timestampMs)}
            aria-label={`Jump to frame for ${jumpTarget.label} at ${formatTime(jumpTarget.timestampMs)}`}>
            Jump to frame
          </button>
          <span className="font-mono text-xs text-muted tabular-nums">{formatTime(jumpTarget.timestampMs)}</span>
        </div>
      ) : null}
    </li>
  );
}

export function AssessmentPanel({ assessment, onJump }: {
  assessment: MovementAssessmentResult;
  onJump: (timestampMs: number) => void;
}) {
  const status = statusStyles[assessment.status];
  return (
    <section aria-labelledby="assessment-title" className="@container grid min-w-0 gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5">
      <header className="grid gap-2">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 id="assessment-title" className="text-lg font-semibold">Observations &amp; Cues</h2>
          <p role="status" className={`rounded-control border px-2 py-1 text-xs font-semibold ${status.tone}`}>{status.label}</p>
        </div>
        <p className="font-medium">{assessment.headline}</p>
        <p className="text-sm text-muted">{assessment.summary}</p>
        <p className="text-xs text-muted">{assessment.scopeDisclaimer}</p>
      </header>
      {assessment.captureGuidance.length ? (
        <div className="grid gap-1 border-l-2 border-caution bg-canvas px-3 py-2 text-sm">
          <h3 className="font-semibold">For your next recording</h3>
          <ul className="grid list-disc gap-1 pl-4 text-muted">
            {assessment.captureGuidance.map(tip => <li key={tip}>{tip}</li>)}
          </ul>
        </div>
      ) : null}
      {assessment.observations.length ? (
        <ul aria-label="Movement observations" className="grid gap-2">
          {assessment.observations.map(observation => <ObservationCard key={observation.id} observation={observation} onJump={onJump} />)}
        </ul>
      ) : null}
      {assessment.suppressedCategories.length ? (
        <details className="border-t border-line pt-2">
          <summary className={disclosureClass}>Not evaluated in this view</summary>
          <dl className="mt-2 grid gap-2 text-sm">
            {assessment.suppressedCategories.map(({ id, detail }) => (
              <div key={id}>
                <dt className="font-medium">{ruleLabels[id]}</dt>
                <dd className="text-muted">{detail}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
    </section>
  );
}
