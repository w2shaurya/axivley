/** Manages Axivley's print-only document, optional note consent and focus restoration. */

"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";

export type PrintRequest = { generatedAt: Date; note: "include" | "omit" };

/**
 * Mount the requested document in a body portal before opening print. Reset note consent per
 * request and restore button focus after printing.
 */
export function PrintControls({ label, noteAvailable, document }: {
  label: string;
  noteAvailable: boolean;
  document: (request: PrintRequest) => ReactNode;
}) {
  const [includeNote, setIncludeNote] = useState(false);
  const [sheet, setSheet] = useState<ReactNode>(null);
  const button = useRef<HTMLButtonElement>(null);
  const printing = useRef(false);
  const [printError, setPrintError] = useState(false);

  useLayoutEffect(() => {
    function closePrint() {
      if (!printing.current) return;
      printing.current = false;
      setSheet(null);
      setIncludeNote(false);
      button.current?.focus({ preventScroll: true });
    }
    window.addEventListener("afterprint", closePrint);
    return () => {
      window.removeEventListener("afterprint", closePrint);
      printing.current = false;
      setSheet(null);
      setIncludeNote(false);
    };
  }, []);

  /**
   * Flush the report into the DOM before the browser captures it. Remove the sheet and announce a
   * failure if preview cannot open.
   */
  function print() {
    const request: PrintRequest = { generatedAt: new Date(), note: noteAvailable && includeNote ? "include" : "omit" };
    printing.current = true;
    flushSync(() => {
      setPrintError(false);
      setSheet(document(request));
      setIncludeNote(false);
    });
    try {
      window.print();
    } catch {
      printing.current = false;
      setSheet(null);
      setPrintError(true);
    }
  }

  return (
    <div className="grid min-w-0 justify-items-start gap-2">
      {noteAvailable && (
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="accent-accent focus-visible:outline-2 focus-visible:outline-accent"
            checked={includeNote} onChange={event => setIncludeNote(event.currentTarget.checked)} />
          Include my note in this print
        </label>
      )}
      <button ref={button} type="button" onClick={print}
        className="min-h-11 rounded-control border border-line px-3 py-2 text-sm font-medium hover:border-muted focus-visible:outline-2 focus-visible:outline-accent">
        {label}
      </button>
      {printError && <p role="alert" className="text-sm text-stop">Print preview could not open. Try again.</p>}
      {sheet && createPortal(<article className="print-document">{sheet}</article>, window.document.body)}
    </div>
  );
}

/** Format the request time in the browser's locale with seconds and a time zone. */
export function printDate(date: Date) {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZoneName: "short",
  }).format(date);
}
