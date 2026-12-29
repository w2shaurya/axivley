/** Presents Axivley's squat evaluation, development results and software checks. */

import { brand } from "@/lib/brand";

const timing = [
  ["Start MAE", "549.0 ms", "185.1 ms"],
  ["Bottom MAE", "43.7 ms", "43.7 ms"],
  ["End MAE", "385.1 ms", "138.8 ms"],
  ["Mean temporal IoU", "0.6645", "0.8871"],
];

/**
 * Keep frozen results and reused development recordings in distinct disclosures with their
 * limitations and timing definitions.
 */
export function Evaluation() {
  return (
    <section>
      <h2>Testing and evaluation</h2>
      <p>
        The frozen squat test covered one person. We reused some of those recordings to improve timing
        in v8.6, so the newer results come from development.
      </p>
      <div className="mt-4 divide-y divide-line border-y border-line">
        <details>
          <summary className="cursor-pointer font-semibold text-accent">Frozen {brand.formerName} v8.5 evaluation</summary>
          <div className="pb-5">
            <p>
              The earlier {brand.name} build, then called Kinema (kinema-8.5-freeze), ran on 24 held-out
              squat recordings from 1 participant across 2 sessions. This test covered squats only.
            </p>
            <p>
              Counts matched on 22/24 attempts. All 22/22 returned counts were exact.
              The build withheld counts for 2 cropped clips, which scored as misses.
              Camera view agreed with the reference on 24/24 clips and tracking quality class on 13/24.
              Manual timestamps covered 12 recordings with 36 matched reps.
            </p>
            <p>
              A baseline that always guessed three reps also got 22/24 right because 22 clips contained
              three reps. It missed the 1-rep and 5-rep clips. On the clips where Kinema returned a count,
              the baseline got 20/22 right. The returned-count result excludes both misses and tells us
              little about other people, movements or recording conditions.
            </p>
          </div>
        </details>
        <details>
          <summary className="cursor-pointer font-semibold text-accent">{brand.name} v8.6 development results</summary>
          <div className="pb-5">
            <p className="border-l-4 border-accent pl-4 font-semibold text-ink">
              We reused the 12 timed Batch 2 recordings and 36 reps to develop and select the timing method.
              These are development results, not independent validation of v8.6.
            </p>
            <p>
              {brand.name} now checks tracking for each movement and reports position separately from change.
              After confirming a squat, the refined timing algorithm looks for where hip motion settles around the start and end.
              This refines replay timing while measurements use the original interval.
            </p>
            <table className="my-4 w-full text-left text-sm [&_th]:font-semibold [&_th]:text-ink [&_tr]:border-b [&_tr]:border-line [&_tr>*]:py-2 sm:text-base">
              <caption className="mb-2 text-left">Timing against manual labels on the same 36 reps</caption>
              <thead>
                <tr>
                  <th scope="col">Measure</th>
                  <th scope="col">v8.5</th>
                  <th scope="col">v8.6</th>
                </tr>
              </thead>
              <tbody>
                {timing.map(([measure, before, after]) => (
                  <tr key={measure}>
                    <th scope="row">{measure}</th>
                    <td className="font-mono">{before}</td>
                    <td className="font-mono text-accent">{after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>
              Mean absolute error (MAE) averages how far each timestamp is from the manual label,
              whether early or late. Temporal intersection over union (IoU) divides the time both
              intervals share by the total time covered by either. Higher values mean closer overlap.
            </p>
            <p>
              End MAE was still 277.2 ms for slower reps. Start MAE exceeded 200 ms in side views
              and in standard-tempo clips.
            </p>
          </div>
        </details>
        <details>
          <summary className="cursor-pointer font-semibold text-accent">Software testing</summary>
          <p className="pb-5">
            Unit tests check calculations and rules. Integration tests check how results reach the interface.
            Browser tests exercise navigation, replay and privacy checks. Synthetic regression cases catch
            changes in expected behavior. Biomechanical accuracy requires comparisons with real movement.
          </p>
        </details>
        <details>
          <summary className="cursor-pointer font-semibold text-accent">Limitations and future evaluation</summary>
          <div className="pb-5">
            <p>
              The sample covers one person and mostly three-rep squats. A 2D view loses depth,
              and hidden joints can change what {brand.name} reports. {brand.name} has no clinical validation
              and v8.6 still needs independent evaluation.
            </p>
            <p>
              The planned Batch 2B test would use 12 fresh primary clips with blind labels,
              covering 1–6 reps in each of the front and side views.
            </p>
          </div>
        </details>
      </div>
    </section>
  );
}
