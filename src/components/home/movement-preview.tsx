import Link from "next/link";
import { formatTime } from "@/components/assess/analysis-view-model";
import { SampleSkeleton } from "@/components/assess/sample-skeleton";
import { findNearestPoseFrame } from "@/lib/pose/find-nearest-pose-frame";
import { loadSampleSession } from "@/lib/sample/session";
import { sampleHref } from "@/lib/sample/source";

export function MovementPreview() {
  const { result, analysis, assessment } = loadSampleSession(0);
  const observation = assessment.observations.find(item => item.id === "front_squat_knee_medial_offset");
  const evidence = observation?.jumpTarget;
  if (!evidence) return null;
  const frame = findNearestPoseFrame(result.frames, evidence.timestampMs);
  if (!frame?.detected || frame.timestampMs !== evidence.timestampMs) return null;

  return (
    <section aria-labelledby="preview-heading" className="overflow-hidden rounded-panel border border-divider bg-panel">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-5 py-4">
        <h2 id="preview-heading" className="font-semibold">Front squat</h2>
        <span className="text-sm text-muted">Synthetic example</span>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-3 px-3 py-5 sm:gap-6 sm:px-6">
        <SampleSkeleton frame={frame} width={result.clip.widthPx} height={result.clip.heightPx} variant="preview" />
        <div>
          <p className="text-sm font-medium text-accent">{analysis.completeRepCount} complete reps</p>
          <p className="mt-4 font-mono text-xs text-muted">Rep {evidence.repIndex} · {formatTime(evidence.timestampMs)}</p>
          <p className="mt-1 text-lg leading-snug font-semibold sm:text-2xl">{observation.title}</p>
        </div>
      </div>
      <Link href={sampleHref} prefetch={false} className="flex min-h-12 items-center justify-between border-t border-divider px-5 font-medium text-accent hover:bg-elevated">
        Open interactive example <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}
