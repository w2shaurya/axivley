/** Displays one Axivley History record with its measurements, limitations and delete controls. */

import { savedFrontSquat } from "@/lib/history/front-squat";
import { directional, frontGuide, frontLabels, frontRows } from "../assess/front-squat-presentation";
import { visibleSavedSession, type SavedSessionRecord } from "@/lib/history/record";
import { evidenceDisplay, metricDisplay } from "../assess/measurement-display";
import { DeleteControl, formatSavedTime, numericClass } from "./history-ui";

const statuses = {
  assessed: { label: "Assessed", color: "text-accent" },
  limited: { label: "Limited assessment", color: "text-caution" },
  capture_guidance_only: { label: "Unable to assess", color: "text-caution" },
} as const;

/**
 * Show visible saved readings and recover compatible front squat evidence. Distinguish count-only
 * results and delegate deletion to the workspace.
 */
export function SessionCard({ session: saved, deleting, busy, onOpenDelete, onDelete }: {
  session: SavedSessionRecord;
  deleting: boolean;
  busy: boolean;
  onOpenDelete: (open: boolean) => void;
  onDelete: () => void;
}) {
  const session = visibleSavedSession(saved);
  const { label, color } = statuses[session.assessmentStatus];
  // Saved records omit view eligibility. Count-only squat analysis withholds all measurements.
  const countOnly = session.assessmentStatus === "capture_guidance_only" &&
    session.protocol.movement === "squat" && session.analysisStatus === "unable_to_assess" &&
    session.qualityStatus !== "unusable" && session.completeRepCount !== null &&
    session.summaryMetrics.length === 0;
  const savedAt = formatSavedTime(session.savedAtIso);
  const front = savedFrontSquat(session);
  const metrics = session.summaryMetrics;
  return (
    <li className="grid min-w-0 gap-3 border-b border-line pb-4 last:border-0 last:pb-0">
      <div className="grid min-w-0 justify-items-start gap-1">
        <time dateTime={session.savedAtIso} className={`${numericClass} text-xs text-muted`}>{savedAt}</time>
        <h3 className="font-semibold">{session.protocol.label}</h3>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className={color}>{countOnly ? "Rep count only" : label}</span>
        </div>
      </div>
      <p className="text-sm text-muted">{session.completeRepCount === null ? "Complete rep count unavailable" :
        <><span className={`${numericClass} text-ink`}>{session.completeRepCount}</span> complete {session.completeRepCount === 1 ? "rep" : "reps"}</>}</p>
      <p className="wrap-anywhere text-sm text-muted">{session.clipMeta.fileName}</p>
      {session.note && <p className="whitespace-pre-wrap wrap-anywhere border-l-2 border-line pl-3 text-sm">{session.note}</p>}
      <details className="min-w-0 text-sm">
        <summary className="min-h-11 cursor-pointer rounded-control py-2 text-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
          Measurements, observations and limitations
        </summary>
        <div className="grid gap-3 pt-1 text-muted">
          {metrics.length > 0 && (
            <dl className="grid gap-1 text-sm">
              {metrics.map(({ id, label, value, units }) => <div key={id} className="flex justify-between gap-2">
                <dt className="min-w-0 wrap-anywhere">{front ? frontLabels[id] ?? label : label}</dt>
                <dd className={`${numericClass} min-w-0 wrap-anywhere text-right text-ink`}>
                  {front && (units === "%" || units === "pp") ? directional(value, units) : metricDisplay(id, value, units)}
                </dd>
              </div>)}
            </dl>
          )}
          <p>Whole-pose tracking · {session.qualityStatus}</p>
          <p>Movement analysis · {session.analysisStatus.replaceAll("_", " ")}</p>
          {front && <>
            <p>{frontGuide}</p>
            <dl className="grid gap-2">{frontRows(front).map(row =>
              <div key={row.label}><dt>{row.label}</dt><dd className="text-ink">{row.value}</dd></div>)}</dl>
          </>}
          {session.observations.length ? (
            <ul aria-label="Observations" className="space-y-2">
              {session.observations.map(({ id, title, severity, evidence }) => <li key={id} className="wrap-anywhere">
                <p className="text-ink">{title} <span className={severity === "review" ? "text-caution" : "text-muted"}>
                  ({severity === "review" ? "Review" : "Neutral"})
                </span></p>
                {!(front && id.startsWith("front_squat_")) && evidence.map(({ metricLabel, observedValue, unit }, index) => <p key={index} className="mt-1">
                  {metricLabel} <span className={numericClass}>{evidenceDisplay({ metricLabel, observedValue, unit }, false)}</span>
                </p>)}
              </li>)}
            </ul>
          ) : <p>No observations were reported.</p>}
          {session.limitations.length ? (
            <ul aria-label="Limitations" className="list-disc space-y-1 pl-4">
              {session.limitations.map((limitation) => <li key={limitation} className="wrap-anywhere">{limitation}</li>)}
            </ul>
          ) : <p>No limitations were reported.</p>}
        </div>
      </details>
      <DeleteControl label="Delete" accessibleLabel={`Delete session saved ${savedAt}, ${session.clipMeta.fileName}`}
        open={deleting} busy={busy} onOpen={onOpenDelete} onConfirm={onDelete}>
        Delete this saved session from this browser?
      </DeleteControl>
    </li>
  );
}
