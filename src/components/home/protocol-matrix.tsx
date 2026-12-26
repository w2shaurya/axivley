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

export function ProtocolMatrix() {
  return (
    <section aria-labelledby="protocols-heading">
      <h2 id="protocols-heading" className="text-2xl font-semibold tracking-tight">Choose a recording protocol</h2>
      <p className="mt-2 text-sm text-muted">Open Assess with your movement and camera view selected.</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {protocolKeys.map((key) => {
          const { scale, detail, withheld } = measurements[key];
          return (
            <li key={key} className="min-w-0">
              <Link
                href={protocolHref(key)}
                prefetch={false}
                aria-labelledby={`protocol-${key}`}
                className="block h-full rounded-panel border border-line bg-panel p-5 hover:border-accent sm:p-6"
              >
                <h3 id={`protocol-${key}`} className="text-lg font-semibold underline decoration-muted/55 underline-offset-4">
                  {protocols[key].label}
                </h3>
                <p className="mt-3 font-mono text-xs leading-relaxed text-ink">{scale}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted">{detail}</p>
                <p className="mt-3 border-t border-line pt-3 text-sm leading-relaxed text-muted">
                  <span className="font-medium text-ink">Withheld in this view</span> · {withheld}
                </p>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
