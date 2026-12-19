import { useSyncExternalStore } from "react";
import type { MovementAnalysisResult, Rep, SummaryMetric } from "@/lib/biomechanics/types";
import { activeRepIndex, formatMeasurement, formatTime, turningPointLabel } from "./analysis-view-model";
import type { ReplayClock } from "./replay-clock";
import { buttonClass } from "./workbench-styles";

type BreakdownProps = {
  analysis: MovementAnalysisResult;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
};

function RepTiming({ rep, turningPoint, onJump }: { rep: Rep; turningPoint: string; onJump: BreakdownProps["onJump"] }) {
  const events = [["Start", rep.startMs], [turningPoint, rep.peakOrBottomMs], ["End", rep.endMs]] as const;
  return (
    <div className="flex flex-wrap gap-1.5">
      {events.map(([label, timestampMs]) => (
        <button
          key={label}
          type="button"
          aria-label={`Jump to rep ${rep.repIndex} ${label.toLowerCase()} at ${formatTime(timestampMs)}`}
          className={`${buttonClass} flex-col gap-0 px-2 py-1 text-xs`}
          onClick={() => onJump(timestampMs)}
        >
          <span className="text-muted">{label}</span>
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
            {formatMeasurement(metric.repValues.find((entry) => entry.repIndex === repIndex)?.value, metric.units)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function RepetitionBreakdown({ analysis, clock, onJump }: BreakdownProps) {
  const { reps } = analysis;
  const active = useSyncExternalStore(clock.subscribe, () => activeRepIndex(reps, clock.read()), () => null);
  const turningPoint = turningPointLabel(analysis.movement);
  const metrics = analysis.summaryMetrics.filter((metric) => metric.units !== "pp");
  const empty = analysis.countEligible ? "No repetitions detected in this clip." : "Repetition timing is unavailable for this clip.";

  return (
    <section aria-labelledby="reps-title" className="grid min-w-0 gap-3 rounded-panel border border-line bg-panel p-4 sm:p-5">
      <h2 id="reps-title" className="text-lg font-semibold">Repetition breakdown</h2>
      {reps.length === 0 ? <p className="text-sm text-muted">{empty}</p> : (
        <table role="table" aria-labelledby="reps-title" className="block w-full text-sm sm:table">
          <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
            <tr role="row" className="text-left text-xs text-muted">
              <th role="columnheader" scope="col" className="pb-2 pr-3 font-medium">Rep</th>
              <th role="columnheader" scope="col" className="pb-2 pr-3 font-medium">Duration</th>
              <th role="columnheader" scope="col" className="pb-2 pr-3 font-medium">Timing</th>
              {metrics.length > 0 ? <th role="columnheader" scope="col" className="pb-2 font-medium">Measurements</th> : null}
            </tr>
          </thead>
          <tbody role="rowgroup" className="grid gap-2 sm:table-row-group">
            {reps.map((rep) => (
              <tr key={rep.repIndex} role="row" aria-current={active === rep.repIndex ? true : undefined}
                className="grid grid-cols-[1fr_auto] gap-2 rounded-control border border-line p-3 align-top aria-[current=true]:border-accent aria-[current=true]:bg-canvas sm:table-row sm:border-x-0 sm:border-b-0">
                <th role="rowheader" scope="row" aria-label={`Rep ${rep.repIndex}, ${rep.status}`} className="text-left sm:py-3 sm:pr-3">
                  <span className="font-mono tabular-nums"><span className="sm:sr-only">Rep </span>{rep.repIndex}</span>
                  <span className={`ml-2 text-xs font-normal sm:ml-0 sm:block ${rep.status === "partial" ? "text-caution" : "text-muted"}`}>
                    {rep.status === "partial" ? "Partial" : "Complete"}
                  </span>
                </th>
                <td role="cell" className="font-mono text-xs tabular-nums sm:py-3 sm:pr-3">
                  <span className="mr-1 font-sans text-muted sm:sr-only">Duration </span>{formatTime(rep.durationMs)}
                </td>
                <td role="cell" className="col-span-2 sm:py-3 sm:pr-3"><RepTiming rep={rep} turningPoint={turningPoint} onJump={onJump} /></td>
                {metrics.length > 0 ? (
                  <td role="cell" className="col-span-2 border-t border-line pt-2 sm:border-t-0 sm:py-3">
                    <RepMeasurements repIndex={rep.repIndex} metrics={metrics} />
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
