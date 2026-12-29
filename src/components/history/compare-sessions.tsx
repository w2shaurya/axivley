/** Presents Axivley's side-by-side comparison of saved sessions from one protocol. */

"use client";

import { formatTime } from "@/lib/format/numbers";
import { useState } from "react";
import { savedFrontSquat } from "@/lib/history/front-squat";
import { frontLabels, frontRows, frontGuide } from "../assess/front-squat-presentation";
import { compareTwoSessions } from "@/lib/history/compare";
import type { SavedSessionRecord } from "@/lib/history/record";
import { Caveats, formatSavedTime, formatValue, historyPanelClass, historySelectClass, numericClass } from "./history-ui";

const hiddenObservation = "Not reported";
const observationLabels = { neutral: "Neutral", review: "Review" } as const;

function SessionPicker({ label, sessions, selected, onSelect }: {
  label: string;
  sessions: readonly SavedSessionRecord[];
  selected: SavedSessionRecord;
  onSelect: (id: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm">
      {label}
      <select value={selected.id} onChange={(event) => onSelect(event.currentTarget.value)}
        className={`${historySelectClass} ${numericClass} text-xs`}>
        {sessions.toReversed().map((session) => <option key={session.id} value={session.id}>
          {formatSavedTime(session.savedAtIso)} · {session.clipMeta.fileName}
        </option>)}
      </select>
    </label>
  );
}

function MeasurementRow({ label, baseline, comparison, difference }: {
  label: string; baseline: string; comparison: string; difference: string;
}) {
  return <tr className="border-b border-line last:border-0">
    <th scope="row" className="wrap-anywhere py-2 pr-1 text-left font-normal">{label}</th>
    {[baseline, comparison, difference].map((value, index) => (
      <td key={index} className={`${numericClass} wrap-anywhere py-2 pl-1 text-right`}>{value}</td>
    ))}
  </tr>;
}

/**
 * Expect at least two chronologically ordered sessions. Default to the latest pair and swap
 * selections when both pickers would otherwise select the same session.
 */
export function CompareSessions({ sessions }: { sessions: readonly SavedSessionRecord[] }) {
  const [selection, setSelection] = useState<{ baseline: string; comparison: string } | null>(null);
  // The workspace supplies at least two sessions in chronological order.
  const baseline = sessions.find(({ id }) => id === selection?.baseline) ?? sessions.at(-2)!;
  const comparison = sessions.find(({ id }) => id !== baseline.id && id === selection?.comparison) ??
    sessions.findLast(({ id }) => id !== baseline.id)!;
  const result = compareTwoSessions(baseline, comparison);

  return (
    <section aria-labelledby="compare-title" className={historyPanelClass}>
      <h2 id="compare-title" className="text-lg font-semibold">Compare sessions</h2>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <SessionPicker label="Baseline" sessions={sessions} selected={baseline} onSelect={(id) => {
          setSelection({ baseline: id, comparison: id === comparison.id ? baseline.id : comparison.id });
        }} />
        <SessionPicker label="Comparison" sessions={sessions} selected={comparison} onSelect={(id) => {
          setSelection({ baseline: id === baseline.id ? comparison.id : baseline.id, comparison: id });
        }} />
      </div>
      {result.status === "compared" ? (
        <>
          <Caveats items={result.caveats} />
          <table className="w-full table-fixed border-collapse text-xs sm:text-sm">
            <caption className="pb-2 text-left text-sm text-muted">Difference is comparison minus baseline.</caption>
            <thead className="border-b border-line text-muted">
              <tr>
                <th scope="col" className="w-[28%] wrap-anywhere pb-2 pr-1 text-left font-medium sm:w-[31%]">Measurement</th>
                <th scope="col" className="wrap-anywhere pb-2 pl-1 text-right font-medium">Baseline</th>
                <th scope="col" className="wrap-anywhere pb-2 pl-1 text-right font-medium">Comparison</th>
                <th scope="col" className="wrap-anywhere pb-2 pl-1 text-right font-medium">Difference</th>
              </tr>
            </thead>
            <tbody>
              {result.metrics.map(({ id, label, baseline, comparison, delta, deltaUnit }) => (
                <MeasurementRow key={id} label={frontLabels[id] ?? label}
                  baseline={formatValue(baseline?.value ?? null, baseline?.units)}
                  comparison={formatValue(comparison?.value ?? null, comparison?.units)}
                  difference={formatValue(delta, deltaUnit, true)} />
              ))}
              <MeasurementRow label="Complete reps" baseline={formatValue(baseline.completeRepCount)}
                comparison={formatValue(comparison.completeRepCount)} difference={formatValue(result.completeRepDelta, undefined, true)} />
              <MeasurementRow label="Partial reps" baseline={formatValue(baseline.partialRepCount)}
                comparison={formatValue(comparison.partialRepCount)} difference={formatValue(result.partialRepDelta, undefined, true)} />
              <MeasurementRow label="Median complete rep duration" baseline={formatTime(result.repTiming.baseline, 2)}
                comparison={formatTime(result.repTiming.comparison, 2)} difference={formatTime(result.repTiming.delta, 2, true)} />
            </tbody>
          </table>
          {[baseline, comparison].map((session, index) => {
            const front = savedFrontSquat(session);
            return front && <details key={session.id} className="text-sm">
              <summary className="cursor-pointer">{index ? "Comparison" : "Baseline"} peak frames and standing alignment</summary>
              <p>{frontGuide}</p>
              <dl className="grid gap-2">{frontRows(front).map(row =>
                <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
            </details>;
          })}
          <div className="grid gap-2 border-t border-line pt-3 text-sm">
            <h3 className="font-medium">Observation changes</h3>
            {result.observationChanges.length ? (
              <ul className="space-y-2">
                {result.observationChanges.map(({ id, title, baseline, comparison }) => <li key={id} className="wrap-anywhere">
                  <p>{title}</p>
                  <p className="text-muted">Baseline {baseline ? observationLabels[baseline] : hiddenObservation}
                    {" · "}Comparison {comparison ? observationLabels[comparison] : hiddenObservation}</p>
                </li>)}
              </ul>
            ) : <p className="text-muted">No changes in the reported observation labels.</p>}
          </div>
        </>
      ) : <p className="text-sm text-muted">Choose two different sessions with the same movement and camera angle.</p>}
    </section>
  );
}
