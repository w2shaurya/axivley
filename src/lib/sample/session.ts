import { fixture } from "@/lib/benchmark/synthetic-pose";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { startInvestigation } from "@/lib/investigation/session";

export async function loadExample(run: number, kind: "real-video" | "synthetic", signal: AbortSignal) {
  if (kind === "synthetic") return { kind, sample: loadSampleSession(run) } as const;
  try {
    const { loadRealVideo } = await import("./real-video");
    const { review, video } = await loadRealVideo(signal);
    const sample = loadSampleSession(run, review);
    if (!sample.evidence) throw new Error("Missing evidence");
    return { kind, sample, video, timestampMs: sample.evidence.timestampMs } as const;
  } catch {
    signal.throwIfAborted();
    return { kind: "fallback", sample: loadSampleSession(run) } as const;
  }
}

export function loadSampleSession(run: number, review = reviewExtraction(fixture("squat", "front"))) {
  const { result, quality, analysis, assessment } = review;
  return {
    result, quality, analysis, assessment,
    evidence: assessment.observations.find(item => item.jumpTarget)?.jumpTarget,
    investigation: startInvestigation(run, analysis, assessment, quality),
  };
}
