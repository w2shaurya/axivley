/** Builds Axivley's annotation templates from reserved benchmark slots. */

import { type AnnotationManifest, type BenchmarkCase, normalizeBenchmarkSplit, parseAnnotationManifest } from "./manifest";

import { development, heldOut, tuning, type Target } from "./catalog-slots";
export { catalogSplit } from "./catalog-slots";

/**
 * Create unlabeled primary requests with split-specific pose paths. The held-out fallback uses the
 * first 24 slots.
 */
export function catalogCases(target: Target, fallback = false): BenchmarkCase[] {
  const slots = target === "dev-tuning" ? [...development, ...tuning] : fallback ? heldOut.slice(0, 24) : heldOut;
  return slots.map(slot => ({
    ...slot, caseRole: "primary",
    posePath: `${slot.split === "held-out" ? "" : slot.split === "development" ? "dev/" : "tuning/"}poses/${slot.clipId}.json`,
    expectedEffectiveProtocol: null, expectedViewStatus: null, completeRepCount: null, reps: null, tags: [],
  }));
}

/** Identify one request by clip ID and requested protocol so cross-view cases stay distinct. */
export const caseKey = ({ clipId, requestedProtocol }: Pick<BenchmarkCase, "clipId" | "requestedProtocol">) =>
  `${clipId}/${requestedProtocol}`;

/**
 * Preserve existing annotations and add missing catalog requests. Reject conflicting primary roles
 * or splits.
 */
export function scaffoldManifest(target: Target, fallback: boolean, existing?: AnnotationManifest): AnnotationManifest {
  const cases = [...existing?.cases ?? []];
  const slots = catalogCases(target, fallback);
  const byId = new Map(slots.map(slot => [slot.clipId, slot]));
  const byCase = new Map(cases.map(entry => [caseKey(entry), entry]));
  if (cases.some(entry => !byId.has(entry.clipId) ||
    (entry.split && normalizeBenchmarkSplit(entry.split) !== byId.get(entry.clipId)?.split))) {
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
