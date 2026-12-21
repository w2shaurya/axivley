import { type AnnotationManifest, type BenchmarkCase, parseAnnotationManifest } from "./manifest";

type Target = "dev-tuning" | "held-out";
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
const development = developmentRows.map<Slot>(entry => ({ ...entry, split: "development" }));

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

const tuning: Slot[] = movements.flatMap(([id, movement]) => tuningConditions.map((condition, index) => {
  const actualView = index % 2 === 0 ? "front" : "side";
  return {
    clipId: `${id}_TUNE_${number(index)}`, split: "tuning", condition, actualView,
    requestedProtocol: `${movement}-${index === 7 ? "front" : actualView}`,
  };
}));

const heldOut: Slot[] = movements.flatMap(([id, movement]) => Array.from({ length: 24 }, (_, index) => {
  const actualView = index < 6 ? (index < 3 ? "front" : "side") : (index % 2 === 0 ? "front" : "side");
  const requestedView = index === 18 ? "side" : index === 19 ? "front" : actualView;
  return {
    clipId: `${id}_HO_${number(index)}`, split: "held-out", actualView,
    condition: heldOutConditions[index < 6 ? index : 6 + Math.floor((index - 6) / 2)],
    requestedProtocol: `${movement}-${requestedView}`,
  };
}));

export function catalogCases(target: Target, fallback = false): BenchmarkCase[] {
  const slots = target === "dev-tuning" ? [...development, ...tuning] : fallback ? heldOut.slice(0, 24) : heldOut;
  return slots.map(slot => ({
    ...slot, caseRole: "primary",
    posePath: `${slot.split === "held-out" ? "" : slot.split === "development" ? "dev/" : "tuning/"}poses/${slot.clipId}.json`,
    expectedEffectiveProtocol: null, expectedViewStatus: null, completeRepCount: null, reps: null, tags: [],
  }));
}

const splitById = new Map([...development, ...tuning, ...heldOut].map(slot => [slot.clipId, slot.split]));
export const catalogSplit = (clipId: string) => splitById.get(clipId);
export const caseKey = ({ clipId, requestedProtocol }: Pick<BenchmarkCase, "clipId" | "requestedProtocol">) =>
  `${clipId}/${requestedProtocol}`;

export function scaffoldManifest(target: Target, fallback: boolean, existing?: AnnotationManifest): AnnotationManifest {
  const cases = [...existing?.cases ?? []];
  const slots = catalogCases(target, fallback);
  const byId = new Map(slots.map(slot => [slot.clipId, slot]));
  const byCase = new Map(cases.map(entry => [caseKey(entry), entry]));
  if (cases.some(entry => !byId.has(entry.clipId) || (entry.split && entry.split !== byId.get(entry.clipId)?.split))) {
    throw new Error("Existing annotations include a case outside the selected catalog.");
  }
  for (const slot of slots) {
    const existingCase = byCase.get(caseKey(slot));
    if (existingCase) {
      if (existingCase.caseRole === "cross-view") throw new Error(`Catalog request is marked as cross-view for ${slot.clipId}.`);
      continue;
    }
    const group = cases.filter(entry => entry.clipId === slot.clipId);
    if (group.some(entry => entry.caseRole === "primary")) {
      throw new Error(`Catalog request conflicts with the existing primary for ${slot.clipId}.`);
    }
    cases.push({ ...slot, posePath: group.length ? group[0].posePath : slot.posePath });
  }
  return parseAnnotationManifest({ ...existing, schemaVersion: "annotations.v1", cases });
}
