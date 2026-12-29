/** Plots Axivley's movement traces and connects chart selections to video replay. */

"use client";

import type { FrontSquatReview } from "@/lib/assessment/types";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, XAxis, YAxis, ZIndexLayer, usePlotArea,
} from "recharts";
import type { Rep } from "@/lib/biomechanics/types";
import { chartEvents, formatTime, nearestChartRow, type ChartGroup, type ChartRow, type ReviewInterval } from "./analysis-view-model";
import { metricDisplay } from "./measurement-display";
import { initialPlaybackTime, type ReplayClock } from "./replay-clock";
import { buttonClass } from "./workbench-styles";

const traceColors = ["var(--kinema-overlay)", "var(--kinema-accent)", "var(--kinema-caution)", "var(--kinema-trace-slate)"];
const patterns = [undefined, "9 4", "2 4", "10 3 2 3"];
const axisText = { fill: "var(--kinema-muted)", fontSize: 11, fontFamily: "var(--kinema-font-mono)" };
const height = 244;

type ChartProps = {
  front?: FrontSquatReview;
  groups: ChartGroup[];
  reps: Rep[];
  highlights: ReviewInterval[];
  durationMs: number;
  turningPoint: string;
  clock: ReplayClock;
  onJump: (timestampMs: number) => void;
};

/** Subscribe to the shared clock so the cursor follows playback in clip milliseconds. */
function PlaybackCursor({ clock }: { clock: ReplayClock }) {
  const timestampMs = useSyncExternalStore(clock.subscribe, clock.read, initialPlaybackTime);
  return <ReferenceLine className="kinema-playback-cursor" x={timestampMs} stroke="var(--kinema-ink)" strokeWidth={1.5} />;
}

/**
 * Map a click within the plot to the nearest recorded sample using the clip duration in
 * milliseconds.
 */
function PlotJump({ rows, durationMs, onJump }: { rows: ChartRow[]; durationMs: number; onJump: ChartProps["onJump"] }) {
  const plot = usePlotArea();
  if (!plot) return null;
  return (
    <ZIndexLayer zIndex={1000}>
      <rect {...plot} aria-hidden="true" fill="transparent" className="cursor-crosshair" onClick={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (bounds.width <= 0) return;
        const target = ((event.clientX - bounds.left) / bounds.width) * durationMs;
        const row = nearestChartRow(rows, target);
        if (row) onJump(row.timestampMs);
      }} />
    </ZIndexLayer>
  );
}

/**
 * Wait for a measurable width before plotting. Preserve gaps and distinguish review markers from
 * rep turning points.
 */
function ChartPlot({ front, selected, showRaw, reps, highlights, durationMs, clock, onJump }:
  Omit<ChartProps, "groups" | "turningPoint"> & { selected: ChartGroup; showRaw: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={host} className="min-w-0 rounded-control border border-line bg-canvas px-1" style={{ minHeight: height + 2 }}>
      {width > 0 ? (
        <LineChart width={width} height={height} data={selected.rows} accessibilityLayer={false}
          margin={{ top: 16, right: 26, bottom: 8, left: 0 }}>
          <CartesianGrid stroke="var(--kinema-divider)" vertical={false} />
          <XAxis dataKey="timestampMs" type="number" domain={[0, durationMs]} allowDataOverflow tickCount={5}
            tick={axisText} tickFormatter={(ms: number) => formatTime(ms, 1)} />
          <YAxis unit={selected.unit === "pp" ? " pp" : selected.unit} tick={axisText} width={54} />
          {highlights.map(({ seriesId, frameIndex, startMs, endMs }) => startMs === endMs
            ? <ReferenceLine key={`${seriesId}-${frameIndex}`} x={startMs} stroke="var(--kinema-trace-slate)" strokeDasharray="2 3" />
            : <ReferenceArea key={`${seriesId}-${frameIndex}`} x1={startMs} x2={endMs} fill="var(--kinema-trace-slate)" fillOpacity={0.14} />)}
          {front && chartEvents(front, selected.unit).map(event =>
            <ReferenceLine key={event.label} x={event.timestampMs} stroke="var(--kinema-accent)" strokeDasharray="3 2" />)}
          {reps.map((rep) => (
            <ReferenceLine key={rep.repIndex} x={rep.peakOrBottomMs} stroke="var(--kinema-caution)" strokeDasharray="4 4" />
          ))}
          {selected.series.map((trace, index) => (
            <Line key={trace.id} dataKey={`${trace.id}-smoothed`} name={trace.label} type="linear"
              stroke={traceColors[index]} strokeDasharray={patterns[index]} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
          ))}
          {showRaw ? selected.series.map((trace, index) => (
            <Line key={`${trace.id}-raw`} dataKey={`${trace.id}-raw`} name={`${trace.label} (raw)`} type="linear"
              stroke={traceColors[index]} strokeOpacity={0.55} strokeDasharray={patterns[index]} dot={false}
              connectNulls={false} isAnimationActive={false} />
          )) : null}
          <PlaybackCursor clock={clock} />
          <PlotJump rows={selected.rows} durationMs={durationMs} onJump={onJump} />
        </LineChart>
      ) : null}
    </div>
  );
}

/**
 * Let keyboard users inspect a sample without seeking. A clock change restores the nearest
 * playback sample and the jump button seeks to the selected time.
 */
function SampleJump({ group, showRaw, onJump, clock }: Pick<ChartProps, "clock" | "onJump"> & {
  group: ChartGroup;
  showRaw: boolean;
}) {
  const timestamp = useSyncExternalStore(clock.subscribe, clock.read, initialPlaybackTime);
  const [selection, setSelection] = useState<{ timestamp: number; index: number }>();
  const row = selection?.timestamp === timestamp ? group.rows[selection.index] : nearestChartRow(group.rows, timestamp);
  const index = group.rows.indexOf(row);
  const exact = (value: number | null) => value === null ? "Unavailable" : `${value}${group.unit === "pp" ? " pp" : group.unit}`;
  const readout = group.series.map(({ id, label }) => {
    const smoothed = `${label} ${metricDisplay(id, row[`${id}-smoothed`], group.unit)}`;
    return showRaw ? `${smoothed}, raw ${metricDisplay(id, row[`${id}-raw`], group.unit)}` : smoothed;
  }).join(", ");
  return (
    <div className="grid min-w-0 gap-3">
      <div role="group" aria-label="Chart sample values" className="grid gap-1 rounded-control bg-canvas p-3 text-xs">
        <p className="font-mono tabular-nums">{formatTime(row.timestampMs)} ({row.timestampMs} ms)</p>
        <dl className="grid gap-2 sm:grid-cols-2">
          {group.series.map(({ id, label }) => (
            <div key={id} className="min-w-0">
              <dt className="text-muted">{label}</dt>
              <dd className="wrap-anywhere font-mono tabular-nums">
                {metricDisplay(id, row[`${id}-smoothed`], group.unit)}
                {showRaw && ` · Raw ${exact(row[`${id}-raw`])}`}
              </dd>
            </div>
          ))}
        </dl>
        <details>
          <summary className="cursor-pointer">Exact smoothed values</summary>
          {group.series.map(({ id, label }) => <p key={id} className="wrap-anywhere font-mono">
            {label} · {exact(row[`${id}-smoothed`])}
          </p>)}
        </details>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-32 flex-1 gap-1 text-xs text-muted">
          Chart sample <span className="font-mono text-ink tabular-nums">{formatTime(row.timestampMs)}</span>
          <input type="range" min={0} max={Math.max(1, group.rows.length - 1)} value={index} disabled={group.rows.length < 2}
            aria-label="Chart sample" aria-valuetext={`${formatTime(row.timestampMs)}, ${readout}`}
            onChange={(event) => setSelection({ timestamp, index: event.currentTarget.valueAsNumber })}
            className="w-full accent-accent focus-visible:outline-2 focus-visible:outline-accent" />
        </label>
        <button type="button" className={buttonClass} onClick={() => onJump(row.timestampMs)}>Jump to sample</button>
      </div>
    </div>
  );
}

/**
 * Accept nonempty unit groups and one replay clock. Switch axes without mixing units and expose
 * raw samples alongside filtered readings.
 */
export function AnalysisChart({ groups, turningPoint, onJump, ...plot }: ChartProps) {
  const [unit, setUnit] = useState(groups[0].unit);
  const [showRaw, setShowRaw] = useState(false);
  const group = groups.find((item) => item.unit === unit) ?? groups[0];
  const seriesById = new Map(group.series.map((trace) => [trace.id, trace.label]));
  const visibleHighlights = plot.highlights.filter((highlight) => seriesById.has(highlight.seriesId));

  return (
    <section aria-labelledby="chart-title" className="grid min-w-0 gap-3 rounded-panel border border-line bg-panel p-4 sm:p-5">
      <h2 id="chart-title" className="text-lg font-semibold">Movement over time</h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Chart measurement unit" className="flex flex-wrap gap-1.5">
          {groups.map((item) => (
            <button key={item.unit} type="button" aria-pressed={group.unit === item.unit} onClick={() => setUnit(item.unit)}
              className={`${buttonClass} text-xs aria-pressed:border-accent aria-pressed:bg-canvas aria-pressed:underline`}>
              {item.label}
            </button>
          ))}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={showRaw} onChange={(event) => setShowRaw(event.currentTarget.checked)}
            className="accent-accent focus-visible:outline-2 focus-visible:outline-accent" />
          Show raw trace
        </label>
      </div>
      <ul aria-label="Chart legend" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {group.series.map((trace, index) => (
          <li key={trace.id} className="flex items-center gap-1.5">
            <svg aria-hidden="true" width="28" height="8">
              <line x1="0" x2="28" y1="4" y2="4" strokeWidth="2" stroke={traceColors[index]} strokeDasharray={patterns[index]} />
            </svg>
            {trace.label}
          </li>
        ))}
        {plot.reps.length > 0 ? <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="w-4 border-t border-dashed border-caution" />Rep {turningPoint.toLowerCase()}
        </li> : null}
      </ul>
      {plot.front && <p className="text-xs text-muted">{group.unit === "%"
        ? "Hip drop uses standing hip-to-ankle span. Knee and hip offsets use neutral pelvic width."
        : "Change from standing in percentage points. Positive means farther inward for the knee and farther left for the hips."}</p>}
      <ChartPlot {...plot} selected={group} highlights={visibleHighlights} showRaw={showRaw} onJump={onJump} />
      <SampleJump clock={plot.clock} key={group.unit} group={group} showRaw={showRaw} onJump={onJump} />
      {plot.front && chartEvents(plot.front, group.unit).map(event =>
        <button key={event.label} className={buttonClass} onClick={() => onJump(event.timestampMs)}>
          {event.label} · Rep {event.repIndex} at {formatTime(event.timestampMs)}
        </button>)}
      {visibleHighlights.length > 0 ? (
        <details className="border-t border-line pt-2 text-sm">
          <summary className="cursor-pointer rounded-control py-1 focus-visible:outline-2 focus-visible:outline-accent">Review highlights ({visibleHighlights.length})</summary>
          <ul className="mt-2 grid gap-2">
            {visibleHighlights.map(({ seriesId, frameIndex, startMs, endMs }) => {
              const time = startMs === endMs ? formatTime(startMs) : `${formatTime(startMs)} to ${formatTime(endMs)}`;
              return (
                <li key={`${seriesId}-${frameIndex}`}>
                  <button type="button" className={`${buttonClass} flex-wrap gap-x-2 text-left`} onClick={() => onJump(startMs)}
                    aria-label={`Jump to review highlight for ${seriesById.get(seriesId)} ${time}`}>
                    {seriesById.get(seriesId)} <span className="font-mono text-xs tabular-nums">{time}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
