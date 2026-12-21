import { fixture } from "@/lib/benchmark/synthetic-pose";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { startInvestigation } from "@/lib/investigation/session";

export function loadSampleSession(run: number) {
  const { result, quality, analysis, assessment } = reviewExtraction(fixture("squat", "front"));
  return {
    result, quality, analysis, assessment,
    investigation: startInvestigation(run, analysis, assessment, quality),
  };
}
