/** Connects Axivley's History workspace to browser storage and saved-session comparisons. */

"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buttonClass } from "@/components/assess/workbench-styles";
import { buildLongitudinalSeries, filterSessionsByProtocol, sortSessionsChronologically } from "@/lib/history/compare";
import type { SavedSessionRecord } from "@/lib/history/record";
import {
  buildHistoryExportJson, clearSavedSessions, decodeHistorySnapshot, deleteSavedSession, historyStorageMessages,
  readHistorySnapshot, subscribeToHistory,
} from "@/lib/history/storage";
import { protocolKeys, protocols, type ProtocolKey } from "@/lib/pose/protocols";
import { CompareSessions } from "./compare-sessions";
import { HistoryTrends } from "./history-trends";
import { DeleteControl, historyPanelClass, historySelectClass } from "./history-ui";
import { SessionCard } from "./session-card";

const loading = Symbol("loading");
/** Use a loading sentinel during hydration so an unread storage key cannot appear as empty History. */
const getServerSnapshot = (): typeof loading => loading;
type Deletion = { kind: "none" } | { kind: "all" } | { kind: "session"; id: string };
type Feedback = { kind: "success" | "error"; message: string };

/**
 * Export all readable sessions as JSON, independent of the active filter. Release the temporary
 * URL after the download starts.
 */
function downloadHistory(sessions: readonly SavedSessionRecord[]) {
  const link = document.createElement("a");
  const urlApi = URL;
  const url = urlApi.createObjectURL(new Blob([buildHistoryExportJson(sessions)], { type: "application/json" }));
  try {
    link.href = url;
    link.download = "kinema_history_v1.json";
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => urlApi.revokeObjectURL(url), 1000);
  }
}

/**
 * Subscribe to storage changes and derive the visible list from the selected protocol. Offer
 * trends and comparisons only for matching sessions.
 */
export function HistoryWorkspace() {
  const snapshot = useSyncExternalStore<string | null | undefined | typeof loading>(
    subscribeToHistory, readHistorySnapshot, getServerSnapshot,
  );
  const history = useMemo(() => snapshot === loading ? null : decodeHistorySnapshot(snapshot), [snapshot]);
  const [protocol, setProtocol] = useState<"all" | ProtocolKey>("all");
  const [deletion, setDeletion] = useState<Deletion>({ kind: "none" });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const deleting = useRef(false);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const selected = useMemo(() => history ? sortSessionsChronologically(protocol === "all"
    ? history.sessions : filterSessionsByProtocol(history.sessions, protocol)) : [], [history, protocol]);
  const trend = useMemo(() => protocol === "all" ? null : buildLongitudinalSeries(selected, protocol), [selected, protocol]);

  /** Guard concurrent deletions and return focus to the list heading after a successful removal. */
  async function confirmDelete(target: Exclude<Deletion, { kind: "none" }>) {
    if (deleting.current) return;
    deleting.current = true;
    setBusy(true);
    setFeedback(null);
    const result = await (target.kind === "all" ? clearSavedSessions() : deleteSavedSession(target.id));
    deleting.current = false;
    setBusy(false);
    if (result.status === "ok") {
      setDeletion({ kind: "none" });
      setFeedback({ kind: "success", message: target.kind === "all" ? "Saved sessions deleted." : "Saved session deleted." });
      listHeading.current?.focus();
    } else {
      setFeedback({ kind: "error", message: historyStorageMessages[result.status] });
    }
  }

  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-start gap-2">
        <button type="button" className={buttonClass} disabled={!history?.sessions.length} onClick={() => {
          if (!history) return;
          try {
            downloadHistory(history.sessions);
          } catch {
            setFeedback({ kind: "error", message: "The download could not start. Allow downloads for this site and try again." });
          }
        }}>Export History JSON</button>
        <DeleteControl label="Delete all sessions" open={deletion.kind === "all"} busy={busy}
          disabled={!history?.sessions.length && history?.status !== "recovered"}
          onOpen={(open) => setDeletion({ kind: open ? "all" : "none" })}
          onConfirm={() => confirmDelete({ kind: "all" })}>
          Delete all saved sessions from this browser?
        </DeleteControl>
      </div>
      {feedback && <p role={feedback.kind === "error" ? "alert" : "status"}
        className={feedback.kind === "error" ? "text-sm text-caution" : "text-sm text-accent"}>{feedback.message}</p>}
      {history?.status === "recovered" && <p role="status" className="text-sm text-caution">{historyStorageMessages.recovered}</p>}
      {history?.status === "unavailable" && <p role="status" className="text-sm text-caution">{historyStorageMessages.unavailable}</p>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(16rem,0.85fr)_minmax(0,1.65fr)]">
        <section aria-labelledby="saved-sessions-title" className={historyPanelClass}>
          <h2 id="saved-sessions-title" ref={listHeading} tabIndex={-1} className="text-lg font-semibold">Saved sessions</h2>
          {!history ? <p role="status" className="text-sm text-muted">Loading saved sessions…</p> :
            history.status === "unavailable" ? null : history.sessions.length === 0 ? (
              <>
                <p className="text-sm text-muted">{history.status === "recovered" ? "No readable saved sessions." : "No saved sessions."}
                  {" "}When a review finishes in Assess, choose Save to History to keep the summary here.</p>
                <Link href="/assess" className={`${buttonClass} justify-self-start`}>Go to Assess</Link>
              </>
            ) : (
              <>
                <label className="grid gap-1.5 text-sm">
                  Movement and camera angle
                  <select value={protocol} className={historySelectClass} disabled={busy} onChange={(event) => {
                    const value = event.currentTarget.value;
                    setProtocol(protocolKeys.find((key) => key === value) ?? "all");
                    setDeletion({ kind: "none" });
                  }}>
                    <option value="all">All</option>
                    {protocolKeys.map((key) => <option key={key} value={key}>{protocols[key].label}</option>)}
                  </select>
                </label>
                {selected.length > 0 ? (
                  <ul aria-label="Saved session list" className="grid gap-4">
                    {selected.toReversed().map((session) => (
                      <SessionCard key={session.id} session={session} busy={busy}
                        deleting={deletion.kind === "session" && deletion.id === session.id}
                        onOpenDelete={(open) => setDeletion(open ? { kind: "session", id: session.id } : { kind: "none" })}
                        onDelete={() => confirmDelete({ kind: "session", id: session.id })} />
                    ))}
                  </ul>
                ) : <p className="text-sm text-muted">No saved sessions for this movement and camera angle.</p>}
              </>
            )}
        </section>
        {!!history?.sessions.length && (
          <div className="grid min-w-0 gap-5">
            {selected.length >= 2 && trend ? (
              <div key={protocol} className="grid min-w-0 gap-5">
                <HistoryTrends trend={trend} />
                <CompareSessions sessions={selected} />
              </div>
            ) : (
              <section aria-labelledby="review-title" className={historyPanelClass}>
                <h2 id="review-title" className="text-lg font-semibold">Trends and comparison</h2>
                <p className="text-sm text-muted">
                  Compare at least two sessions with the same movement and camera angle.
                  {protocol === "all" ? " Choose a movement and camera angle above to see matching sessions."
                    : " Save another matching session to see trends."}
                </p>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
