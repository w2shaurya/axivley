/** Renders Axivley's front and back anatomy diagrams as selectable regions. */

import type { KeyboardEvent } from "react";
import type { AnatomyRegion, AnatomyView, RegionId } from "@/lib/anatomy/regions";
import styles from "./body-map.module.css";

const zoneCenters = {
  "anterior-knee": [[111, 285], [169, 285]],
  "lateral-hip": [[89, 193], [191, 193]],
  "anterior-hip": [[140, 201]],
  "anterior-ankle-shin": [[110, 352], [170, 352]],
  "anterior-shoulder": [[87, 103], [193, 103]],
  "upper-neck-trapezius": [[140, 75]],
  "lumbar": [[140, 175]],
  "posterior-hip": [[140, 224]],
  "posterior-thigh": [[110, 275], [170, 275]],
  "calf-achilles": [[110, 344], [170, 344]],
  "upper-back-scapula": [[140, 124]],
  "posterior-shoulder": [[87, 101], [193, 101]],
} as const satisfies Record<RegionId, readonly (readonly [number, number])[]>;

const outline = "M140 13C123 13 115 26 116 44c1 13 6 21 13 26l-2 8c-9 5-23 7-37 12-13 5-19 16-22 30l-9 44-16 42-8 15c-4 11 0 15 5 13l8-9-2 10c-1 7 6 9 10 3l10-20 15-33 15-49 8 33-9 24c-5 15-5 35-2 59l4 44-2 41 2 33-3 13-15 11c-5 5-3 11 4 11h32c6 0 9-4 9-11l-1-20 5-37-2-36 5-37 9-29 9 29 5 37-2 36 5 37-1 20c0 7 3 11 9 11h32c7 0 9-6 4-11l-15-11-3-13 2-33-2-41 4-44c3-24 3-44-2-59l-9-24 8-33 15 49 15 33 10 20c4 6 11 4 10-3l-2-10 8 9c5 2 9-2 5-13l-8-15-16-42-9-44c-3-14-9-25-22-30-14-5-28-7-37-12l-2-8c7-5 12-13 13-26 1-18-7-31-24-31Z";
const commonContours = "M68 168q6 6 14 6m116 0q8 0 14-6M107 302q5 5 12 3m42 0q7 2 12-3M104 371l14 1m44 0 14-1";
const contours: Record<AnatomyView, string> = {
  front: "M126 43h4m20 0h4m-18 14q4 2 8 0m-31 34q15 6 27 10 12-4 27-10m-65 33q22 5 38-5 16 10 38 5m-38 3v48m-19-17 19 6 19-6m-46 21q8 20 27 41 19-21 27-41m-54 47q5 24 4 43m50-43q-5 24-4 43m-51 47v34m56-34v34",
  back: "M129 54q11 5 22 0m-30 28q5 15 19 19 14-4 19-19m-55 19q15 4 28 14l-13 29-12-8m69-35q-15 4-28 14l13 29 12-8m-33-30v93m-31-13q11-7 22-5m18 0q11-2 22 5m-69 29q14 16 38 7 24 9 38-7m-69 25q1 20 9 38m53-38q-1 20-9 38m-60 39q4 29 12 43m64-43q-4 29-12 43",
};

type BodyMapProps = {
  view: AnatomyView;
  regions: readonly AnatomyRegion[];
  selectedId: RegionId | undefined;
  onSelect: (id: RegionId) => void;
};

/**
 * Use the supplied view and filtered region list. Each region has one named button, even when it
 * has two markers. Enter and Space select once per key press.
 */
export function BodyMap({ view, regions, selectedId, onSelect }: BodyMapProps) {
  /** Prevent Space from scrolling and ignore repeated key events when activating an SVG region. */
  function selectFromKey(event: KeyboardEvent<SVGGElement>, id: RegionId) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    if (!event.repeat) onSelect(id);
  }

  return (
    <svg className={styles.map} viewBox="0 0 280 420" width="280" height="420" role="group" aria-label={view === "front" ? "Front body map" : "Back body map"}>
      <g aria-hidden="true">
        <path className={styles.outline} d={outline} />
        <path className={styles.contour} d={commonContours} />
        <path className={styles.contour} d={contours[view]} />
      </g>
      {regions.map(({ id, name }) => (
        <g key={id} className={styles.zone} role="button" tabIndex={0} aria-label={name} aria-pressed={selectedId === id}
          onClick={() => onSelect(id)} onKeyDown={(event) => selectFromKey(event, id)}>
          {zoneCenters[id].map(([x, y]) => (
            <g key={x} aria-hidden="true">
              <circle className={styles.target} cx={x} cy={y} r="22" />
              <circle className={styles.marker} cx={x} cy={y} r="13" />
              <circle className={styles.center} cx={x} cy={y} r="3" />
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}
