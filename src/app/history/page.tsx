/** Introduces Axivley's browser-local History and its saved-session controls. */

import type { Metadata } from "next";
import { HistoryWorkspace } from "@/components/history/history-workspace";

export const metadata: Metadata = {
  title: "History",
  description: "Review, export, or delete summaries saved in this browser and compare sessions with the same movement and camera angle.",
};

/** Explain the storage scope before the workspace reads saved summaries in the browser. */
export default function HistoryPage() {
  return (
    <>
      <header className="mb-6 border-b border-line pb-5">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">History</h1>
        <p className="mt-2 text-sm text-muted">Saved in this browser only. Videos are never stored.</p>
      </header>
      <HistoryWorkspace />
    </>
  );
}
