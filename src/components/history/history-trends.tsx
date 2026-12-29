/** Selects a measurement unit for Axivley's saved-session trends. */

"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { buttonClass } from "@/components/assess/workbench-styles";
import type { buildLongitudinalSeries, HistoryUnit } from "@/lib/history/compare";
import { Caveats, historyPanelClass, numericClass } from "./history-ui";

const TrendChart = dynamic(() => import("./trend-chart").then((module) => module.TrendChart), {
  ssr: false,
  loading: () => <p role="status" className="text-sm text-muted">Loading chart…</p>,
});

const unitNames = { "°": "Degrees", "%": "Percent", pp: "Percentage points", ms: "Milliseconds" } as const;

/**
 * Show a chart only when at least two sessions have plottable values. Fall back to the first
 * available unit when the selected group disappears.
 */
export function HistoryTrends({ trend }: { trend: ReturnType<typeof buildLongitudinalSeries> }) {
  const [unit, setUnit] = useState<HistoryUnit>();
  const group = trend.groups.find((item) => item.unit === unit) ?? trend.groups[0];

  return (
    <section aria-labelledby="trends-title" className={historyPanelClass}>
      <h2 id="trends-title" className="text-lg font-semibold">Trends</h2>
      {trend.plottableSessionCount < 2 || !group ? (
        <p className="text-sm text-muted">Trends need measurements from at least two sessions with the same movement and camera angle.</p>
      ) : (
        <>
          <div role="group" aria-label="Trend measurement unit" className="flex flex-wrap gap-1.5">
            {trend.groups.map(({ unit }) => (
              <button key={unit} type="button" aria-pressed={group.unit === unit} onClick={() => setUnit(unit)}
                aria-label={`${unit} (${unitNames[unit].toLowerCase()})`} className={`${buttonClass} ${numericClass} aria-pressed:border-accent aria-pressed:bg-canvas aria-pressed:underline`}>
                {unit}
              </button>
            ))}
          </div>
          <Caveats items={trend.caveats} />
          {group.series.some(item => item.label.includes("knee") || item.label.includes("Hip offset")) &&
            <p className="text-sm text-muted">{group.unit === "%" ? "Front squat positions use % of neutral pelvic width."
              : "Changes from standing use percentage points (pp)."}</p>}
          <TrendChart group={group} />
        </>
      )}
    </section>
  );
}
