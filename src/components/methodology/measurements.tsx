/** Explains Axivley's supported measurements and review thresholds by camera view. */

import { defaultAssessmentRules as rules } from "@/lib/assessment/config";
import { defaultConfig as config } from "@/lib/biomechanics/config";
import { trackingThresholds as tracking } from "@/lib/pose/quality";
import { protocolKeys, protocols, type ProtocolKey } from "@/lib/pose/protocols";

const capabilities = {
  "squat-front": ["Hip drop, knee and hip offsets and changes from standing", "Knee bend"],
  "squat-side": ["Hip drop, depth variation, knee bend and trunk lean on the tracked side", "Left–right comparisons"],
  "raise-front": ["Both arms’ elevation and peak timing, including differences between arms", "Signed change in trunk lean"],
  "raise-side": ["Tracked arm elevation and change in trunk lean", "Far arm and side-to-side comparisons"],
} satisfies Record<ProtocolKey, [string, string]>;

/** Show each protocol as a table row with its available and unavailable measurements. */
export function Measurements() {
  return (
    <section>
      <h2>What each view measures</h2>
      <p>Face the camera for a front view. Turn sideways for a profile view.</p>
      <table className="mt-4 w-full table-fixed text-left text-sm [&_th]:font-semibold [&_th]:text-ink [&_tr]:border-b [&_tr]:border-line [&_tr>*]:py-3 [&_tr>*]:pr-2 [&_tr>*]:align-top sm:text-base">
        <thead>
          <tr>
            <th scope="col" className="w-[29%]">Movement</th>
            <th scope="col" className="w-[40%]">Available</th>
            <th scope="col">Unavailable</th>
          </tr>
        </thead>
        <tbody>
          {protocolKeys.map(key => {
            const { movement, requestedView } = protocols[key];
            const [available, unavailable] = capabilities[key];
            return (
              <tr key={key}>
                <th scope="row">
                  {movement === "squat" ? "Squat" : "Overhead arm raise"}
                  <span className="block font-normal capitalize text-accent">{requestedView} view</span>
                </th>
                <td>{available}</td>
                <td>{unavailable}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3">
        Hip drop uses a percentage of the standing hip-to-ankle span. Angles use degrees and peak timing uses milliseconds.
      </p>
    </section>
  );
}

/**
 * Read tracking and review limits from the active configuration so the methodology reflects the
 * app's rules.
 */
export function Thresholds() {
  return (
    <details className="mt-4 rounded-control border border-line bg-panel px-4">
      <summary className="cursor-pointer font-semibold text-accent">Tracking and review thresholds</summary>
      <div className="pb-4">
        <p>
          A visible point must be in frame with a visibility score of at least {config.minVisibility}.
          Pose detection below {tracking.coverageMinimum * 100}% of samples or a gap of at least {tracking.longGapMs} ms
          blocks analysis. Coverage below {tracking.coverageCaution * 100}% or a gap of at least {tracking.cautionGapMs} ms
          triggers caution. Squat tracking also checks whether the required joints meet those caution limits together
          and whether each joint’s mean visibility reaches {config.minVisibility}.
        </p>
        <p>
          The primary trace needs {config.minTraceCoverage * 100}% coverage. Observations require at least
          {" "}{rules.minimumCompleteReps} complete rep. The following review thresholds describe the recording.
        </p>
        <p>
          <strong className="text-ink">Front squat.</strong> Review knee positions more than {rules.medialKneeOffsetPct}%
          inward or hip offsets beyond {rules.lateralHipOffsetPct}% in either direction, relative to standing hip width.
          Knee peaks use frames with at least {config.kneeOffsetMinHipDropPct}% hip drop.
        </p>
        <p>
          <strong className="text-ink">Side squat.</strong> Median peak knee bend is shallow below {rules.moderateKneeFlexionDeg}°,
          moderate up to but excluding {rules.deepKneeFlexionDeg}° and deep from that angle onward.
          Review median peak forward lean above {rules.forwardSquatLeanDeg}° or a depth range above {rules.depthRangePp} pp
          across at least {rules.minimumDepthReps} complete depths.
        </p>
        <p>
          <strong className="text-ink">Arm raise.</strong> Front comparisons require both wrists visible throughout
          a qualifying rep. Review peak differences over {rules.armElevationDifferenceDeg}° or {rules.armTimingOffsetMs} ms.
          From the side, review trunk change over {rules.armTrunkChangeDeg}° in either direction at peak reach.
        </p>
      </div>
    </details>
  );
}
