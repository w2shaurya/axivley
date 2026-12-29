/** Hosts Axivley's assessment workbench and its loading state. */

import type { Metadata } from "next";
import { Suspense } from "react";
import { LinkedPoseWorkbench } from "@/components/assess/pose-workbench";

export const metadata: Metadata = {
  title: "Analyze a movement",
  description: "Open a local exercise video to review pose landmarks, movement curves, repetitions, and cues.",
};

/**
 * Keep the query-dependent workbench inside Suspense so the route can render a status while
 * controls load.
 */
export default function AssessPage() {
  return (
    <>
      <Suspense fallback={<p role="status" className="text-sm text-muted">Loading video controls?</p>}>
        <LinkedPoseWorkbench />
      </Suspense>
    </>
  );
}
