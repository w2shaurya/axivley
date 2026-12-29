/** Explains Axivley's measurement pipeline, evaluation limits, privacy and sources. */

import type { Metadata } from "next";
import { brand } from "@/lib/brand";
import { Measurements, Thresholds } from "@/components/methodology/measurements";
import { Evaluation } from "@/components/methodology/evaluation";

const title = `How ${brand.name} works`;
export const metadata: Metadata = {
  title,
  description: `See how ${brand.name} measures movement from video, when it withholds observations and what the squat tests showed.`,
};

const steps = [
  "Select a local video",
  "Estimate body landmarks with MediaPipe",
  "Check camera angle and visibility",
  "Process and smooth measurements",
  "Identify repetitions",
  "Calculate movement-specific measurements",
  "Generate observations and sync replay",
];

const references = [
  ["Axivley source code", brand.repositoryUrl],
  ["Measurement methodology", brand.docs.methodology],
  ["Assessment rules", brand.docs.assessmentRules],
  ["Validation and limitations", brand.docs.validation],
  ["Frozen v8.5 Batch 2 results", brand.docs.batch2Results],
  ["Benchmark protocol", brand.docs.benchmarkProtocol],
  ["Earlier squat research", brand.researchUrl],
] as const;

/**
 * Present the method and supporting references in reading order, with separate sections for
 * measurements, thresholds and evaluation.
 */
export default function MethodologyPage() {
  return (
    <article className="mx-auto max-w-4xl space-y-9 leading-relaxed text-muted [&_h2]:mb-3 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-ink [&_p+p]:mt-3">
      <header>
        <h1 className="text-4xl font-semibold tracking-tight text-ink max-sm:-mr-[13px] sm:text-5xl">{title}</h1>
        <p className="mt-4 max-w-2xl text-lg">
          {brand.name} measures what the camera sees in 2D. A front view can show a knee moving sideways.
          A side view can show how far it bends.
        </p>
      </header>

      <section>
        <h2>Why {brand.name} exists</h2>
        <p>
          Earlier smartphone squat research asked whether measurements were valid, repeatable and robust
          to changes in camera placement, visibility and how movement was defined. Those questions shaped {brand.name}.
          The research used a separate dataset and did not independently validate {brand.name} or its current rules.
        </p>
        <a href={brand.researchUrl} className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">
          Explore the earlier squat research
        </a>
      </section>

      <section>
        <h2>From video to observation</h2>
        <ol className="grid gap-2 sm:grid-cols-2">
          {steps.map((step, index) => (
            <li key={step} className="flex items-center gap-3 rounded-control border border-line bg-panel p-3 text-ink last:sm:col-span-2">
              <span className="font-mono text-accent">{index + 1}.</span> {step}
            </li>
          ))}
        </ol>
        <p className="mt-4">
          MediaPipe Pose is a pretrained model that estimates points such as your hips and knees.
          Axivley uses its own code to measure movement, count reps and apply review rules.
          Select an observation to revisit its evidence in the video.
        </p>
      </section>

      <Measurements />

      <section>
        <h2>Position and movement</h2>
        <p>
          In a front view, knee position tells you where the knee sits relative to the ankle.
          Axivley expresses this distance as a percentage of your standing hip width.
          Subtract the standing position to see how the offset changed.
        </p>
        <figure className="my-4 rounded-panel border border-line bg-panel p-4 sm:p-6">
          <figcaption className="font-semibold text-ink">Illustrative example · One knee</figcaption>
          <dl className="my-3 grid gap-3 sm:grid-cols-3">
            {[
              ["Standing", "18% inward"],
              ["During the squat", "12% inward"],
              ["Change from standing", "-6 pp"],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="font-mono text-xl text-accent">{value}</dd>
              </div>
            ))}
          </dl>
          <p>The knee stays inside the ankle. Its position moved outward by 6 percentage points (pp) from standing.</p>
        </figure>
        <p>
          Hip position compares the midpoint of your hips with the midpoint of your ankles.
          Hip excursion tracks how that offset changes from standing. Moving your feet can change both readings.
        </p>
      </section>

      <section>
        <h2>When {brand.name} can report a result</h2>
        <p>
          Each movement needs different visible points. A side squat uses the shoulder, hip, knee and ankle
          on the tracked side. Hidden wrists or elbows can still leave enough information for that review.
        </p>
        <p>
          If the view is uncertain, a clear hip and ankle trace may still support squat counts and timing.
          Axivley withholds technique observations in that case. If tracking fails, {brand.name} reports “Unable to assess.”
          A missing measurement stays unavailable because zero would mean a measured value.
        </p>
        <Thresholds />
      </section>

      <Evaluation />

      <section>
        <h2>Privacy and storage</h2>
        <p>
          Your browser processes video locally. {brand.name} sends no video to a server.
          Your browser still requests the site and its resources, including the pose model.
        </p>
        <p>
          History saves a session only when you choose to save it. Browser localStorage holds numeric and text
          summaries including the file name, rep timing, measurements, observations and any note.
          You can review or delete individual sessions or clear all saved sessions in History.
        </p>
        <p>
          History JSON contains those saved summaries. Export Timestamped JSON separately downloads
          frame times, pose landmarks, clip details, model information and tracking quality.
          Both exports omit video. Downloaded files remain on your device until you delete them.
        </p>
        <p>Symptom intake stays in memory. Clear the form or reload the page to discard it.</p>
      </section>

      <section>
        <h2>Source code and attribution</h2>
        <p>
          {brand.name}’s measurement and assessment code runs in a web app built with Next.js and React.
          Google’s MediaPipe Pose supplies the landmark estimates. Development included AI assistance.
        </p>
        <ul className="mt-4 grid gap-x-6 sm:grid-cols-2">
          {references.map(([label, href]) => (
            <li key={href}>
              <a href={href} className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}
