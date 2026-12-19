import type { Metadata } from "next";
import { PendingWorkflow } from "@/components/pending-workflow";

export const metadata: Metadata = { title: "Assess" };

export default function AssessPage() {
  return <PendingWorkflow title="Assess movement" milestone="Planned for the squat workflow milestone." />;
}
