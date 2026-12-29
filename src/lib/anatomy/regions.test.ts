/**
 * Checks region IDs, front and back placement, and links from Axivley's anatomy map to movement
 * protocols.
 */

import { expect, it } from "vitest";
import { protocols, type ProtocolKey } from "@/lib/pose/protocols";
import { anatomyRegions } from "./regions";

const availableMetrics = {
  "squat-front": ["kneeOffset", "hipDisplacement"],
  "squat-side": ["kneeFlexion", "hipDrop", "trunkInclination", "depthRange"],
  "raise-front": ["peakDifference", "peakTimingOffset"],
  "raise-side": ["armElevation", "trunkChange"],
} satisfies Record<ProtocolKey, string[]>;

const bilateralCopy = /\bbilateral\b|symmetr|\bboth\b|side[ -]to[ -]side|compare (?:each|the two) (?:arms|legs)/iu;
const kneeFlexionCopy = /knee (?:flexion|bend)|bend at the knee/iu;

it("keeps 12 uniquely identified regions across the front and back views", () => {
  expect(anatomyRegions).toHaveLength(12);
  expect(new Set(anatomyRegions.map(({ id }) => id)).size).toBe(anatomyRegions.length);
  expect(new Set(anatomyRegions.map(({ view }) => view))).toEqual(new Set(["front", "back"]));
  expect(new Set(anatomyRegions.map(({ bodyGroup }) => bodyGroup))).toEqual(new Set(["lower_body", "trunk", "upper_body"]));
});

it.each(anatomyRegions)("pairs $id with checks within the camera view's measurements and clinical guidance", (region) => {
  expect(region.id).toMatch(/^[a-z]+(?:-[a-z]+)*$/u);
  expect(region.name.trim()).not.toBe("");
  expect(region.anatomicalLabel.trim()).not.toBe("");
  expect(region.overview.trim()).not.toBe("");
  expect(region.recommendedChecks.length).toBeGreaterThan(0);
  expect(region.seekCareGuidance.length).toBeGreaterThan(0);
  expect(region.movementPatternsToReview.length).toBeGreaterThanOrEqual(2);
  expect(region.movementPatternsToReview.length).toBeLessThanOrEqual(3);
  expect(region.generalMovementCues.length).toBeGreaterThanOrEqual(2);
  expect(region.generalMovementCues.length).toBeLessThanOrEqual(3);

  const checkKeys = region.recommendedChecks.map(({ protocol }) => protocol);
  expect(new Set(checkKeys).size).toBe(checkKeys.length);
  for (const { protocol, rationale } of region.recommendedChecks) {
    expect(protocols).toHaveProperty(protocol);
    expect(rationale.trim()).not.toBe("");
    expect(region.movementPatternsToReview.some((pattern) => pattern.protocol === protocol)).toBe(true);
    if (protocols[protocol].requestedView === "side") {
      expect(rationale).not.toMatch(bilateralCopy);
    }
    if (protocol === "squat-front") expect(rationale).not.toMatch(kneeFlexionCopy);
  }
  expect(new Set(region.relatedMovements)).toEqual(new Set(checkKeys.map((key) => protocols[key].queryMovement)));

  for (const pattern of region.movementPatternsToReview) {
    expect(checkKeys).toContain(pattern.protocol);
    expect(availableMetrics[pattern.protocol]).toContain(pattern.metric);
    expect(pattern.text.trim()).not.toBe("");
    if (protocols[pattern.protocol].requestedView === "side") expect(pattern.text).not.toMatch(bilateralCopy);
    if (pattern.protocol === "squat-front") expect(pattern.text).not.toMatch(kneeFlexionCopy);
  }
  for (const cue of region.generalMovementCues) expect(cue.trim()).not.toBe("");
  for (const guidance of region.seekCareGuidance) {
    expect(guidance).toMatch(/^(?:See a clinician|Get (?:urgent )?medical advice|Seek emergency care)\b/u);
  }
});
