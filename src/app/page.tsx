/** Introduces Axivley's movement reviews and links to each workspace. */

import type { Metadata } from "next";
import Link from "next/link";
import { SampleMovementPreview } from "@/components/home/movement-preview";
import { ProtocolMatrix } from "@/components/home/protocol-matrix";
import { brand } from "@/lib/brand";
import { sampleHref } from "@/lib/sample/source";

export const metadata: Metadata = {
  title: { absolute: `${brand.tagline} | ${brand.name}` },
  description: brand.description,
};

/**
 * Offer local analysis and a static example preview. Leave video and review loading to the
 * interactive route.
 */
export default function Home() {
  return (
    <div className="space-y-10 sm:space-y-14">
      <section className="grid items-center gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12 lg:py-6">
        <div>
          <h1 className="max-w-[12ch] text-[clamp(2.25rem,6vw,4.75rem)] leading-[1.04] font-semibold tracking-tight">
            {brand.tagline}
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">
            Analyze squats and overhead arm raises from a short video. Review your reps and see how your movement changes.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/assess" className="primary-action inline-flex min-h-12 items-center justify-center rounded-control px-5 font-semibold">
              Analyze a movement
            </Link>
            <Link href={sampleHref} prefetch={false} className="inline-flex min-h-12 items-center justify-center rounded-control border border-line px-5 font-semibold hover:bg-elevated">
              Try an example
            </Link>
          </div>
          <p className="mt-4 text-sm text-muted">Your video stays on your device.</p>
        </div>
        <SampleMovementPreview />
      </section>

      <ProtocolMatrix />

      <section className="flex flex-col items-start justify-between gap-4 rounded-panel bg-panel p-5 sm:flex-row sm:items-center sm:p-7">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Where do you feel discomfort?</h2>
          <p className="mt-2 text-muted">Mark a region on the body map and find relevant movement checks.</p>
        </div>
        <Link href="/symptoms" prefetch={false} className="inline-flex min-h-11 shrink-0 items-center rounded-control border border-line px-4 font-semibold hover:bg-elevated">
          Explore symptoms
        </Link>
      </section>

      <section className="flex flex-col items-start justify-between gap-4 border-t border-divider pt-6 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">How {brand.name} works</h2>
          <p className="mt-2 max-w-2xl text-muted">
            See how camera angle changes what {brand.name} can measure, how we tested squat counts and where the evidence is limited.
          </p>
        </div>
        <Link href="/methodology" className="inline-flex min-h-11 shrink-0 items-center text-accent underline underline-offset-4">
          Read the methodology
        </Link>
      </section>

      <section aria-labelledby="privacy-heading" className="border-t border-divider pt-6">
        <h2 id="privacy-heading" className="text-xl font-semibold">Privacy and scope</h2>
        <p className="mt-2 max-w-3xl text-muted">
          All video processing happens locally in your browser. The review describes movement in 2D for education only. It does not provide medical advice.
        </p>
        <Link href="/history" className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-accent">History</Link>
      </section>
    </div>
  );
}
