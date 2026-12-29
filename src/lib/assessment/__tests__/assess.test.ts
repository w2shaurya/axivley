/**
 * Checks when Axivley reports observations, withholds measurements or offers capture guidance for
 * squats and arm raises.
 */

// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fixture, frontSquatOffsets, motion, obscure, run, shallowFrontSquat } from "@/lib/biomechanics/__tests__/fixtures";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult } from "@/lib/pose/types";
import { assessMovementAnalysis } from "../assess";
import { defaultAssessmentRules, type AssessmentRulesConfig } from "../config";
import type { AssessmentRuleId, MovementAssessmentResult } from "../types";

const allowedScope = "Axivley provides educational 2D movement feedback. This feedback is not a medical diagnosis.";
const forbidden = [
  /diagnos|\btear(?:s|ing)?\b|impingement|damaged|patholog|patellofemoral|tendinopath/iu,
  /injury[\s_-]+risk|risk[\s_-]+of[\s_-]+injur|\bfault\w*\b|high[\s_-]+risk/iu,
  /\b(?:weak(?:ness|ened)?|tight(?:ness)?|underactive|overactive|inhibited|muscle[\s_-]+imbalance)\b/iu,
];

function forbiddenCopy(text: string) {
  return forbidden.some(pattern => pattern.test(text));
}

function evaluate(clip: PoseExtractionResult, analysis = run(clip), config?: AssessmentRulesConfig) {
  const result = assessMovementAnalysis(analysis, evaluatePoseQuality(clip), config);
  expect(result.scopeDisclaimer).toBe(allowedScope);
  const copy = [result.headline, result.summary, ...result.captureGuidance,
    ...result.suppressedCategories.map(entry => entry.detail), ...result.observations.flatMap(entry => [
      entry.title, entry.detail, entry.cue, entry.jumpTarget?.label ?? "",
      ...entry.evidence.flatMap(evidence => [evidence.metricLabel, evidence.ruleDescription]),
    ])];
  expect(copy.filter(forbiddenCopy)).toEqual([]);
  return result;
}

function observation(result: MovementAssessmentResult, id: AssessmentRuleId) {
  return result.observations.find(item => item.id === id);
}

function peakValues(analysis: MovementAnalysisResult, id: string, values: number[]) {
  const metric = analysis.summaryMetrics.find(entry => entry.id === id);
  if (!metric) throw new Error(`Missing test metric ${id}`);
  metric.repValues = metric.repValues.map((entry, index) => ({ ...entry, value: values[index] ?? entry.value }));
}

it("counts a 13.5% squat while withholding the knee-position finding", () => {
  const clip = shallowFrontSquat();
  const analysis = run(clip);
  expect(analysis.completeRepCount).toBe(1);
  expect(analysis.reps[0].peakValue).toBeCloseTo(13.5, 7);
  for (const id of ["leftKneeOffset", "rightKneeOffset"]) {
    expect(analysis.summaryMetrics.find(metric => metric.id === id)).toMatchObject({
      status: "unavailable", value: null, repValues: [{ repIndex: 1, value: null, timestampMs: null }],
    });
    expect(analysis.highlights.some(point => point.seriesId === id)).toBe(false);
  }
  const result = evaluate(clip, analysis);
  expect(observation(result, "front_squat_knee_medial_offset")).toBeUndefined();
  expect(result.suppressedCategories).toContainEqual(expect.objectContaining({ id: "front_squat_knee_medial_offset", reason: "missing_metric" }));
});

it("keeps a supported knee finding and excludes a cropped ankle from findings and replay evidence", () => {
  const clip = frontSquatOffsets({ knee: (index, side) => side === "left" ? 18 * motion(index) : 0 });
  for (const { landmarks } of clip.frames) landmarks[28].x = -0.01;
  const result = evaluate(clip);
  const knees = observation(result, "front_squat_knee_medial_offset");
  expect(knees?.severity).toBe("review");
  expect(knees?.jumpTarget?.label).toContain("left knee");
  expect(knees?.evidence.every(point => point.metricLabel.startsWith("Left knee"))).toBe(true);
  expect(knees?.recurrence?.find(row => row.scope === "right")).toMatchObject({ status: "unavailable", eligibleReps: 0 });
  expect(observation(result, "front_squat_lateral_hip_shift")).toBeUndefined();
});

describe("capture gates", () => {
  it("uses side rules for an adapted squat", () => {
    const clip = fixture("squat", "side");
    const direct = evaluate(clip);
    clip.clip.requestedView = "front";
    const result = evaluate(clip);
    expect(result).toMatchObject({ rulesVersion: "8.6", status: direct.status, observations: direct.observations,
      suppressedCategories: direct.suppressedCategories });
    expect(result.captureGuidance).toContainEqual(expect.stringContaining(
      "You selected the front view. This clip shows a clear side view. Measurements use",
    ));
  });

  it.each(["front", "side"] as const)("asks for task confirmation or a retake when a %s arm raise was requested under the opposite view", detected => {
    const clip = fixture("arm-raise", detected);
    clip.clip.requestedView = detected === "front" ? "side" : "front";
    const result = evaluate(clip);
    expect(result).toMatchObject({ status: "capture_guidance_only", headline: "Check the selected arm raise", observations: [] });
    expect(result.captureGuidance.join(" ")).toContain(`torso from the ${detected}`);
    expect(result.captureGuidance.join(" ")).toContain(`select the ${detected} arm-raise protocol`);
  });

  it("withholds technique for an uncertain view and suggests a square camera angle", () => {
    const clip = fixture("squat", "front");
    for (const frame of clip.frames) {
      if (!frame.detected) continue;
      frame.landmarks[11].x -= 28 / clip.clip.widthPx;
      frame.landmarks[12].x += 28 / clip.clip.widthPx;
    }
    expect(run(clip).viewCheck.detectedView).toBe("uncertain");
    const result = evaluate(clip);
    expect(result).toMatchObject({ status: "capture_guidance_only", observations: [] });
    expect(result.captureGuidance.join(" ")).toContain("avoid a diagonal angle");
    expect(result.summary).toContain("still review rep timing");
  });

  it("blocks unusable tracking even with independently usable analysis", () => {
    const good = fixture("squat", "front");
    const empty: PoseExtractionResult = { ...good, frames: good.frames.map(({ frameIndex, timestampMs }) =>
      ({ frameIndex, timestampMs, detected: false, landmarks: [] })) };
    for (const analysis of [run(empty), run(good)]) {
      const result = evaluate(empty, analysis);
      expect(result).toMatchObject({ status: "capture_guidance_only", observations: [] });
      expect(result.captureGuidance.join(" ")).toContain("even light");
    }
  });

  it("returns capture instructions when the primary trace is inadequate", () => {
    const clip = fixture("squat", "front");
    obscure(clip, [23, 24], 45, 120);
    const analysis = run(clip);
    expect(analysis.reasons).toContain("insufficient_trace");
    expect(evaluate(clip, analysis).captureGuidance).toContain("Keep the moving joints in frame for the entire repetition.");
    expect(evaluate(clip, analysis)).toMatchObject({ status: "capture_guidance_only", observations: [] });
  });

  it.each([false, true])("requires a complete rep, partial-only=%s", partial => {
    const clip = partial ? fixture("squat", "front", { count: 65 }) : fixture("squat", "front", { motion: () => 0 });
    const result = evaluate(clip);
    expect(result).toMatchObject({ status: "limited", observations: [] });
    expect(result.summary.includes("Only partial reps")).toBe(partial);
    expect(result.summary).toContain("at least one complete rep");
    expect(result.suppressedCategories).toContainEqual(expect.objectContaining({ reason: "no_complete_rep" }));
  });

  it("keeps reliable measurements on a cautionary crop and offers a recording tip", () => {
    const clip = fixture("squat", "front");
    for (const frame of clip.frames) if (frame.detected) frame.landmarks[15].x = 0;
    expect(evaluatePoseQuality(clip).qualityStatus).toBe("caution");
    const result = evaluate(clip);
    expect(result.status).toBe("limited");
    expect(result.observations).toHaveLength(1);
    expect(result.captureGuidance.join(" ")).toContain("farther back");
  });

  it.each(["squat", "arm-raise"] as const)("suppresses signed %s trunk metrics when facing is unclear", movement => {
    const clip = fixture(movement, "side");
    for (const frame of clip.frames) if (frame.detected) frame.landmarks[0].x = frame.landmarks[8].x - 0.1;
    const result = evaluate(clip);
    expect(result.status).toBe("limited");
    expect(result.observations.length).toBeGreaterThan(0);
    expect(result.suppressedCategories).toEqual(expect.arrayContaining([expect.objectContaining({
      id: movement === "squat" ? "side_squat_forward_trunk_inclination" : "side_arm_raise_trunk_change", reason: "unknown_facing",
    })]));
    expect(result.captureGuidance.join(" ")).toContain("near foot");
  });
});

describe("squat rules", () => {
  it.each([false, true])("links front knee and signed hip reviews to their exact samples, mirrored=%s", mirror => {
    const clip = fixture("squat", "front", { mirror, shift: -18 });
    const result = evaluate(clip);
    const knee = observation(result, "front_squat_knee_medial_offset");
    const hip = observation(result, "front_squat_lateral_hip_shift");
    expect(knee?.severity).toBe("review");
    expect(knee?.detail).toContain("right knee");
    expect(knee?.evidence.find(item => item.metricLabel === "Right knee positional peak")?.observedValue).toBeCloseTo(15);
    expect(knee?.jumpTarget).toEqual({ timestampMs: 2000, repIndex: 1, label: "Rep 1 right knee offset" });
    expect(hip).toMatchObject({ severity: "review", title: "Hip position right of the ankle midpoint", jumpTarget: { timestampMs: 2000, repIndex: 1 } });
    expect(hip?.evidence.find(item => item.metricLabel === "Hip positional peak")?.observedValue).toBeCloseTo(-15);
    expect(result.suppressedCategories.map(entry => entry.id)).toEqual(["front_view_knee_flexion"]);
  });

  it("uses eligible squat phase peaks for review independently of chart highlights", () => {
    const clip = fixture("squat", "front", { count: 155 });
    const analysis = run(clip);
    peakValues(analysis, "leftKneeOffset", [10]);
    peakValues(analysis, "rightKneeOffset", [10]);
    analysis.highlights = [
      { seriesId: "leftKneeOffset", timestampMs: 0, frameIndex: 0, value: 50 },
      { seriesId: "rightKneeOffset", timestampMs: 5000, frameIndex: 150, value: 40 },
    ];
    expect(observation(evaluate(clip, analysis), "front_squat_knee_medial_offset")?.severity).toBe("neutral");
    analysis.highlights.push(...["rightKneeOffset", "leftKneeOffset"].map(seriesId =>
      ({ seriesId, timestampMs: 1967, frameIndex: 59, value: 12 })));
    expect(observation(evaluate(clip, analysis), "front_squat_knee_medial_offset")?.severity).toBe("neutral");
    peakValues(analysis, "leftKneeOffset", [10.01]);
    peakValues(analysis, "rightKneeOffset", [10.01]);
    const knee = observation(evaluate(clip, analysis), "front_squat_knee_medial_offset");
    expect(knee?.detail).toContain("your left knee");
    expect(knee?.jumpTarget).toMatchObject({ timestampMs: 2000, label: "Rep 1 left knee offset" });
    expect(knee?.recurrence?.[0]).toMatchObject({ affectedReps: 1, extremeValue: 10.01 });
    peakValues(analysis, "leftKneeOffset", [NaN]);
    const missing = evaluate(clip, analysis);
    expect(missing.suppressedCategories).toContainEqual(expect.objectContaining({ id: "front_squat_knee_medial_offset", reason: "missing_metric" }));
    expect(observation(missing, "front_squat_knee_medial_offset")?.evidence).toHaveLength(4);
  });

  it.each([1, 5])("distinguishes %d of 5 crossings of the same unrounded knee threshold", affected => {
    const clip = fixture("squat", "front", { count: 460, motion: i => motion(i % 90) });
    const analysis = run(clip);
    peakValues(analysis, "rightKneeOffset", Array.from({ length: 5 }, (_, index) => index < affected ? 10.01 : 10));
    const knee = observation(evaluate(clip, analysis), "front_squat_knee_medial_offset");
    expect(knee?.recurrence?.find(row => row.scope === "right")).toMatchObject({ affectedReps: affected,
      eligibleReps: 5, completedReps: 5, extremeValue: 10.01, medianValue: affected === 5 ? 10.01 : 10,
      evidence: { repIndex: 1, timestampMs: 2000 } });
  });

  it("keeps separate knee denominators when interruptions remove evidence from complete reps", () => {
    const clip = fixture("squat", "front", { count: 460, motion: i => motion(i % 90) });
    obscure(clip, [25]);
    obscure(clip, [26], 140, 160);
    const result = evaluate(clip);
    expect(observation(result, "front_squat_knee_medial_offset")?.recurrence).toMatchObject([
      { scope: "left", status: "unavailable", affectedReps: null, eligibleReps: 0, completedReps: 5 },
      { scope: "right", status: "available", affectedReps: 4, eligibleReps: 4, completedReps: 5 },
    ]);
    obscure(clip, [26]);
    const blocked = evaluate(clip);
    expect(observation(blocked, "front_squat_knee_medial_offset")).toBeUndefined();
    expect(blocked.suppressedCategories.find(({ id }) => id === "front_squat_knee_medial_offset")?.recurrence)
      .toMatchObject([{ eligibleReps: 0, affectedReps: null }, { eligibleReps: 0, affectedReps: null }]);
  });

  it("reviews constant medial knee position even with zero change and leaves 13 pp of inward change descriptive", () => {
    const staticPosition = frontSquatOffsets({ knee: () => 15 });
    const staticRule = observation(evaluate(staticPosition), "front_squat_knee_medial_offset");
    expect(staticRule).toMatchObject({ title: "Knee position inside the ankle", severity: "review" });
    expect(staticRule?.detail).toContain("inside your ankle");
    expect(staticRule?.evidence.find(item => item.metricLabel === "Left knee positional peak")?.observedValue).toBeCloseTo(15, 9);

    const inwardChange = frontSquatOffsets({ knee: i => -5 + 13 * motion(i) });
    const result = evaluate(inwardChange);
    expect(observation(result, "front_squat_knee_medial_offset")).toMatchObject({ severity: "neutral" });
    expect(result.observations.some(({ severity }) => severity === "review")).toBe(false);
  });

  it("describes static hip alignment relative to the ankles even when excursion is zero", () => {
    const clip = frontSquatOffsets({ hip: () => 12 });
    const hip = observation(evaluate(clip), "front_squat_lateral_hip_shift");
    expect(hip).toMatchObject({ title: "Hip position left of the ankle midpoint",
      detail: expect.stringContaining("matched standing"),
      cue: "Compare the center of your hips while standing and at the marked frame.",
      evidence: expect.arrayContaining([expect.objectContaining({ metricLabel: "Hip positional peak", unit: "%" })]),
      jumpTarget: { label: "Rep 1 hip offset" },
    });
    expect(hip?.evidence[0].observedValue).toBeCloseTo(12, 9);
    expect(JSON.stringify({ ...hip, id: undefined })).not.toMatch(/\bshift(?:ed|s|ing)?\b/i);
  });

  it.each([-10.01, -10, 10, 10.01])("compares the unrounded magnitude of hip displacement %s", value => {
    const clip = fixture("squat", "front");
    const analysis = run(clip);
    peakValues(analysis, "hipDisplacement", [value, 0, 0]);
    const hip = observation(evaluate(clip, analysis), "front_squat_lateral_hip_shift");
    expect(Boolean(hip)).toBe(Math.abs(value) > 10);
    if (hip) expect(hip.title).toContain(value > 0 ? "left" : "right");
  });

  it.each([[59.99, "Shallow"], [60, "Moderate"], [99.99, "Moderate"], [100, "Deep"]] as const)(
    "describes projected knee flexion of %s as %s", (value, band) => {
      const clip = fixture("squat", "side");
      const analysis = run(clip);
      peakValues(analysis, "kneeFlexion", [value, value, value]);
      const result = evaluate(clip, analysis);
      expect(observation(result, "side_squat_knee_flexion_range")).toMatchObject({ severity: "neutral", title: `${band} projected knee flexion` });
      expect(result.suppressedCategories.map(entry => entry.id)).toEqual(["side_view_bilateral_symmetry"]);
    },
  );

  it.each([45, 45.01])("uses forward peaks even when a larger backward peak exists, median=%s", median => {
    const clip = fixture("squat", "side");
    const analysis = run(clip);
    const trace = analysis.series.find(entry => entry.id === "trunkInclination")!;
    trace.smoothed = trace.timestampsMs.map(time => time === 1000 ? -80 : time === 5100 ? median + 2 : median);
    peakValues(analysis, "trunkInclination", [-80, median + 2, median]);
    const trunk = observation(evaluate(clip, analysis), "side_squat_forward_trunk_inclination");
    expect(trunk?.evidence[0].observedValue).toBe(median);
    expect(trunk?.severity).toBe(median > 45 ? "review" : "neutral");
    expect(trunk?.jumpTarget?.timestampMs).toBe(median > 45 ? 5100 : undefined);
    expect(trunk?.evidence[1]).toMatchObject({ observedValue: median + 2, sample: { repIndex: 2, timestampMs: 5100 } });
    expect(trunk?.recurrence?.[0]).toMatchObject({ affectedReps: median > 45 ? 3 : 1, eligibleReps: 3 });
  });

  it.each([
    { depths: [50, 58], range: 8, sd: 4, severity: "neutral" },
    { depths: [50, 60], range: 10, sd: 5, severity: "review" },
    { depths: [50, 50, 50, 50, 59], range: 9, sd: 3.6, severity: "review" },
    { depths: [50, null, 58, 95], partial: true, range: 8, sd: 4, severity: "neutral" },
  ])("reviews the range of reliable complete depths $depths and reports population SD", ({ depths, partial, range, sd, severity }) => {
    const clip = fixture("squat", "side", { count: 460, motion: i => motion(i % 90) });
    const analysis = run(clip);
    analysis.reps = analysis.reps.slice(0, depths.length);
    expect(analysis.reps).toHaveLength(depths.length);
    if (partial) analysis.reps[analysis.reps.length - 1].status = "partial";
    analysis.completeRepCount = analysis.reps.filter(({ status }) => status === "complete").length;
    const perRep = analysis.reps.map(({ repIndex, peakOrBottomMs }, i) => ({
      repIndex, value: depths[i], timestampMs: depths[i] === null ? null : peakOrBottomMs,
    }));
    const metrics = { hipDrop: 54, depthRange: range, depthSD: sd };
    analysis.summaryMetrics = analysis.summaryMetrics.map(entry => {
      if (entry.id !== "hipDrop" && entry.id !== "depthRange" && entry.id !== "depthSD") return entry;
      return { ...entry, status: "available", value: metrics[entry.id], repValues: perRep };
    });
    const depth = observation(evaluate(clip, analysis), "side_squat_depth_consistency");
    expect(depth).toMatchObject({ severity, evidence: [
      { observedValue: range, unit: "pp", ruleDescription: "Review above 8 pp." },
      { observedValue: sd, unit: "pp", ruleDescription: "Population standard deviation across reliable complete reps." },
      { metricLabel: "Shallowest rep", sample: { repIndex: 1, timestampMs: 2000 } },
      { metricLabel: "Deepest rep", observedValue: 50 + range,
        sample: expect.objectContaining({ timestampMs: expect.any(Number) }) },
    ] });
  });

  it("withholds depth consistency with one complete rep and retains the descriptive observations", () => {
    const result = evaluate(fixture("squat", "side", { count: 155 }));
    expect(result.status).toBe("limited");
    expect(observation(result, "side_squat_knee_flexion_range")).toBeDefined();
    expect(observation(result, "side_squat_depth_consistency")).toBeUndefined();
    expect(result.suppressedCategories).toContainEqual(expect.objectContaining({ id: "side_squat_depth_consistency", reason: "too_few_reps" }));
  });
});

describe("arm-raise rules", () => {
  it("reports bilateral elevation and links both directional differences to the exact left peak", () => {
    const result = evaluate(fixture("arm-raise", "front"));
    expect(observation(result, "front_arm_raise_bilateral_elevation")?.evidence[0].observedValue).toBeCloseTo(156);
    expect(observation(result, "front_arm_raise_peak_elevation_difference")).toMatchObject({ title: "Left arm reached higher", jumpTarget: { timestampMs: 2200, repIndex: 1 } });
    expect(observation(result, "front_arm_raise_peak_timing_offset")).toMatchObject({ title: "Left arm peaked later", jumpTarget: { timestampMs: 2200, repIndex: 1 } });
    expect(result.suppressedCategories).toEqual([]);
  });

  it("gates only affected comparisons, then withholds both when all wrists are obscured", () => {
    const clip = fixture("arm-raise", "front");
    obscure(clip, [15], 40, 80);
    const result = evaluate(clip);
    expect(result.status).toBe("limited");
    expect(observation(result, "front_arm_raise_bilateral_elevation")?.detail).toContain("Wrist visibility was reduced");
    expect(observation(result, "front_arm_raise_peak_elevation_difference")?.jumpTarget?.timestampMs).toBe(5200);
    expect(observation(result, "front_arm_raise_peak_elevation_difference")?.recurrence?.[0]).toMatchObject({
      completedReps: 3, eligibleReps: 2, affectedReps: 2, sideEligibleReps: { left: 2, right: 3 },
      evidence: { pairedPeakTimesMs: { left: 5200, right: 5000 } },
    });
    obscure(clip, [15]);
    const all = evaluate(clip);
    expect(all.observations.map(item => item.id)).toEqual(["front_arm_raise_bilateral_elevation"]);
    expect(all.suppressedCategories.map(entry => [entry.id, entry.reason])).toEqual([
      ["front_arm_raise_peak_elevation_difference", "wrist_visibility"], ["front_arm_raise_peak_timing_offset", "wrist_visibility"],
    ]);
    expect(all.captureGuidance.join(" ")).toContain("wrists in frame");
    expect(all.suppressedCategories[0].recurrence?.[0]).toMatchObject({ eligibleReps: 0, affectedReps: null,
      sideEligibleReps: { left: 0, right: 3 } });
  });

  it.each([[10, 150, false], [10.01, 151, true]] as const)("compares height %s and timing %s", (height, time, review) => {
    const clip = fixture("arm-raise", "front");
    const analysis = run(clip);
    peakValues(analysis, "leftArmElevation", [150, 150, 150]);
    peakValues(analysis, "rightArmElevation", [150 + height, 150 + height, 150 + height]);
    const peaks = analysis.summaryMetrics.find(entry => entry.id === "rightArmElevation")!.repValues;
    peaks.forEach((peak, index) => { peak.timestampMs = [2200, 5200, 8200][index] + time; });
    const result = evaluate(clip, analysis);
    for (const [id, title] of [["front_arm_raise_peak_elevation_difference", "Right arm reached higher"],
      ["front_arm_raise_peak_timing_offset", "Right arm peaked later"]] as const) {
      const item = observation(result, id);
      if (review) expect(item).toMatchObject({ title, jumpTarget: { timestampMs: 2351, repIndex: 1 } });
      else expect(item).toBeUndefined();
    }
  });

  it.each([-15.01, -15, 15, 15.01])("compares signed trunk change %s at the arm peak", delta => {
    const clip = fixture("arm-raise", "side", { near: "left", lean: i => 25 * motion(i) });
    obscure(clip, [15], 40, 80);
    const analysis = run(clip);
    const trace = analysis.series.find(entry => entry.id === "trunkChange")!;
    trace.smoothed = trace.timestampsMs.map(time => [2000, 5000, 8000].includes(time) ? delta : 38);
    const result = evaluate(clip, analysis);
    const elevation = observation(result, "side_arm_raise_near_arm_elevation");
    const trunk = observation(result, "side_arm_raise_trunk_change");
    expect(elevation?.title).toContain("left");
    expect(elevation?.detail).toContain("Wrist visibility was reduced");
    expect(elevation?.evidence[0].observedValue).toBeCloseTo(162);
    expect(result.suppressedCategories.map(entry => entry.id)).toEqual(["side_view_far_arm_comparison"]);
    if (Math.abs(delta) <= 15) expect(trunk).toBeUndefined();
    else expect(trunk).toMatchObject({ title: delta < 0 ? "Backward lean at peak reach" : "Forward shift at peak reach",
      jumpTarget: { timestampMs: 2000, repIndex: 1 }, evidence: [{ observedValue: delta }],
      recurrence: [{ extremeValue: delta, evidence: { timestampMs: 2000, repIndex: 1 } }] });
  });
});

it("keeps input stable and uses versioned custom rules independent of the Day 3 highlights", () => {
  const clip = fixture("squat", "front");
  const analysis = run(clip);
  analysis.highlights = [];
  const previous = structuredClone(analysis);
  const config = { ...defaultAssessmentRules, medialKneeOffsetPct: 20 };
  const result = evaluate(clip, analysis, config);
  expect(result).toEqual(evaluate(clip, analysis, config));
  expect(result.rulesVersion).toBe("8.6");
  expect(observation(result, "front_squat_knee_medial_offset")).toMatchObject({ severity: "neutral" });
  expect(observation(evaluate(clip, analysis), "front_squat_knee_medial_offset")).toMatchObject({ severity: "review" });
  expect(analysis).toEqual(previous);
});

it("keeps every protocol’s generated observations, cues, headlines and scope notes within the language guardrail", () => {
  for (const movement of ["squat", "arm-raise"] as const) for (const view of ["front", "side"] as const) {
    const strong = fixture(movement, view, { shift: 20, lean: index => 50 * motion(index) });
    const neutral = fixture(movement, view, { motion: () => 0 });
    const mismatched = { ...strong, clip: { ...strong.clip, requestedView: view === "front" ? "side" as const : "front" as const } };
    expect(evaluate(strong).observations.length).toBeGreaterThan(0);
    expect(evaluate(neutral).status).toBe("limited");
    expect(evaluate(mismatched).observations).toEqual(movement === "squat" ? evaluate(strong).observations : []);
  }
});

it("blocks the scope wording outside the disclaimer along with diagnostic, risk, fault and muscle claims", () => {
  const blocked = [allowedScope, "This suggests patellofemoral pain", "High risk of injury", "Movement fault",
    "Weak glutes", "Tight hip flexors", "Underactive quadriceps"];
  expect(blocked.filter(forbiddenCopy)).toEqual(blocked);
});

it.each(["front", "side"] as const)("keeps wrist-only warnings out of %s squat guidance", view => {
  const clip = fixture("squat", view);
  obscure(clip, [13, 14, 15, 16]);
  expect(evaluatePoseQuality(clip).qualityStatus).toBe("caution");
  expect(evaluate(clip)).toMatchObject({ status: "assessed", captureGuidance: [] });
});
