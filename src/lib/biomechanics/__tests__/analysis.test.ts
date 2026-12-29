/** Checks Axivley's analysis pipeline for partial reps, tracking loss and measurement eligibility. */

// @vitest-environment node
import { expect, test } from "vitest";
import { defaultConfig } from "../config";
import { fixture, motion, obscure, run } from "./fixtures";

test.each(["squat", "arm-raise"] as const)("static %s has an eligible zero, with no invented peaks", movement => {
  const result = run(fixture(movement, "front", { motion: () => 0 }));
  expect(result).toMatchObject({ countEligible: true, completeRepCount: 0, reps: [], assessmentStatus: "assessed" });
  const neutral = result.summaryMetrics.find(metric => metric.id === "hipNeutralAlignment");
  if (movement === "squat") expect(neutral).toMatchObject({ status: "available", value: 0, repValues: [] });
  const standing = result.summaryMetrics.filter(metric => metric.id.endsWith("NeutralAlignment"));
  if (movement === "squat") expect(standing).toHaveLength(3);
  for (const metric of standing) expect(metric).toMatchObject({ status: "available", value: 0, repValues: [] });
  const repMetrics = result.summaryMetrics.filter(metric => !standing.includes(metric));
  expect(repMetrics.length).toBeGreaterThan(0);
  for (const metric of repMetrics) expect(metric).toMatchObject({ status: "unavailable", value: null, repValues: [] });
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

test("landmark dropout limits comparison but preserves the supported arm", () => {
  const clip = fixture("arm-raise", "front");
  obscure(clip, [13], 60, 140);
  const result = run(clip);
  expect(result).toMatchObject({ assessmentStatus: "partial", countEligible: true, trackingSource: "right", completeRepCount: 3 });
  expect(result.reasons).toContain("incomplete_measurement");
  expect(result.summaryMetrics.find(metric => metric.id === "rightArmElevation")?.status).toBe("available");
  expect(result.summaryMetrics.find(metric => metric.id === "peakDifference")?.repValues[0]?.value).toBeNull();
});

test.each(["front", "side"] as const)("an opposite request analyzes the confirmed %s squat", view => {
  const clip = fixture("squat", view);
  const direct = run(clip);
  const requestedView = view === "front" ? "side" : "front";
  clip.clip.requestedView = requestedView;
  const result = run(clip);
  expect(result).toMatchObject({ assessmentStatus: "assessed", requestedView,
    viewCheck: { status: "adapted", detectedView: view, effectiveView: view }, countEligible: true, completeRepCount: 3 });
  expect(result.limitations).toContainEqual(expect.stringContaining(
    `You selected the ${requestedView} view. This clip shows a clear ${view} view. Measurements use Squat`,
  ));
  expect(result.reasons).toEqual([]);
  expect([result.trackingSource, result.reps, result.series, result.summaryMetrics, result.highlights])
    .toEqual([direct.trackingSource, direct.reps, direct.series, direct.summaryMetrics, direct.highlights]);
});

test("adapted side squat uses a single visible hip and ankle throughout", () => {
  const clip = fixture("squat", "side", { near: "left" });
  clip.clip.requestedView = "front";
  obscure(clip, [26, 28]);
  const result = run(clip);
  expect(result).toMatchObject({ completeRepCount: 3, trackingSource: "left", assessmentStatus: "assessed",
    viewCheck: { status: "adapted", effectiveView: "side" } });
  expect(result.series.some(trace => trace.id === "kneeFlexion")).toBe(true);
  expect(result.reps.map(r => r.peakOrBottomMs)).toEqual([2000, 5000, 8000]);
});

test("counting avoids a far hip gap at the bottom even with more than 95% paired coverage", () => {
  const clip = fixture("squat", "side");
  clip.clip.requestedView = "front";
  obscure(clip, [11]);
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
    viewCheck: { status: "uncertain", detectedView: "uncertain", effectiveView: null }, countEligible: false });
});

test.each([[75, "adapted"], [74, "uncertain"]] as const)("%d%% agreeing torso samples give %s", (frontCount, status) => {
  const front = fixture("squat", "front", { count: 100 });
  const side = fixture("squat", "side", { count: 100 });
  side.frames.splice(0, frontCount, ...front.frames.slice(0, frontCount));
  const analysis = run(side);
  expect(analysis.viewCheck).toMatchObject({ status, viewAgreement: frontCount / 100 });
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
  expect(result).toMatchObject({ assessmentStatus: "unable_to_assess", viewCheck: { status: "uncertain", effectiveView: null },
    completeRepCount: 3, trackingSource: "right", summaryMetrics: [], series: [] });
  expect(result.reasons).toContain("uncertain_view");
});

test.each(["front", "side"] as const)("the same %s arm-raise clip is measured only for the matching request", view => {
  const clip = fixture("arm-raise", view);
  const direct = run(clip);
  clip.clip.requestedView = view === "front" ? "side" : "front";
  const result = run(clip);
  expect(direct).toMatchObject({ countEligible: true, completeRepCount: 3, viewCheck: { status: "matched" } });
  expect(result).toMatchObject({ assessmentStatus: "unable_to_assess", intendedArmPlane: view === "front" ? "sagittal" : "frontal",
    viewCheck: { status: "conflict", detectedView: view, effectiveProtocol: null, metricEligibility: "capture_only" },
    countEligible: false, completeRepCount: null, series: [], summaryMetrics: [], reps: [], highlights: [] });
});

test.each(["reversed order", "no nose", "conflicting ear order"] as const)("withholds a broad view with %s", cue => {
  const clip = fixture("arm-raise", "front", { mirror: cue === "reversed order" });
  if (cue === "no nose") obscure(clip, [0]);
  if (cue === "conflicting ear order") for (const { landmarks } of clip.frames) {
    [landmarks[7], landmarks[8]] = [landmarks[8], landmarks[7]];
  }
  expect(run(clip)).toMatchObject({ viewCheck: { status: "uncertain", reason: "front_back_ambiguous" }, countEligible: false });
});

test.each([74, 75])("front arm confirmation uses %d%% joint and nose agreement with the ears hidden", agreeing => {
  const clip = fixture("arm-raise", "front", { count: 100 });
  obscure(clip, [7, 8]);
  obscure(clip, [0], agreeing);
  expect(run(clip).viewCheck.status).toBe(agreeing === 75 ? "matched" : "uncertain");
});

test("withholds an arm raise with less than 50 percent torso coverage even with a visible arm", () => {
  const clip = fixture("arm-raise", "side");
  obscure(clip, [23], 0, 175);
  expect(run(clip)).toMatchObject({ viewCheck: { status: "uncertain", reason: "low_torso_coverage" },
    countEligible: false, series: [] });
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

test("low visibility cannot make an out-of-frame knee eligible for short-gap interpolation", () => {
  const clip = fixture("squat", "side");
  obscure(clip, [26], 60, 61);
  const knee = () => run(clip).series.find(trace => trace.id === "kneeFlexion")!;
  expect(clip.frames[61].timestampMs - clip.frames[59].timestampMs).toBeLessThanOrEqual(150);
  expect(knee().raw[60]).toBeNull();
  expect(knee().smoothed[60]).not.toBeNull();
  clip.frames[60].landmarks[26].x = -0.01;
  expect(knee().raw[60]).toBeNull();
  expect(knee().smoothed[60]).toBeNull();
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
function overheadTorso(turned = false, count = 301, narrow = (index: number) => index % 90 >= 35 && index % 90 <= 75) {
  const clip = fixture("arm-raise", "front", { count });
  for (const { frameIndex, landmarks } of clip.frames) {
    if (!narrow(frameIndex)) continue;
    for (const [left, right] of [[11, 12], [23, 24]]) {
      const midpoint = (landmarks[left].x + landmarks[right].x) / 2;
      const scale = turned && frameIndex < 70 ? 0.18 : 0.66;
      const width = (landmarks[left].x - landmarks[right].x) * scale;
      for (const [i, sign] of [[left, 1], [right, -1]]) {
        const shift = midpoint + width * sign / 2 - landmarks[i].x;
        landmarks[i].x += shift;
        if (i < 13) {
          landmarks[i + 2].x += shift;
          landmarks[i + 4].x += shift;
        }
      }
    }
  }
  return clip;
}

test("uses repeated supported arms-down evidence when overhead votes alone are inconsistent", () => {
  const clip = overheadTorso();
  expect(run(clip)).toMatchObject({ viewCheck: { status: "matched", viewAgreement: 1 }, completeRepCount: 3 });
  clip.clip.requestedView = "side";
  expect(run(clip).viewCheck).toMatchObject({ status: "conflict", detectedView: "front" });
});

test("arms-down recovery abstains after a sustained side turn or with no facing evidence", () => {
  expect(run(overheadTorso(true)).viewCheck).toMatchObject({ status: "uncertain", reason: "inconsistent" });
  const clip = overheadTorso();
  obscure(clip, [0]);
  expect(run(clip).viewCheck).toMatchObject({ status: "uncertain" });
});

test("arms-down recovery requires more than one supported run", () => {
  const clip = overheadTorso();
  obscure(clip, [13, 14], 25);
  expect(run(clip).viewCheck).toMatchObject({ status: "uncertain", reason: "inconsistent" });
});

test.each(["side", "oblique"] as const)("front rest before and after a sustained %s turn does not recover", view => {
  const narrow = (i: number) => i >= 38 && i <= 67;
  const control = overheadTorso(false, 110, narrow);
  expect(run(control)).toMatchObject({ viewCheck: { status: "matched" }, completeRepCount: 1 });
  const clip = overheadTorso(view === "side", 110, narrow);
  if (view === "oblique") {
    for (const { frameIndex, landmarks } of clip.frames) {
      if (narrow(frameIndex)) landmarks[0].x = Math.max(landmarks[11].x, landmarks[12].x) + 0.03;
    }
  }
  expect(run(clip)).toMatchObject({ viewCheck: { status: "uncertain", reason: "inconsistent", metricEligibility: "capture_only" },
    countEligible: false, completeRepCount: null });
});

test("an interruption does not turn one arms-down rest into two qualifying runs", () => {
  const clip = overheadTorso(false, 80, i => i >= 38 && i <= 65);
  const result = { viewCheck: { status: "uncertain", reason: "inconsistent", metricEligibility: "capture_only" },
    countEligible: false, completeRepCount: null };
  expect(run(clip)).toMatchObject(result);
  obscure(clip, [13, 14], 14, 15);
  expect(run(clip)).toMatchObject(result);
});
