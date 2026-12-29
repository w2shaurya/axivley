/** Introduces Axivley's region-based symptom workspace. */

import type { Metadata } from "next";
import { SymptomMapper } from "@/components/anatomy/symptom-mapper";

export const metadata: Metadata = {
  title: "Explore symptoms",
  description: "Explore an anatomy map and find video checks for squats and overhead arm raises by body region.",
};

/** Provide the page heading and explain how to start a regional intake or find a video check. */
export default function SymptomsPage() {
  return (
    <>
      <header className="mb-6 border-b border-line pb-5">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Explore symptoms</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">Choose a region to record what you feel or find video checks for squats and overhead arm raises.</p>
      </header>
      <SymptomMapper />
    </>
  );
}
