/**
 * Links Axivley's four recording protocols to assessment and explains camera setup and measurement
 * limits.
 */

import Link from "next/link";
import { protocolHref, protocolKeys, protocols, type ProtocolKey } from "@/lib/pose/protocols";

const measurements = {
  "squat-front": {
    scale: "Hip drop · % of standing hip-to-ankle span",
    detail: "Knee and hip positions use % of neutral pelvic width. Changes from standing use percentage points (pp). Positive means inward for the knee and toward your left for the hips.",
    withheld: "Knee flexion.",
  },
  "squat-side": {
    scale: "Knee flexion and trunk inclination · °",
    detail: "A straight knee and an upright trunk each start at 0°. Forward lean is positive. Hip drop is a percentage of standing hip-to-ankle span. Depth variability is in percentage points.",
    withheld: "Left–right comparisons.",
  },
  "raise-front": {
    scale: "Arm elevation (°) · Peak timing (ms)",
    detail: "Both arms are measured from 0° at your sides to 180° overhead. Peak angle and time differences use left minus right. A positive time difference means your left arm peaked later.",
    withheld: "Elevation in the side plane and signed trunk change.",
  },
  "raise-side": {
    scale: "Upper-arm elevation and trunk change · °",
    detail: "The tracked arm is measured from 0° at your side to 180° overhead. Trunk inclination is measured relative to neutral, with forward change positive.",
    withheld: "Far-arm measurements and comparisons.",
  },
} satisfies Record<ProtocolKey, { scale: string; detail: string; withheld: string }>;

const views = {
  "squat-front": {
    detail: "See how far your hips drop and where your knees and hips move relative to your ankles.",
    limit: "Use a side view to measure knee bend.",
  },
  "squat-side": {
    detail: "Review knee bend, forward lean and how consistent your squat depth is across reps.",
    limit: "Use a front view to compare your knees.",
  },
  "raise-front": {
    detail: "Compare how high each arm rises and when each reaches its highest point.",
    limit: "Use a side view to see changes in trunk lean.",
  },
  "raise-side": {
    detail: "See how high the arm nearest the camera rises and how your trunk leans at peak reach.",
    limit: "Use a front view to compare both arms.",
  },
} satisfies Record<ProtocolKey, { detail: string; limit: string }>;

const cameraSetup = [
  "For a front view, face the camera squarely. For a side view, turn 90° so the camera sees your profile.",
  "Keep your full body in frame, head to feet, with room above your hands at full reach.",
  "Set the camera on a tripod or steady surface. Keep it level and still.",
  "Use even lighting and wear clothes that contrast with the background.",
  "Aim for a 10–25 s clip. Start with a brief neutral stand, with your arms down for arm raises.",
];

/**
 * Use the protocol catalog to build direct assessment links and keep each view's units and
 * exclusions together.
 */
export function ProtocolMatrix() {
  return (
    <section aria-labelledby="protocols-heading">
      <h2 id="protocols-heading" className="text-3xl font-semibold tracking-tight">Movements and camera angles</h2>
      <p className="mt-2 text-muted">Choose the movement and view that match your video.</p>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2">
        {protocolKeys.map(key => (
          <li key={key}>
            <Link href={protocolHref(key)} prefetch={false}
              className="block h-full rounded-panel border border-line bg-panel p-5 hover:border-accent hover:bg-elevated">
              <h3 className="flex items-center justify-between gap-2 text-lg font-semibold">
                {protocols[key].label} <span aria-hidden="true" className="text-accent">→</span>
              </h3>
              <p className="mt-2 text-muted">{views[key].detail}</p>
              <p className="mt-2 text-sm text-muted">{views[key].limit}</p>
            </Link>
          </li>
        ))}
      </ul>
      <section aria-labelledby="camera-heading" className="mt-4">
        <details>
          <summary id="camera-heading" className="cursor-pointer font-medium text-accent">Camera setup guide</summary>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-muted">
            {cameraSetup.map(item => <li key={item}>{item}</li>)}
          </ul>
        </details>
      </section>
      <details>
        <summary className="cursor-pointer font-medium text-accent">Measurement units and limits</summary>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          {protocolKeys.map(key => (
            <div key={key}>
              <dt className="font-semibold">{protocols[key].label}</dt>
              <dd className="mt-1 text-muted">
                <p>{measurements[key].scale}</p>
                <p>{measurements[key].detail}</p>
                <p>Withheld in this view · {measurements[key].withheld}</p>
              </dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
