/** Checks Axivley's tuning split restrictions, count and timing parity, and primary-only aggregation. */

import { describe, expect, it } from "vitest";
import { defaultConfig } from "@/lib/biomechanics/config";
import { buildTuningReport, cutoffs, formatTuningMarkdown, selectTuningCases, syntheticSensitivityCase, syntheticTuningCases } from "./tune";

describe("tuning split guard", () => {
  it.each(["held-out", "held_out"])("refuses %s even when it would be filtered out", split => {
    const { entry } = syntheticSensitivityCase();
    const blocked = { ...entry, split, clipId: "SYN_BLOCKED" };
    const manifest = { schemaVersion: "annotations.v1", cases: [entry, blocked] };
    expect(() => selectTuningCases(manifest, ["tuning"])).toThrow("Held-out");
    const neverInspect = { get pose(): never { throw new Error("The blocked pose was inspected"); } };
    expect(() => buildTuningReport([{ entry, input: neverInspect }, { entry: blocked as typeof entry, input: neverInspect }]))
      .toThrow("Held-out");
  });

  it("requires an explicit split on every request and selects only the requested splits", () => {
    const { entry } = syntheticSensitivityCase();
    const development = { ...entry, clipId: "SYN_DEV", split: "development" };
    const manifest = { schemaVersion: "annotations.v1", cases: [entry, development] };
    expect(selectTuningCases(manifest, ["tuning"])).toEqual([entry]);
    expect(() => selectTuningCases({ ...manifest, cases: [development, { ...entry, split: undefined }] }, ["development"]))
      .toThrow("explicit development or tuning splits");
  });
});

describe("front squat tuning sweep", () => {
  it("fails parity and reports zero comparisons for empty and entirely unavailable inputs", () => {
    const { entry } = syntheticSensitivityCase();
    for (const report of [buildTuningReport([]), buildTuningReport([{ entry, input: { failure: "unextracted" } }])]) {
      expect(report.parityPassed).toBe(false);
      expect(report.aggregate).toHaveLength(cutoffs.length);
      expect(report.aggregate.every(row => row.comparedCases === 0 && row.parityCases === 0)).toBe(true);
      expect(formatTuningMarkdown(report)).toContain("0 / 0 cases");
    }
  });
  it("retains exact rep count and events across every cutoff and pools primary cases only", () => {
    const report = buildTuningReport(syntheticTuningCases());
    expect(report.configVersion).toBe("8.6");
    expect(report.rulesVersion).toBe("8.6");
    expect(defaultConfig.squatPct.entry).toBe(12);
    expect(defaultConfig.kneeOffsetMinHipDropPct).toBe(15);
    expect(report.baselinePct).toBe(15);
    expect(report.parityPassed).toBe(true);
    expect(report.aggregate.map(row => row.cutoffPct)).toEqual([5, 8, 10, 12, 15, 20]);
    expect(report.aggregate.every(row => row.parityCases === 5 && row.comparedCases === 5 && row.primaryClips === 4)).toBe(true);
    for (const clip of report.clips) {
      if (!clip.sweep) continue;
      const baseline = clip.sweep.find(row => row.cutoffPct === report.baselinePct);
      for (const row of clip.sweep) {
        expect(row.repTimes).toEqual(baseline?.repTimes);
        expect(row.summary.left.completedReps).toBe(clip.completeRepCount);
        expect(row.summary.right.completedReps).toBe(clip.completeRepCount);
      }
    }
    expect(report.clips.find(clip => clip.view?.status === "conflict")?.sweep).toBeNull();
    expect(report.clips.find(clip => clip.view?.status === "uncertain")?.sweep).toBeNull();
  });

  it("moves the left peak along a known ramp while the right peak stays at the bottom", () => {
    const { clips: [clip] } = buildTuningReport([syntheticSensitivityCase()]);
    if (!clip.sweep) throw new Error("Missing synthetic sweep");
    expect(clip.completeRepCount).toBe(1);
    // On the approach to the squat, drop is n² / 120 percent at n frames after frame 30.
    // All six crossing neighborhoods lie on the quadratic, so the filter preserves them.
    const firstEligibleFramesAfterOnset = [25, 31, 35, 38, 43, 49];
    for (const [index, cutoff] of cutoffs.entries()) {
      const row = clip.sweep[index];
      const n = firstEligibleFramesAfterOnset[index];
      const drop = n ** 2 / 120;
      expect(row.cutoffPct).toBe(cutoff);
      expect(row.summary.left.eligibleReps).toBe(1);
      expect(row.summary.left.medianPositionPct).toBeCloseTo(22 - drop, 8);
      expect(row.summary.left.medianDeltaKPp).toBeCloseTo(-drop, 8);
      expect(row.reps[0].left?.timestampMs).toBe(Math.round((30 + n) * 1000 / 30));
      expect(row.reps[0].left?.aboveReviewBand).toBe(cutoff < 12);
      expect(row.summary.right.medianPositionPct).toBeCloseTo(15, 8);
      expect(row.summary.right.medianDeltaKPp).toBeCloseTo(12, 8);
      expect(row.reps[0].right?.timestampMs).toBe(5000);
      expect(row.clipRuleChanges).toEqual(cutoff < 12 ? ["left"] : []);
      expect(row.changes.map(change => [change.side, change.ruleCrossing]))
        .toEqual(cutoff === 15 ? [] : [["left", cutoff < 12 ? "above" : null]]);
    }
  });
});

it("uses task tracking when comparing a squat with the reference class", () => {
  const sample = syntheticSensitivityCase();
  for (const frame of sample.input.pose.frames) frame.landmarks[15].visibility = 0.1;
  expect(buildTuningReport([sample]).clips[0].qualityClass).toBe("usable");
});
