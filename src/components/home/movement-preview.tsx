/** Presents Axivley's static front squat example on the homepage. */

import Link from "next/link";
import type { ReactNode } from "react";
import { formatTime } from "@/components/assess/analysis-view-model";
import Image from "next/image";
import { preview } from "@/lib/sample/preview";
import { sampleHref } from "@/lib/sample/source";

/**
 * Pair the face-blurred poster with the precomputed evidence caption and a link to the interactive
 * review.
 */
export function SampleMovementPreview() {

  return (
    <MovementPreview title="Front squat" label="Face-blurred video" href={sampleHref}
      count={preview.count} rep={preview.repIndex} timestampMs={preview.timestampMs}
      observation={preview.title} reference="Hip and ankle midpoints">
      <Image src="/examples/front-squat/v1/preview.webp" width={360} height={640} unoptimized
        className="w-full rounded-control" alt="Front squat at the marked frame, with the face blurred" />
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
          <p className="mt-4 font-mono text-xs text-muted">Rep {rep} · {formatTime(timestampMs, 1)}</p>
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
