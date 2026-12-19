import type { Metadata } from "next";
import { PendingWorkflow } from "@/components/pending-workflow";

export const metadata: Metadata = { title: "History" };

export default function HistoryPage() {
  return <PendingWorkflow title="Review history" milestone="Planned for the local history and benchmark milestone." />;
}
