/** Provides Axivley's opt-in form for saving a completed local review. */

"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { buildSavedSessionRecord, historyNoteMaxLength } from "@/lib/history/record";
import { historyStorageMessages, saveSessionRecord } from "@/lib/history/storage";
import { primaryButtonClass } from "./workbench-styles";

type SaveState = { status: "ready" | "saving" | "saved" } | { status: "error"; message: string };

/**
 * Build a History record only on submission. Guard duplicate saves and reuse the record ID when
 * retrying a failed write.
 */
export function SaveSession(summary: Omit<Parameters<typeof buildSavedSessionRecord>[0], "id" | "savedAtIso" | "note">) {
  const headingId = useId();
  const [state, setState] = useState<SaveState>({ status: "ready" });
  const pendingOrSaved = useRef(false);
  const recordId = useRef<string>(null);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingOrSaved.current) return;
    const note = String(new FormData(event.currentTarget).get("note") ?? "");
    pendingOrSaved.current = true;
    setState({ status: "saving" });
    recordId.current ??= Array.from(window.crypto.getRandomValues(new Uint32Array(4))).join("-");
    const record = buildSavedSessionRecord({ ...summary, id: recordId.current, savedAtIso: new Date().toISOString(), note });
    const result = await saveSessionRecord(record);
    if (result.status === "ok") {
      setState({ status: "saved" });
    } else {
      pendingOrSaved.current = false;
      setState({ status: "error", message: historyStorageMessages[result.status] });
    }
  }

  return (
    <section aria-labelledby={headingId} className="grid min-w-0 gap-3">
      <h2 id={headingId} className="sr-only">Save session locally</h2>
      <p className="text-sm text-muted">Saves measurements and observations in this browser only. Videos are never stored.</p>
      {state.status === "saved" ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <p role="status" className="text-accent">Session saved in this browser.</p>
          <Link className="inline-flex min-h-11 items-center rounded-control underline underline-offset-4 hover:text-accent" href="/history">View history</Link>
        </div>
      ) : (
        <form className="grid justify-items-start gap-3" onSubmit={save}>
          <details className="w-full">
            <summary className="cursor-pointer text-sm focus-visible:outline-2 focus-visible:outline-accent">Add a note</summary>
            <label className="grid w-full gap-1.5 text-sm">
              Note (optional)
              <textarea name="note" rows={2} autoComplete="off" maxLength={historyNoteMaxLength}
                className="w-full resize-y rounded-control border border-line bg-canvas px-3 py-2 focus-visible:outline-2 focus-visible:outline-accent" />
            </label>
          </details>
          {state.status === "error" && <p role="alert" className="text-sm text-caution">{state.message}</p>}
          <button type="submit" disabled={state.status === "saving"} className={primaryButtonClass}>
            {state.status === "saving" ? "Saving…" : "Save to History"}
          </button>
        </form>
      )}
    </section>
  );
}
