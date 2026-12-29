/**
 * Checks Axivley's saved front squat evidence across v8.5 and v8.6, including missing references
 * and mismatched times.
 */

import { expect, it } from "vitest";
import { savedFrontSquat } from "./front-squat";
import { currentFrontSquat, legacyFrontSquat } from "./history-fixture.test-support";
import { isSavedSessionRecord } from "./validate";
import { compareTwoSessions } from "./compare";

it("reconstructs only supported times and preserves the strict v1 shape", () => {
  const legacy = legacyFrontSquat(), current = currentFrontSquat();
  expect(isSavedSessionRecord(legacy)).toBe(true);
  expect(isSavedSessionRecord(current)).toBe(true);
  expect(current.summaryMetrics).toHaveLength(10);
  expect(isSavedSessionRecord({ ...current, frontSquat: {} })).toBe(false);
  expect(isSavedSessionRecord({ ...current, observations: current.observations.map(o => ({ ...o, recurrence: [] })) })).toBe(false);
  const saved = savedFrontSquat(legacy)!;
  expect(saved.knees.right.standing).toMatchObject({ reason: "not_recorded" });
  expect(saved.knees.right.trigger!.change.changePp).toBe(-12.5);
  expect(saved.hip.trigger!.change.changePp).toBeNull();
  expect(saved.hip.maxExcursion?.timestampMs).toBe(600);
  expect(savedFrontSquat(current)?.hip.trigger?.timestampMs).toBe(1800);
  legacy.summaryMetrics[6].repValues[0].timestampMs = 450;
  expect(savedFrontSquat(legacy)?.hip.trigger?.change.changePp).toBe(-4);
});

it("matches seven original definitions in both directions and keeps missing entries as gaps", () => {
  const legacy = legacyFrontSquat(), current = currentFrontSquat();
  for (const [first, second] of [[legacy, current], [current, legacy]]) {
    const comparison = compareTwoSessions(first, second);
    if (comparison.status !== "compared") throw Error("Expected matching protocols");
    expect(comparison.metrics.filter(m => m.delta !== null)).toHaveLength(7);
    expect(comparison.metrics.filter(m => m.delta === null)).toHaveLength(3);
    expect(comparison.metrics.find(m => m.id === "rightKneeOffset")?.deltaUnit).toBe("pp");
  }
  legacy.summaryMetrics[1].convention += ".";
  expect(savedFrontSquat(legacy)?.knees.right.trigger).toBeNull();
  expect(compareTwoSessions(legacy, current)).toMatchObject({ metrics: expect.arrayContaining([
    expect.objectContaining({ id: "rightKneeOffset", delta: null, definitionChanged: true }),
  ]) });
});
