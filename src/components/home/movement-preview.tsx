import Link from "next/link";
import type { ReactNode } from "react";
import { formatTime } from "@/components/assess/analysis-view-model";
import { SampleSkeleton } from "@/components/assess/sample-skeleton";
import { findNearestPoseFrame } from "@/lib/pose/find-nearest-pose-frame";
import { loadSampleSession } from "@/lib/sample/session";
import { sampleHref } from "@/lib/sample/source";

export function SampleMovementPreview() {
  const { result, analysis, assessment } = loadSampleSession(0);
  const observation = assessment.observations.find(item => item.id === "front_squat_knee_medial_offset");
  const evidence = observation?.jumpTarget;
  if (!evidence || analysis.completeRepCount === null) return null;
  const frame = findNearestPoseFrame(result.frames, evidence.timestampMs);
  if (!frame?.detected || frame.timestampMs !== evidence.timestampMs) return null;
  const knees = assessment.frontSquat?.knees;
  const side = (["right", "left"] as const).find(key => knees?.[key].trigger?.timestampMs === evidence.timestampMs);

  return (
    <MovementPreview title="Front squat" label="Synthetic example" href={sampleHref}
      count={analysis.completeRepCount} rep={evidence.repIndex} timestampMs={frame.timestampMs}
      observation={observation.title} reference={side && `${side === "right" ? "Right" : "Left"} knee and ankle`}>
      <SampleSkeleton frame={frame} width={result.clip.widthPx} height={result.clip.heightPx} variant="preview" kneeSide={side} />
    </MovementPreview>
  );
}

function MovementPreview({ title, label, href, count, rep, timestampMs, observation, reference, children }: {
  title: string; label: string; href: string; count: number; rep?: number; timestampMs: number;
  observation: string; reference?: string; children: ReactNode;
}) {
  return (
    <section aria-labelledby="preview-heading" className="overflow-hidden rounded-panel border border-divider bg-panel">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-divider px-5 py-4">
        <h2 id="preview-heading" className="font-semibold">{title}</h2>
        <span className="text-sm text-muted">{label}</span>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-3 px-3 py-5 sm:gap-6 sm:px-6">
        {children}
        <div>
          <p className="text-xl font-semibold text-accent sm:text-2xl">{count} complete reps</p>
          <p className="mt-4 font-mono text-xs text-muted">Rep {rep} · {formatTime(timestampMs)}</p>
          <p className="mt-1 text-lg leading-snug font-semibold sm:text-2xl">{observation}</p>
          {reference && <p className="mt-2 text-sm text-muted">{reference}</p>}
        </div>
      </div>
      <Link href={href} prefetch={false} className="flex min-h-12 items-center justify-between border-t border-divider px-5 font-medium text-accent hover:bg-elevated">
        Open interactive example <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}
