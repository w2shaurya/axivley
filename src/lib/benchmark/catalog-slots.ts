/**
 * Defines Axivley's reserved benchmark clip IDs and their development, tuning or held-out
 * assignments.
 */

import type { BenchmarkCase } from "./manifest";

export type Target = "dev-tuning" | "held-out";
type Slot = Omit<BenchmarkCase, "posePath" | "expectedEffectiveProtocol" | "expectedViewStatus" | "tags"> & {
  split: NonNullable<BenchmarkCase["split"]>;
};

const developmentRows = [
  { clipId: "SQ_FRONT_DEV_01", actualView: "front", requestedProtocol: "squat-front", condition: "Standard front" },
  { clipId: "SQ_SIDE_DEV_01", actualView: "side", requestedProtocol: "squat-side", condition: "Standard side" },
  { clipId: "SQ_OBLIQUE_DEV_01", actualView: "oblique", requestedProtocol: "squat-front", condition: "Deliberately diagonal view" },
  { clipId: "SQ_VARIED_DEV_01", actualView: "front", requestedProtocol: "squat-front", condition: "One complete rep" },
  { clipId: "AR_FRONT_DEV_01", actualView: "front", requestedProtocol: "raise-front", condition: "Standard front" },
  { clipId: "AR_SIDE_DEV_01", actualView: "side", requestedProtocol: "raise-side", condition: "Standard side" },
  { clipId: "SQ_CROP_DEV_01", actualView: "front", requestedProtocol: "squat-front", condition: "Ankle leaves the frame" },
  { clipId: "AR_MISMATCH_DEV_01", actualView: "side", requestedProtocol: "raise-front", condition: "Incorrect requested view" },
] satisfies Omit<Slot, "split">[];
export const development = developmentRows.map<Slot>(entry => ({ ...entry, split: "development" }));

const tuningConditions = [
  "Standard front", "Standard side", "Slower tempo", "Faster comfortable tempo",
  "Lower camera", "Higher camera", "Required landmark cropped", "Incorrect requested view",
];
const heldOutConditions = [
  "Standard front", "Standard front", "Standard front", "Standard side", "Standard side", "Standard side",
  "Slower tempo", "Faster comfortable tempo", "Greater camera distance", "Lower camera", "Reduced lighting",
  "Required landmarks cropped", "Incorrect requested view", "Varied rep counts, one and five",
  "Deliberate pauses at neutral between reps",
];
const movements = [["SQ", "squat"], ["AR", "raise"]] as const;
const number = (index: number) => String(index + 1).padStart(2, "0");

export const tuning: Slot[] = movements.flatMap(([id, movement]) => tuningConditions.map((condition, index) => {
  const actualView = index % 2 === 0 ? "front" : "side";
  return {
    clipId: `${id}_TUNE_${number(index)}`, split: "tuning", condition, actualView,
    requestedProtocol: `${movement}-${index === 7 ? "front" : actualView}`,
  };
}));

export const heldOut: Slot[] = movements.flatMap(([id, movement]) => Array.from({ length: 24 }, (_, index) => {
  const actualView = index < 6 ? (index < 3 ? "front" : "side") : (index % 2 === 0 ? "front" : "side");
  const requestedView = index === 18 ? "side" : index === 19 ? "front" : actualView;
  return {
    clipId: `${id}_HO_${number(index)}`, split: "held-out", actualView,
    condition: heldOutConditions[index < 6 ? index : 6 + Math.floor((index - 6) / 2)],
    requestedProtocol: `${movement}-${requestedView}`,
  };
}));

const splitById = new Map([...development, ...tuning, ...heldOut].map(slot => [slot.clipId, slot.split]));
/** Look up the reserved split for a clip ID. Unlisted IDs have no catalog assignment. */
export const catalogSplit = (clipId: string) => splitById.get(clipId);
