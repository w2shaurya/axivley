/** Shares Axivley's History formatting, comparison notices and deletion controls. */

import { formatMeasurement } from "@/lib/format/numbers";
import { useRef, type ReactNode } from "react";
import type { HistoryUnit } from "@/lib/history/compare";
import { buttonClass } from "@/components/assess/workbench-styles";

export const historyPanelClass = "grid min-w-0 gap-4 rounded-panel border border-line bg-panel p-4 sm:p-5";
export const historySelectClass = "min-h-11 w-full min-w-0 rounded-control border border-line bg-canvas px-2 text-ink focus-visible:outline-2 focus-visible:outline-accent";
export const numericClass = "font-mono tabular-nums";

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });
const shortDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const signedCount = new Intl.NumberFormat("en", { signDisplay: "exceptZero", useGrouping: false });

/** Format an ISO timestamp or epoch milliseconds in the browser's locale. */
export function formatSavedTime(savedAt: string | number) {
  return dateTime.format(typeof savedAt === "string" ? Date.parse(savedAt) : savedAt);
}

/** Format epoch milliseconds as a short date for the trend axis. */
export function formatChartDate(savedAtMs: number) {
  return shortDate.format(savedAtMs);
}

/**
 * Format counts or measurements, preserving signed changes and distinguishing missing values from
 * zero.
 */
export function formatValue(value: number | null, unit?: HistoryUnit, signed = false) {
  if (value === null) return "Unavailable";
  if (!unit) return signed ? signedCount.format(value) : String(value);
  return formatMeasurement(value, unit, signed || unit === "pp");
}

/** List comparison limitations for the supplied sessions and omit the region when there are none. */
export function Caveats({ items }: { items: readonly string[] }) {
  if (!items.length) return null;
  return <ul aria-label="Comparison caveats" className="list-disc space-y-1 border-l-2 border-caution pl-6 text-sm text-caution">
    {items.map((item) => <li key={item} className="wrap-anywhere">{item}</li>)}
  </ul>;
}

/**
 * Expose the parent's confirmation state through the trigger. Disable actions during writes and
 * restore trigger focus on cancel.
 */
export function DeleteControl({ label, accessibleLabel, open, busy, disabled, onOpen, onConfirm, children }: {
  label: string;
  accessibleLabel?: string;
  open: boolean;
  busy: boolean;
  disabled?: boolean;
  onOpen: (open: boolean) => void;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="grid min-w-0 justify-items-start gap-2">
      <button ref={trigger} type="button" aria-label={accessibleLabel} aria-expanded={open} disabled={disabled || busy}
        className="min-h-11 rounded-control px-2 text-sm text-muted hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50" onClick={() => onOpen(!open)}>{label}</button>
      {open && (
        <div role="group" aria-label={`Confirm ${label.toLowerCase()}`} className="grid gap-2 rounded-control border border-stop bg-canvas p-3">
          <p className="text-sm">{children}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${buttonClass} border-stop text-stop`} disabled={busy} onClick={onConfirm}>
              {label === "Delete" ? "Delete session" : "Confirm delete all"}
            </button>
            <button type="button" className={buttonClass} disabled={busy} onClick={() => {
              onOpen(false);
              trigger.current?.focus();
            }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
