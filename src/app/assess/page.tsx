import type { Metadata } from "next";
import { Suspense } from "react";
import { LinkedPoseWorkbench } from "@/components/assess/pose-workbench";

export const metadata: Metadata = {
  title: "Analyze a movement",
  description: "Open a local exercise video to review pose landmarks, movement curves, repetitions, and cues.",
};

export default function AssessPage() {
  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Analyze a movement</h1>
          <p className="mt-2 text-sm text-muted">Review movement measurements alongside your video.</p>
        </div>
        <p className="text-sm text-ink"><span className="mr-2 inline-block size-2 rounded-full bg-accent" aria-hidden="true" />Video stays in this browser.</p>
      </header>
      <Suspense fallback={<p role="status" className="text-sm text-muted">Loading local clip controls…</p>}>
        <LinkedPoseWorkbench />
      </Suspense>
    </>
  );
}
