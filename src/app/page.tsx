import type { Metadata } from "next";
import Link from "next/link";
import { ProtocolMatrix } from "@/components/home/protocol-matrix";
import { sampleHref } from "@/lib/sample/source";

export const metadata: Metadata = {
  title: { absolute: "2D movement review | Kinema" },
  description: "Review bodyweight squats and overhead arm raises in your browser. Choose a camera view and see which measurements it supports.",
};

const workflow = [
  { title: "Capture and extract locally", detail: "Choose a movement and camera view, open your clip, and extract pose landmarks in this browser." },
  { title: "Inspect curves, reps and cues", detail: "Review the movement traces and jump to a rep or observation in the video." },
  { title: "Save summaries and compare over time", detail: "Choose Save to History to keep a summary. Compare sessions recorded with the same protocol." },
];

const cameraSetup = [
  "For a front view, face the camera squarely. For a side view, turn 90° so the camera sees your profile.",
  "Keep your full body in frame, head to feet, with room above your hands at full reach.",
  "Set the camera on a tripod or steady surface. Keep it level and still.",
  "Use even lighting and wear clothes that contrast with the background.",
  "Aim for a 10–25 s clip. Start with a brief neutral stand, with your arms down for arm raises.",
];

export default function Home() {
  return (
    <div className="space-y-10 sm:space-y-14">
      <header className="border-b border-line pb-6 sm:pb-8">
        <h1 className="max-w-3xl text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-6xl">
          Review squats and overhead arm raises
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
          Measure 2D movement in a video of bodyweight squats or overhead arm raises. Choose a front or side view and see how the movement changes from rep to rep.
        </p>
        <div className="mt-6 flex flex-col items-start gap-x-5 gap-y-1 sm:flex-row sm:items-center">
          <Link href="/assess" className="inline-flex min-h-11 items-center rounded-control bg-accent px-4 font-semibold text-accent-ink hover:bg-accent/85">
            Assess movement
          </Link>
          <div className="flex flex-wrap gap-x-5">
            <Link href={sampleHref} prefetch={false} className="inline-flex min-h-11 items-center rounded-control underline decoration-muted/55 underline-offset-4 hover:decoration-ink">
              Try sample session
            </Link>
            <Link href="/symptoms" prefetch={false} className="inline-flex min-h-11 items-center rounded-control underline decoration-muted/55 underline-offset-4 hover:decoration-ink">
              Map symptoms
            </Link>
            <Link href="/history" className="inline-flex min-h-11 items-center rounded-control underline decoration-muted/55 underline-offset-4 hover:decoration-ink">
              Review history
            </Link>
          </div>
        </div>
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-1 border-t border-line pt-4 text-sm text-muted">
          <li>Runs in your browser</li>
          <li>Videos stay on your device</li>
          <li>Educational 2D feedback</li>
        </ul>
      </header>

      <ProtocolMatrix />

      <div className="grid gap-8 md:grid-cols-2">
        <section aria-labelledby="workflow-heading">
          <h2 id="workflow-heading" className="text-2xl font-semibold tracking-tight">Review a clip</h2>
          <ol className="mt-3 list-outside list-decimal divide-y divide-line pl-6 marker:font-mono marker:text-muted">
            {workflow.map(({ title, detail }) => (
              <li key={title} className="py-3 pl-1">
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{detail}</p>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="camera-heading" className="rounded-panel border border-line bg-panel p-5 sm:p-6">
          <h2 id="camera-heading" className="text-2xl font-semibold tracking-tight">Camera setup guide</h2>
          <ul className="mt-4 list-outside list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted marker:text-caution">
            {cameraSetup.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </section>
      </div>

      <section aria-labelledby="method-heading" className="border-t border-line pt-6">
        <h2 id="method-heading" className="text-2xl font-semibold tracking-tight">How Kinema measures movement</h2>
        <div className="mt-3 max-w-3xl space-y-2 text-sm leading-relaxed text-muted">
          <p>Kinema measures distances and angles in the video’s 2D pixel plane. A Savitzky–Golay filter smooths the measurement curves. The raw traces stay available and longer gaps stay blank.</p>
          <p>Fixed rules use the available measurements to select observations and cues. Kinema withholds view-dependent results when the camera view cannot be confirmed or tracking is insufficient. The feedback describes visible motion and is for education.</p>
        </div>
      </section>
    </div>
  );
}
