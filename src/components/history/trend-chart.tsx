/** Plots Axivley's saved measurements over time for a single unit. */

"use client";

import { useEffect, useRef, useState } from "react";
import { CartesianGrid, Line, LineChart, Tooltip, XAxis, YAxis } from "recharts";
import type { TrendGroup } from "@/lib/history/compare";
import { formatChartDate, formatSavedTime, formatValue } from "./history-ui";

const height = 244;
const colors = ["var(--kinema-accent)", "var(--kinema-caution)", "var(--kinema-overlay)", "var(--kinema-trace-slate)"];
const dashes = [undefined, "5 3", "2 3", "8 4"];
const axisText = { fill: "var(--kinema-muted)", fontSize: 10, fontFamily: "var(--kinema-font-mono)" };
const tickTime = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" });

/**
 * Use a nonempty chronological group and wait for a positive container width. Preserve missing
 * values as gaps and distinguish repeated labels by convention.
 */
export function TrendChart({ group }: { group: TrendGroup }) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  const first = group.rows[0].savedAtMs;
  const last = group.rows[group.rows.length - 1].savedAtMs;
  const sameDay = formatChartDate(first) === formatChartDate(last);
  const sampleEvery = Math.max(1, Math.ceil(group.rows.length / 3));
  const tickTimes = [...new Set(group.rows.filter((_, index) => index % sampleEvery === 0).map(({ savedAtMs }) => savedAtMs).concat(last))];

  return <>
    <ul aria-label="Trend chart legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
      {group.series.map(({ key, label, convention }, index) => <li key={key} className="flex min-w-0 items-center gap-1.5">
        <svg aria-hidden="true" width="18" height="8" className="shrink-0">
          <line x1="0" x2="18" y1="4" y2="4" stroke={colors[index % colors.length]} strokeWidth="2" strokeDasharray={dashes[index % dashes.length]} />
        </svg>
        <span className="wrap-anywhere">{label}
          {group.series.some((other) => other.key !== key && other.label === label) && ` (${convention})`}
        </span>
      </li>)}
    </ul>
    <div ref={host} className="min-w-0 rounded-control border border-line bg-canvas px-1" style={{ minHeight: height + 2 }}>
      {width > 0 && (
        <LineChart width={width} height={height} data={group.rows} title={`Saved measurements in ${group.unit}`}
          margin={{ top: 14, right: 42, bottom: 5, left: 2 }}>
          <CartesianGrid stroke="var(--kinema-divider)" vertical={false} />
          <XAxis dataKey="savedAtMs" type="number" scale="time" domain={[first, last]} ticks={tickTimes} tick={axisText}
            tickFormatter={(value: number) => sameDay ? tickTime.format(value) : formatChartDate(value)} />
          <YAxis unit={group.unit === "pp" ? " pp" : group.unit} tick={axisText} width={52} />
          {group.series.map(({ key, label }, index) => (
            <Line key={key} dataKey={`values.${key}`} name={label} type="linear" stroke={colors[index % colors.length]}
              strokeDasharray={dashes[index % dashes.length]} strokeWidth={2} dot={{ r: 2.5 }} connectNulls={false} isAnimationActive={false} />
          ))}
          <Tooltip isAnimationActive={false}
            labelFormatter={(value) => typeof value === "number" ? formatSavedTime(value) : ""}
            formatter={(value) => formatValue(typeof value === "number" ? value : null, group.unit)}
            contentStyle={{ background: "var(--kinema-panel)", borderColor: "var(--kinema-muted)", fontSize: 12,
              fontFamily: "var(--kinema-font-mono)", maxWidth: 216, whiteSpace: "normal" }} />
        </LineChart>
      )}
    </div>
  </>;
}
