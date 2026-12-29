/** Provides Axivley's camera and framing guidance before analysis. */

import { protocols, type ProtocolKey } from "@/lib/pose/protocols";

const framing = {
  "squat-front": "Keep both hips, knees and ankles visible throughout the squat.",
  "squat-side": "Keep your near shoulder, hip, knee and ankle visible throughout the squat.",
  "raise-front": "Keep your face, both shoulders, elbows and wrists visible. Turn off mirroring.",
  "raise-side": "Keep your near shoulder, elbow, wrist and hip visible, even at full reach.",
} satisfies Record<ProtocolKey, string>;

/**
 * Tailor the instructions to the chosen movement and view while retaining the common recording
 * steps.
 */
export function RecordingChecklist({ protocolKey }: { protocolKey: ProtocolKey }) {
  const { movement, requestedView } = protocols[protocolKey];
  return (
    <section aria-labelledby="recording-title" className="rounded-panel border border-divider bg-panel p-5">
      <h2 id="recording-title" className="text-lg font-semibold">Recording checklist</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted marker:text-accent">
        <li>Keep the camera level and still. {requestedView === "front"
          ? "Face it squarely." : "Turn 90° so it sees your profile."}</li>
        <li>Frame your whole body from head to feet. {framing[protocolKey]}</li>
        <li>Use even lighting and wear clothes that contrast with the background.</li>
        <li>Record 10–25 seconds. Start by standing still for a moment.</li>
        <li>{movement === "squat"
          ? "Squat and stand back up for each rep."
          : requestedView === "front"
            ? "Start with your arms down. Raise both arms out to the sides and overhead, then lower them."
            : "Start with your arms down. Raise your arms forward and overhead, then lower them."}</li>
      </ul>
    </section>
  );
}
