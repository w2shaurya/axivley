// @vitest-environment node
import { expect, test } from "vitest";
import { defaultConfig } from "../config";
import { fixture, motion, obscure, run } from "./fixtures";

test.each(["squat", "arm-raise"] as const)("static %s has an eligible zero, with no invented peaks", movement => {
  const result = run(fixture(movement, "front", { motion: () => 0 }));
  expect(result).toMatchObject({ countEligible: true, completeRepCount: 0, reps: [], assessmentStatus: "assessed" });
  expect(result.summaryMetrics.every(m => m.status === "unavailable" && m.value === null)).toBe(true);
});

test("a mid-rep hold does not create a duplicate", () => {
  const result = run(fixture("squat", "front", { count: 131, motion: i => motion(i < 48 ? i : Math.max(48, i - 30)) }));
  expect(result.completeRepCount).toBe(1);
  expect(result.reps[0].peakOrBottomMs).toBe(3000);
});

test("severe detection loss is ineligible, distinct from zero completed movements", () => {
  const clip = fixture("squat", "front");
  for (let i = 30; i < 61; i++) {
    clip.frames[i] = { detected: false, frameIndex: i, timestampMs: clip.frames[i].timestampMs, landmarks: [] };
  }
  const result = run(clip);
  expect(result.reasons).toContain("detection_gap");
  expect(result).toMatchObject({ assessmentStatus: "unable_to_assess", countEligible: false, completeRepCount: null,
    reps: [], series: [], highlights: [], summaryMetrics: [] });
});

test("landmark dropout can block assessment even with full pose detection coverage", () => {
  const clip = fixture("arm-raise", "front");
  obscure(clip, [13], 60, 140);
  const result = run(clip);
  expect(result).toMatchObject({ assessmentStatus: "unable_to_assess", countEligible: false, reps: [] });
  expect(result.reasons).toContain("insufficient_trace");
});

test.each(["front", "side"] as const)("mismatched %s squat exposes bilateral count and timing alone", view => {
  const clip = fixture("squat", view);
  clip.clip.requestedView = view === "front" ? "side" : "front";
  const result = run(clip);
  expect(result).toMatchObject({ assessmentStatus: "unable_to_assess", viewCheck: { viewMismatch: true },
    countEligible: true, completeRepCount: 3, series: [], summaryMetrics: [], highlights: [], trackingSource: "bilateral" });
  expect(result.reasons).toContain("view_mismatch");
  expect(result.reps.every(r => r.peakValue === null)).toBe(true);
});

test("mismatched side squat uses a single visible hip and ankle throughout", () => {
  const clip = fixture("squat", "side", { near: "left" });
  clip.clip.requestedView = "front";
  obscure(clip, [26, 28]);
  const result = run(clip);
  expect(result).toMatchObject({ completeRepCount: 3, trackingSource: "left", assessmentStatus: "unable_to_assess" });
  expect(result.reps.map(r => r.peakOrBottomMs)).toEqual([2000, 5000, 8000]);
});

test("counting avoids a far hip gap at the bottom even with more than 95% paired coverage", () => {
  const clip = fixture("squat", "side");
  clip.clip.requestedView = "front";
  obscure(clip, [23], 55, 65);
  const result = run(clip);
  expect(result).toMatchObject({ trackingSource: "right", completeRepCount: 3, series: [] });
  expect(result.reps[0].peakOrBottomMs).toBe(2000);
});

test("oblique ratios reject a requested front view without declaring a clear mismatch", () => {
  const clip = fixture("arm-raise", "front");
  for (const frame of clip.frames) {
    if (!frame.detected) continue;
    frame.landmarks[11].x = 595 / 1080;
    frame.landmarks[12].x = 485 / 1080;
  }
  expect(run(clip)).toMatchObject({ assessmentStatus: "unable_to_assess", reasons: ["uncertain_view"],
    viewCheck: { apparentView: "uncertain", viewMismatch: false }, countEligible: false });
});

test("an unreliable primary hip trace cannot produce repetitions even when the pose is present", () => {
  const clip = fixture("squat", "front");
  obscure(clip, [23, 24], 45, 120);
  const result = run(clip);
  expect(result.reasons).toContain("insufficient_trace");
  expect(result).toMatchObject({ countEligible: false, completeRepCount: null, series: [], reps: [] });
});

test("uncertain view due to hidden far hip keeps only reliable near-side timing", () => {
  const clip = fixture("squat", "side");
  obscure(clip, [23, 25, 27]);
  const result = run(clip);
  expect(result).toMatchObject({ assessmentStatus: "unable_to_assess", viewCheck: { apparentView: "uncertain", viewMismatch: false },
    completeRepCount: 3, trackingSource: "right", summaryMetrics: [], series: [] });
  expect(result.reasons).toContain("uncertain_view");
});

test.each(["front", "side"] as const)("mismatched %s arm raise exposes no angle or count", view => {
  const clip = fixture("arm-raise", view);
  clip.clip.requestedView = view === "front" ? "side" : "front";
  const result = run(clip);
  expect(result).toMatchObject({ assessmentStatus: "unable_to_assess", viewCheck: { viewMismatch: true },
    countEligible: false, completeRepCount: null, reps: [], series: [], summaryMetrics: [] });
});

test("inconclusive near side and conflicting facing clues are separate failures", () => {
  const clip = fixture("squat", "side");
  for (const f of clip.frames) if (f.detected) f.landmarks[0].x = f.landmarks[8].x - 0.1;
  const result = run(clip);
  expect(result).toMatchObject({ assessmentStatus: "partial", completeRepCount: 3, facingDirection: "unknown" });
  expect(result.summaryMetrics[1].status).toBe("unavailable");
  for (const f of clip.frames) for (const p of f.landmarks) p.visibility = 0.9;
  expect(run(clip)).toMatchObject({ assessmentStatus: "unable_to_assess", measuredSide: "none", reasons: ["no_measured_side"] });
});

test("short gaps are inspectable, long gaps suppress the affected rep measurement", () => {
  const clip = fixture("squat", "side");
  obscure(clip, [26], 59, 62);
  obscure(clip, [26], 145, 155);
  const result = run(clip);
  const knee = result.series[1];
  expect(knee.raw[60]).toBeNull();
  expect(knee.smoothed[60]).toBeGreaterThan(90);
  expect(knee.smoothed[150]).toBeNull();
  expect(result.summaryMetrics[0].status).toBe("partial");
  expect(result.summaryMetrics[0].repValues[1].value).toBeNull();
  expect(result.completeRepCount).toBe(3);
});

test("rejects invalid dimensions, nonmonotonic times and invalid standing span", () => {
  const clip = fixture("squat", "front");
  for (const f of clip.frames) if (f.detected) f.landmarks[27].y = f.landmarks[28].y = 0.1;
  expect(run(clip).reasons).toContain("invalid_baseline");
  clip.frames[3].timestampMs = 0;
  expect(run(clip).reasons).toContain("invalid_input");
  clip.frames[3].timestampMs = 100;
  clip.clip.widthPx = 0;
  expect(run(clip).reasons).toContain("invalid_input");
});

test("pure, repeatable, aligned outputs and configurable thresholds", () => {
  const clip = fixture("squat", "front"), original = structuredClone(clip);
  const result = run(clip);
  expect(run(clip)).toEqual(result);
  expect(clip).toEqual(original);
  for (const s of result.series) {
    expect(s.timestampsMs).toEqual(clip.frames.map(f => f.timestampMs));
    expect(s.smoothed).toHaveLength(clip.frames.length);
    expect(s.raw).toHaveLength(clip.frames.length);
  }
  expect(run(clip, { ...defaultConfig, squatPct: { entry: 40, returnBand: 5 } }).completeRepCount).toBe(0);
});
