import type { Metadata } from "next";
import { PendingWorkflow } from "@/components/pending-workflow";

export const metadata: Metadata = { title: "Symptoms" };

export default function SymptomsPage() {
  return <PendingWorkflow title="Map symptoms" milestone="Planned for the independent anatomy mapper milestone." />;
}
