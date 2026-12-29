/** Checks Axivley's guided review paths, evidence, answer revisions and symptom pauses. */

// @vitest-environment node
import { expect, it } from "vitest";
import { assessMovementAnalysis } from "@/lib/assessment/assess";
import { wideStanceSquat } from "@/lib/benchmark/synthetic";
import { fixture, motion, obscure, run } from "@/lib/biomechanics/__tests__/fixtures";
import { buildSavedSessionRecord } from "@/lib/history/record";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult } from "@/lib/pose/types";
import { advanceInvestigation, armComparisonNotice, startInvestigation } from "./session";
import type { InvestigationState, Step } from "./types";

function inputs(extraction: PoseExtractionResult) {
  const quality = evaluatePoseQuality(extraction);
  const analysis = run(extraction);
  return { analysis, quality, assessment: assessMovementAnalysis(analysis, quality) };
}

function start(extraction: PoseExtractionResult, history: Parameters<typeof startInvestigation>[4] = []) {
  const { analysis, quality, assessment } = inputs(extraction);
  return startInvestigation(4, analysis, assessment, quality, history);
}

function answer(state: InvestigationState, choice: unknown) {
  if (state.decision.status !== "active") throw new Error("Expected a prompt.");
  return advanceInvestigation(state, { type: "answer", step: state.decision.currentStep, choice,
    runId: state.runId, revision: state.revision });
}

function revise(state: InvestigationState, step: Step) {
  return advanceInvestigation(state, { type: "revise", step, runId: state.runId, revision: state.revision });
}

function noPose(): PoseExtractionResult {
  const input = fixture("squat", "front");
  return { ...input, frames: input.frames.map(({ frameIndex, timestampMs }) => ({
    detected: false, landmarks: [], frameIndex, timestampMs,
  })) };
}

function diagonalSquat() {
  const input = fixture("squat", "front");
  for (const frame of input.frames) {
    frame.landmarks[11].x -= 28 / input.clip.widthPx;
    frame.landmarks[12].x += 28 / input.clip.widthPx;
  }
  return input;
}

it("uses the reason for poor tracking or conflicting arm view to point to the right setup controls", () => {
  const empty = start(noPose());
  expect(empty).toMatchObject({ evidence: { kind: "capture", target: "file", correction: expect.stringMatching(/lighting/) },
    decision: { currentStep: "capture_setup", reason: expect.stringMatching(/No pose/) } });
  expect(answer(empty, "retry").decision).toMatchObject({ currentStep: "retry_capture", status: "completed" });
  const side = fixture("arm-raise", "side");
  side.clip.requestedView = "front";
  const conflict = start(side);
  expect(conflict).toMatchObject({ evidence: { kind: "capture", target: "protocol",
    correction: expect.stringMatching(/forward raise/) }, decision: { reason: expect.stringMatching(/side view/) } });
});

it("retains count-only timing and distinguishes missing metrics in a confirmed view from expected exclusions", () => {
  const angled = start(diagonalSquat());
  expect(angled).toMatchObject({ evidence: { kind: "timing", correction: "Place the camera straight in front of you." },
    completeRepCount: 3 });
  expect(angled.reps[0]).toMatchObject({ repIndex: 1, peakOrBottomMs: 2000 });
  expect(answer(angled, "keep_timing").decision.currentStep).toBe("finish_timing");
  expect(answer(angled, "adjust").decision.currentStep).toBe("adjust_timing");
  const missingHip = fixture("arm-raise", "front");
  obscure(missingHip, [23], 45, 79);
  obscure(missingHip, [15, 16]);
  const partial = start(missingHip);
  expect(partial).toMatchObject({ completeRepCount: 3, evidence: { kind: "timing",
    limitations: expect.arrayContaining([expect.objectContaining({ label: "Left upper-arm angle from torso" })]) } });
  expect(start(wideStanceSquat(-15)).decision.currentStep).toBe("no_findings");
  expect(start(fixture("squat", "front", { motion: () => 0 })).decision.reason).toMatch(/No complete reps/);
  expect(start(fixture("squat", "front", { count: 65 })).decision.currentStep).toBe("no_findings");
});

it("shows the same-frame knee offset and negative change separately and uses existing replay evidence", () => {
  const input = wideStanceSquat(15);
  const state = start(input);
  const { evidence } = state;
  if (evidence.kind !== "knee") throw new Error("Expected knee evidence.");
  expect(evidence.rows).toMatchObject([{ affectedReps: 3, eligibleReps: 3 }, { affectedReps: 3, eligibleReps: 3 }]);
  expect(evidence.samples).toHaveLength(6);
  const first = evidence.samples[0];
  expect(first.offsetPct).toBeCloseTo(15);
  expect(first.changePp).toBeCloseTo(-12.5);
  expect(first.neutralPct).toBeCloseTo(27.5);
  expect(first.replay.timestampMs).toBe(evidence.rows[0].evidence?.timestampMs);
  expect(answer(state, "compare").decision.currentStep).toBe("matched_recheck");
  expect(answer(state, "changed").decision.currentStep).toBe("setup_changed");
  expect(answer(state, "unsure").decision.currentStep).toBe("setup_unsure");

  const { analysis, quality } = inputs(input);
  analysis.summaryMetrics = analysis.summaryMetrics.filter(({ id }) => id !== "leftKneeInwardChange");
  const noNeutral = startInvestigation(4, analysis, assessMovementAnalysis(analysis, quality), quality);
  expect(noNeutral.evidence).toMatchObject({ samples: expect.arrayContaining([
    expect.objectContaining({ side: "left", changePp: null, neutralPct: expect.closeTo(27.5) }),
  ]) });
});

it("retains a single crossing out of five and supplies only the highlighted rep", () => {
  const input = fixture("squat", "front", { count: 460, motion: index => motion(index % 90) });
  for (const { frameIndex, landmarks } of input.frames) {
    const offset = frameIndex < 100 ? 18 * motion(frameIndex % 90) : 0;
    landmarks[26].x = landmarks[28].x + offset / input.clip.widthPx;
  }
  const { evidence } = start(input);
  expect(evidence).toMatchObject({ kind: "knee",
    rows: [expect.objectContaining({ affectedReps: 0, eligibleReps: 5 }),
      expect.objectContaining({ affectedReps: 1, eligibleReps: 5 })],
    samples: [expect.objectContaining({ side: "right", replay: expect.objectContaining({ repIndex: 1 }) })] });
});

it("selects the newest compatible saved comparison using matching metric definitions", () => {
  const extraction = wideStanceSquat(15);
  const current = inputs(extraction);
  const saved = buildSavedSessionRecord({ ...current, clip: extraction.clip, id: "compatible",
    savedAtIso: "2026-12-01T12:00:00.000Z", note: "private note" });
  const newer = { ...saved, id: "incompatible", savedAtIso: "2026-12-02T12:00:00.000Z",
    summaryMetrics: saved.summaryMetrics.map(metric => ({ ...metric, convention: "old definition" })) };
  const state = start(extraction, [newer, saved]);
  expect(state.evidence).toMatchObject({ prior: { savedAtIso: saved.savedAtIso, readings: expect.any(Array) } });
  expect(answer(state, "compare").decision.currentStep).toBe("compare_saved");
  expect(answer(start(extraction, [newer]), "compare").decision.currentStep).toBe("matched_recheck");
  expect(JSON.stringify(state)).not.toContain("private note");
});

it("withholds arm comparisons until both confirmations, and drops a dependent answer when the plane changes", () => {
  const initial = start(fixture("arm-raise", "front"));
  expect(initial.decision.currentStep).toBe("arm_plane");
  expect(armComparisonNotice(answer(initial, "unsure"))).toMatch(/movement plane was unconfirmed/);
  const visibility = answer(initial, "confirmed");
  expect(visibility.decision.currentStep).toBe("arm_visibility");
  expect(armComparisonNotice(answer(visibility, "skip"))).toMatch(/visibility was unconfirmed/);
  const confirmed = answer(visibility, "confirmed");
  expect(confirmed.decision.currentStep).toBe("arm_comparison");
  expect(armComparisonNotice(confirmed)).toBeNull();
  expect(confirmed.evidence).toMatchObject({ kind: "arm", reps: [
    { repIndex: 1, sides: [
      { side: "left", peakMs: 2200, torsoDeg: expect.any(Number), verticalDeg: expect.any(Number) },
      { side: "right", peakMs: 2000, torsoDeg: expect.any(Number), verticalDeg: expect.any(Number) },
    ] },
  ] });
  const edited = revise(confirmed, "arm_plane");
  expect(edited.answers).toEqual({});
  expect(answer(edited, "confirmed").decision.currentStep).toBe("arm_visibility");
  expect(answer(edited, "skip").decision.currentStep).toBe("withheld_plane");
  expect(answer(revise(answer(visibility, "skip"), "arm_visibility"), "confirmed").decision.currentStep).toBe("arm_comparison");
});

it("asks for confirmation even when supported arm differences are within the review bands", () => {
  const clip = fixture("arm-raise", "front");
  for (const { landmarks } of clip.frames) {
    const left = landmarks[11], right = landmarks[12];
    for (const i of [13, 15]) {
      landmarks[i].x = left.x - (landmarks[i + 1].x - right.x);
      landmarks[i].y = left.y + (landmarks[i + 1].y - right.y);
    }
  }
  const initial = start(clip);
  expect(initial.observations).toEqual([]);
  expect(initial.evidence).toMatchObject({ kind: "arm", reps: [{ repIndex: 1 }] });
  expect(initial.decision.currentStep).toBe("arm_plane");
  expect(armComparisonNotice(answer(answer(initial, "confirmed"), "confirmed"))).toBeNull();
});

it("rejects stale, invalid, wrong-step and duplicate actions without adding answers", () => {
  const state = start(wideStanceSquat(15));
  const event = { type: "answer", runId: 4, revision: 0, step: "knee_setup", choice: "compare" } as const;
  expect(advanceInvestigation(state, { ...event, runId: 3 })).toBe(state);
  expect(advanceInvestigation(state, { ...event, revision: -1 })).toBe(state);
  expect(advanceInvestigation(state, { ...event, step: "arm_plane" })).toBe(state);
  expect(answer(state, "__proto__")).toBe(state);
  const finished = advanceInvestigation(state, event);
  expect(advanceInvestigation(finished, event)).toBe(finished);
  expect(finished.answers).toEqual({ knee_setup: "compare" });
  expect(revise(finished, "arm_plane")).toBe(finished);
  expect(answer(revise(finished, "knee_setup"), "changed").decision.currentStep).toBe("setup_changed");
});

it("terminates every offered path, and offers stop and symptom pause on every active step", () => {
  const starts = [start(noPose()), start(diagonalSquat()), start(wideStanceSquat(15)), start(fixture("arm-raise", "front"))];
  const visited = new Set<string>();
  function walk(state: InvestigationState, depth = 0) {
    expect(depth).toBeLessThanOrEqual(2);
    const { decision, runId, revision } = state;
    if (decision.status !== "active") {
      expect(decision.nextStep).toBeNull();
      return;
    }
    visited.add(decision.currentStep);
    const stopped = advanceInvestigation(state, { type: "stop", runId, revision });
    expect(stopped.decision.status).toBe("stopped");
    const paused = advanceInvestigation(state, { type: "report_symptoms", runId, revision });
    expect(paused.decision).toMatchObject({ status: "paused_for_symptoms", nextStep: null });
    expect(revise(paused, "arm_plane")).toBe(paused);
    expect(advanceInvestigation(paused, { type: "set_region", value: "invalid", runId, revision: paused.revision })).toBe(paused);
    expect(advanceInvestigation(paused, { type: "set_note", value: "x".repeat(161), runId, revision: paused.revision })).toBe(paused);
    for (const choice of Object.keys(decision.nextStep)) walk(answer(state, choice), depth + 1);
  }
  starts.forEach(state => walk(state));
  expect([...visited]).toEqual(["capture_setup", "timing_setup", "knee_setup", "arm_plane", "arm_visibility"]);
});

it("does not divert a squat review to recording setup for a hidden far wrist", () => {
  const input = fixture("squat", "side");
  const control = start(input);
  obscure(input, [15]);
  expect(start(input)).toEqual(control);
});
