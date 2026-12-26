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
      <Suspense fallback={<p role="status" className="text-sm text-muted">Loading video controls?</p>}>
        <LinkedPoseWorkbench />
      </Suspense>
    </>
  );
}
