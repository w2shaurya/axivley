import type { Metadata } from "next";
import { SymptomMapper } from "@/components/anatomy/symptom-mapper";

export const metadata: Metadata = { title: "Symptoms", icons: { icon: "/assess/icon.png" } };

export default function SymptomsPage() {
  return (
    <>
      <header className="mb-6 border-b border-line pb-5">
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">Map symptoms</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">Choose a region to find video checks for squats and overhead arm raises.</p>
      </header>
      <SymptomMapper />
    </>
  );
}
