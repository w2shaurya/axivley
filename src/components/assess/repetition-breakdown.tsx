/** Displays Axivley's rep timing and measurements alongside the active replay position. */

import type { FrontSquatReview } from "@/lib/assessment/types";
import { useSyncExternalStore } from "react";
import type { MovementAnalysisResult, Rep, SummaryMetric } from "@/lib/biomechanics/types";
import { repRows } from "./front-squat-presentation";
import { metricDisplay } from "./measurement-display";
import { activeRepIndex, formatTime, turningPointLabel } from "./analysis-view-model";
import type { ReplayClock } from "./replay-clock";
import { buttonClass } from "./workbench-styles";

type BreakdownProps = {
  front?: FrontSquatReview;
  analysis: MovementAnalysisResult;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
};

/**
 * Label each jump with the rep, event and displayed time while sending the exact timestamp in
 * milliseconds.
 */
function RepTiming({ rep, turningPoint, onJump }: { rep: Rep; turningPoint: string; onJump: BreakdownProps["onJump"] }) {
  const events = [["Start", rep.startMs], [turningPoint, rep.peakOrBottomMs], ["End", rep.endMs]] as const;
  return (
    <div className="grid grid-cols-2 gap-1.5 @min-[18rem]:grid-cols-3 @min-[34rem]:flex @min-[34rem]:flex-nowrap">
      {events.map(([label, timestampMs]) => (
        <button
          key={label}
          type="button"
          aria-label={`Jump to rep ${rep.repIndex} ${label} ${formatTime(timestampMs)}`}
          className={`${buttonClass} min-w-0 flex-col gap-0 whitespace-nowrap px-1.5 py-1 text-xs @min-[34rem]:min-w-max`}
          onClick={() => onJump(timestampMs)}
        >
          <span className="text-muted">{label}</span>{" "}
          <span className="font-mono tabular-nums">{formatTime(timestampMs)}</span>
        </button>
      ))}
    </div>
  );
}

function RepMeasurements({ repIndex, metrics }: { repIndex: number; metrics: SummaryMetric[] }) {
  return (
    <dl className="grid gap-1 text-xs">
      {metrics.map((metric) => (
        <div key={metric.id} className="flex flex-wrap items-baseline justify-between gap-x-2">
          <dt className="text-muted">{metric.label}</dt>
          <dd className="font-mono tabular-nums">
            {metricDisplay(metric.id, metric.repValues.find((entry) => entry.repIndex === repIndex)?.value, metric.units)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Subscribe to the clock for the current row and preserve table semantics in the compact layout.
 * Distinguish missing timing from an empty rep list.
 */
export function RepetitionBreakdown({ analysis, clock, onJump, front }: BreakdownProps) {
  const { reps } = analysis;
  const active = useSyncExternalStore(clock.subscribe, () => activeRepIndex(reps, clock.read()), () => null);
  const turningPoint = turningPointLabel(analysis.movement);
  const metrics = analysis.summaryMetrics.filter(({ id }) => id !== "depthRange" && id !== "depthSD");
  const empty = analysis.countEligible ? "No repetitions detected in this clip." : "Repetition timing is unavailable for this clip.";

  return (
    <section aria-labelledby="reps-title" className="@container grid min-w-0 gap-3 rounded-panel border border-line bg-panel p-4 sm:p-5">
      <h2 id="reps-title" className="text-lg font-semibold">Repetition breakdown</h2>
      {reps.length === 0 ? <p className="text-sm text-muted">{empty}</p> : (
        <table role="table" aria-labelledby="reps-title" className="block w-full text-sm @min-[34rem]:table">
          <thead role="rowgroup" className="sr-only @min-[34rem]:not-sr-only @min-[34rem]:table-header-group">
            <tr role="row" className="text-left text-xs text-muted">
              <th role="columnheader" scope="col" className="pb-2 pr-3 font-medium">Rep</th>
              <th role="columnheader" scope="col" className="pb-2 pr-3 font-medium">Duration</th>
              <th role="columnheader" scope="col" className="pb-2 pr-3 font-medium">Timing</th>
              {metrics.length > 0 ? <th role="columnheader" scope="col" className="pb-2 font-medium">Measurements</th> : null}
            </tr>
          </thead>
          <tbody role="rowgroup" className="grid gap-2 @min-[34rem]:table-row-group">
            {reps.map((rep) => (
              <tr key={rep.repIndex} role="row" aria-current={active === rep.repIndex ? true : undefined}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-control border border-line p-3 align-top aria-[current=true]:border-accent aria-[current=true]:bg-canvas @min-[34rem]:table-row @min-[34rem]:border-x-0 @min-[34rem]:border-b-0">
                <th role="rowheader" scope="row" aria-label={`Rep ${rep.repIndex}, ${rep.status}`} className="text-left @min-[34rem]:py-3 @min-[34rem]:pr-3">
                  <span className="font-mono tabular-nums"><span className="@min-[34rem]:sr-only">Rep </span>{rep.repIndex}</span>
                  <span className={`ml-2 text-xs font-normal @min-[34rem]:ml-0 @min-[34rem]:block ${rep.status === "partial" ? "text-caution" : "text-muted"}`}>
                    {rep.status === "partial" ? "Partial" : "Complete"}
                  </span>
                </th>
                <td role="cell" className="font-mono text-xs tabular-nums @min-[34rem]:py-3 @min-[34rem]:pr-3">
                  <span className="mr-1 font-sans text-muted @min-[34rem]:sr-only">Duration </span>{formatTime(rep.durationMs, 2)}
                </td>
                <td role="cell" className="col-span-2 min-w-0 @min-[34rem]:py-3 @min-[34rem]:pr-3">
                  <RepTiming rep={rep} turningPoint={turningPoint} onJump={onJump} />
                </td>
                {metrics.length > 0 ? (
                  <td role="cell" className="col-span-2 border-t border-line pt-2 @min-[34rem]:border-t-0 @min-[34rem]:py-3">
                    {front && rep.status === "complete" ? <details className="text-xs">
                      <summary className="cursor-pointer">Positions and changes</summary>
                      <dl className="mt-2 grid gap-2">{repRows(front, rep.repIndex).map(row =>
                        <div key={row.label}><dt className="text-muted">{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
                    </details> : <RepMeasurements repIndex={rep.repIndex}
                      metrics={metrics.filter(metric => !metric.id.endsWith("NeutralAlignment"))} />}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
