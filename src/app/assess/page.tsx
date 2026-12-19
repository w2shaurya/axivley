import type { Metadata } from "next";
import { PoseWorkbench } from "@/components/assess/pose-workbench";

export const metadata: Metadata = { title: "Assess" };

export default function AssessPage() {
  return <PoseWorkbench />;
}
