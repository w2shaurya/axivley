/**
 * Checks Axivley's scoring, timing matches, rule outcomes and aggregation across primary and
 * cross-view requests.
 */

// @vitest-environment node
import { expect, test } from "vitest";
import { frontReviewFixture, frontSquatOffsets, obscure } from "@/lib/biomechanics/__tests__/fixtures";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import { buildPoseExport } from "./exportPose";
import { events, parseAnnotationManifest, type BenchmarkCase, type RepTiming } from "./manifest";
import { parsePoseExport } from "./readPose";
import { replayParityCase } from "./parity";
import { formatBenchmarkMarkdown } from "./report";
import { aggregateBenchmarks, buildBenchmarkReport, failedBenchmarkCase, runBenchmarkCase, scoreBenchmarkCase } from "./run";
import { runSyntheticBenchmark, syntheticBenchmarkCases, verifySyntheticBenchmark } from "./synthetic";
import { fixture, motion } from "./synthetic-pose";
import { scoreTiming } from "./timing";

const timing = (startMs: number, peakOrBottomMs: number, endMs: number): RepTiming => ({ startMs, peakOrBottomMs, endMs });
const ready: BenchmarkCase = {
  clipId: "DEV_01", posePath: "front/pose.json", requestedProtocol: "squat-front", expectedEffectiveProtocol: "squat-front",
  expectedViewStatus: "matched", completeRepCount: null, reps: null, tags: ["clean"],
};
const manifest = (...cases: unknown[]) => ({ schemaVersion: "annotations.v1", cases });

function frontCase(input: ReturnType<typeof frontReviewFixture>) {
  return runBenchmarkCase(ready, buildPoseExport(input, evaluatePoseQuality(input)));
}

test("reports the crossing rep and same-frame change separately from the median and hip excursion", () => {
  const report = buildBenchmarkReport([frontCase(frontReviewFixture())]);
  const { frontSquat, summaryMetrics } = (JSON.parse(JSON.stringify(report)) as typeof report).clips[0];
  if (!frontSquat) throw new Error("Expected front squat measurements.");
  const right = frontSquat.knees.right;
  expect(right.events.map(event => event.offsetPct)).toEqual([
    expect.closeTo(10.8), expect.closeTo(9.5), expect.closeTo(8.5),
  ]);
  expect(right).toMatchObject({
    medianOffsetPct: expect.closeTo(9.5), thresholdPct: 10, eligibleReps: 3, crossingReps: 1,
    trigger: { repIndex: 1, timestampMs: 2000, offsetPct: expect.closeTo(10.8),
      change: { status: "available", changePp: expect.closeTo(10.8) } },
  });
  expect(right.peak).toEqual(right.trigger);
  expect(right.peak?.offsetPct).toBe(summaryMetrics.find(m => m.id === "rightKneeOffset")?.repValues[0].value);
  expect(frontSquat.hip).toMatchObject({
    trigger: { timestampMs: 1800, change: { changePp: expect.closeTo(1) } },
    maxExcursion: { repIndex: 2, timestampMs: 5400, changePp: expect.closeTo(-4) },
  });
  const markdown = formatBenchmarkMarkdown(report);
  expect(markdown).toContain("| Right knee | 9.5% | 10.8% | 1 | 2000 | > 10% | 3 | 1 | 10.8 pp |");
  expect(markdown).toContain("| 13% | 1 | 1800 | > 10% | 3 | 3 | 1 pp |");
  expect(markdown).toContain("Largest hip excursion from standing -4 pp in rep 2 at 5400 ms.");
});

test("distinguishes no trigger, missing standing reference and a measured zero", () => {
  const within = frontCase(frontSquatOffsets());
  expect(within.neutralObservations).toMatchObject([{ id: "front_squat_knee_medial_offset" }]);
  expect(within.reviewObservations).toEqual([]);
  expect(within.withinBandNoObservation).toMatchObject([{ id: "front_squat_lateral_hip_shift" }]);
  expect(within.frontSquat?.hip).toMatchObject({ trigger: null, crossingReps: 0 });
  const input = frontReviewFixture();
  obscure(input, [26], 0, 15);
  const missing = frontCase(input);
  expect(missing.frontSquat?.knees.right.trigger?.change).toEqual({
    status: "unavailable", changePp: null, reason: "missing_reference",
  });
  expect(missing.measurementAvailability.unavailable).toEqual(["rightKneeInwardChange", "rightKneeNeutralAlignment"]);
  const zero = frontCase(frontSquatOffsets({ hip: () => 12 }));
  expect(zero.frontSquat?.hip.trigger?.change).toEqual({ status: "available", changePp: 0 });
  const markdown = formatBenchmarkMarkdown(buildBenchmarkReport([within, missing, zero]));
  expect(markdown).toContain("| Hip | 0% | 0% | — | — | > 10% | 3 | 0 | — |");
  expect(markdown).toContain("| Right knee | 9.5% | 10.8% | 1 | 2000 | > 10% | 3 | 1 | unavailable |");
  expect(markdown).toContain("| Hip | 12% | 12% | 1 | 2000 | > 10% | 3 | 3 | 0 pp |");
  expect(markdown).toContain("Unavailable 2 (rightKneeInwardChange, rightKneeNeutralAlignment)");
});

test("reconciles outcomes across requests, primary clips and cross-view cases", () => {
  const report = runSyntheticBenchmark();
  expect(report.aggregate.outcomeTotals).toEqual({
    neutralObservations: 10, reviewObservations: 4, withinBandNoObservation: 3,
    availableMeasurements: 52, unavailableMeasurements: 7, ruleSuppressions: 18,
    suppressionsByReason: { view: 9, capture: 7, no_complete_rep: 2 },
    partialSuppressions: 0, applicableSuppressions: 9, applicableRules: 26,
  });
  expect(report.uniqueClips.outcomeTotals.applicableRules).toBe(16);
  expect(report.crossViewRequests.outcomeTotals.applicableRules).toBe(10);

  const markdown = formatBenchmarkMarkdown(report);
  expect(markdown).toContain("Neutral observations 10. Review observations 4. Within band without observation 3.");
  expect(markdown).toContain("Summary measurements available 52, unavailable 7.");
  expect(markdown).toContain("Rule suppressions 18 (view 9, capture 7, no_complete_rep 2).");
  expect(markdown).toContain("Applicable rules 26 = 10 neutral + 4 review + 3 within band without observation + 9 suppressed.");
});

test("tracks a silent side arm trunk rule at peak reach", () => {
  const input = fixture("arm-raise", "side", { lean: () => 0 });
  const clip = runBenchmarkCase(syntheticBenchmarkCases()[8].entry, buildPoseExport(input, evaluatePoseQuality(input)));
  expect(clip.withinBandNoObservation).toMatchObject([{ id: "side_arm_raise_trunk_change", threshold: 15,
    recurrence: { eligibleReps: 3, affectedReps: 0 } }]);
  expect(formatBenchmarkMarkdown(buildBenchmarkReport([clip]))).toContain("side_arm_raise_trunk_change within band.");
});

test("keeps a partial knee suppression and tracks both silent front arm comparisons", () => {
  const squat = frontReviewFixture();
  obscure(squat, [25]);
  const arm = fixture("arm-raise", "front");
  for (const frame of arm.frames) {
    for (const index of [13, 15]) {
      const other = frame.landmarks[index + 1];
      frame.landmarks[index].x = 1 - other.x;
      frame.landmarks[index].y = other.y;
    }
  }
  const raise = runBenchmarkCase(syntheticBenchmarkCases()[7].entry, buildPoseExport(arm, evaluatePoseQuality(arm)));
  expect(raise.withinBandNoObservation.map(item => item.id)).toEqual([
    "front_arm_raise_peak_elevation_difference", "front_arm_raise_peak_timing_offset",
  ]);
  const report = buildBenchmarkReport([frontCase(squat), raise]);
  expect(report.aggregate.outcomeTotals).toMatchObject({
    neutralObservations: 1, reviewObservations: 2, withinBandNoObservation: 2,
    ruleSuppressions: 2, suppressionsByReason: { view: 1, missing_metric: 1 },
    partialSuppressions: 1, applicableSuppressions: 0, applicableRules: 5,
  });
  expect(formatBenchmarkMarkdown(report)).toContain("front_squat_knee_medial_offset [missing_metric, partial]");
});

test("accepts blank references and one clip under two different view requests", () => {
  const adapted = { ...ready, requestedProtocol: "squat-side", expectedViewStatus: "adapted" };
  const input = manifest(ready, adapted);
  expect(parseAnnotationManifest(input)).toEqual(input);
  expect(() => parseAnnotationManifest(manifest(ready, ready))).toThrow("Duplicate clip and protocol");
  expect(() => parseAnnotationManifest(manifest(ready, { ...adapted, posePath: "other.json" }))).toThrow("Conflicting pose paths");
});

test("accepts an arm conflict with no effective protocol and keeps legacy arm expectations readable", () => {
  const entry = { ...ready, requestedProtocol: "raise-front", expectedEffectiveProtocol: null, expectedViewStatus: "conflict" };
  const legacy = { ...entry, requestedProtocol: "raise-side", expectedEffectiveProtocol: "raise-front", expectedViewStatus: "adapted" };
  expect(parseAnnotationManifest(manifest(entry, legacy))).toEqual(manifest(entry, legacy));
  expect(() => parseAnnotationManifest(manifest({ ...entry, expectedEffectiveProtocol: "raise-side" }))).toThrow("Invalid annotation case 1");
  expect(() => parseAnnotationManifest(manifest({ ...entry, requestedProtocol: "squat-front" }))).toThrow("Invalid annotation case 1");
});

test("validates known views while accepting blank draft references and the held-out alias", () => {
  const known = { ...ready, actualView: "side" };
  expect(() => parseAnnotationManifest(manifest(known))).toThrow("Invalid annotation case 1");
  const draft = { ...known, expectedViewStatus: null, expectedEffectiveProtocol: null };
  const held = { ...draft, clipId: "SQ_HO_01" };
  expect(() => parseAnnotationManifest(manifest(held))).toThrow("explicit held-out split");
  expect(() => parseAnnotationManifest(manifest({ ...held, split: "tuning" }))).toThrow("conflicts with the catalog");
  expect(parseAnnotationManifest(manifest({ ...held, split: "held_out" })).cases[0].split).toBe("held-out");
  expect(parseAnnotationManifest(manifest({ ...known, actualView: null })).cases[0].actualView).toBeUndefined();
  const adapted = { ...known, expectedViewStatus: "adapted", expectedEffectiveProtocol: "squat-side" };
  const arm = { ...known, requestedProtocol: "raise-front", expectedViewStatus: "conflict", expectedEffectiveProtocol: null };
  const oblique = { ...draft, actualView: "oblique", expectedViewStatus: "uncertain" };
  for (const entry of [adapted, arm, oblique]) expect(parseAnnotationManifest(manifest(entry)).cases[0]).toEqual(entry);
  expect(() => parseAnnotationManifest(manifest({ ...arm, expectedViewStatus: "adapted", expectedEffectiveProtocol: "raise-side" })))
    .toThrow("Invalid annotation case 1");
});

test("accepts optional annotations and unextracted cases, and validates roles and split membership", () => {
  const annotated = { ...ready, posePath: null, completeRepCount: 2, countEligible: true, caseRole: "primary",
    split: "held-out", condition: "cropped", actualView: "front", referenceQualityClass: "caution",
    referenceQualityEligible: true, captureProvenance: { widthPx: 1080, heightPx: 1920, durationS: 5, nominalFps: 30 } };
  const repeat = { ...annotated, requestedProtocol: "squat-side", expectedViewStatus: null,
    expectedEffectiveProtocol: null, caseRole: "cross-view" };
  expect(parseAnnotationManifest(manifest(repeat, annotated))).toEqual(manifest(repeat, annotated));
  expect(() => parseAnnotationManifest(manifest({ ...repeat, split: "tuning" }, annotated))).toThrow("Conflicting splits");
  expect(() => parseAnnotationManifest(manifest({ ...repeat, caseRole: "primary" }, annotated))).toThrow("one primary");
  expect(() => parseAnnotationManifest(manifest(repeat))).toThrow("one primary");
});

test.each([
  { posePath: "../pose.json" }, { posePath: "C:/pose.json" }, { posePath: "/pose.json" }, { posePath: "sub\\..\\pose.json" },
  { tags: ["unknown"] }, { expectedViewStatus: "adapted" }, { expectedEffectiveProtocol: "raise-front" },
  { completeRepCount: -1 }, { completeRepCount: 2, reps: [timing(0, 5, 10)] },
  { reps: [timing(0, 10, 9)] }, { reps: [timing(0, 5, 10), timing(9, 12, 20)] },
  { expectedViewStatus: null }, { caseRole: "other" }, { countEligible: 1 }, { referenceQualityClass: "unknown" },
  { captureProvenance: { widthPx: 0 } },
])("rejects invalid annotation fields %j", changes => {
  expect(() => parseAnnotationManifest(manifest({ ...ready, ...changes }))).toThrow("Invalid annotation case 1");
});

test("rejects malformed exported samples without requiring frame-count parity with the source video", () => {
  const { pose } = syntheticBenchmarkCases()[0];
  expect(parsePoseExport(pose).frames).toHaveLength(pose.clip.sampledFrameCount);
  const modified = structuredClone(pose);
  modified.frames[1].timestampMs = modified.frames[0].timestampMs;
  expect(() => parsePoseExport(modified)).toThrow("must increase");
  modified.frames[1].landmarks.pop();
  expect(() => parsePoseExport(modified)).toThrow("invalid metadata or frames");
});

test("counts failed pose inputs without inventing measurements or matching a refusal", () => {
  const entry = { ...ready, completeRepCount: 1, reps: [timing(100, 200, 300)] };
  const cases = [
    failedBenchmarkCase({ ...entry, posePath: null }, "unextracted"),
    failedBenchmarkCase(entry, "pose_missing"),
    failedBenchmarkCase({ ...entry, countEligible: false }, "pose_unreadable"),
    runBenchmarkCase(entry, {}),
  ];
  const { aggregate } = JSON.parse(JSON.stringify(buildBenchmarkReport(cases))) as ReturnType<typeof buildBenchmarkReport>;
  expect(aggregate.failedInputs).toBe(4);
  expect(aggregate.failedInputsByReason).toEqual({ pose_path_missing: 1, pose_missing: 1, pose_unreadable: 1, pose_invalid: 1 });
  expect(aggregate.failures).toEqual({ unextracted: 1, pose_missing: 1, pose_unreadable: 1, pose_invalid: 1 });
  expect(aggregate.outcomeTotals).toMatchObject({
    neutralObservations: 0, reviewObservations: 0, ruleSuppressions: 0, withinBandNoObservation: 0,
    availableMeasurements: 0, unavailableMeasurements: 0, applicableRules: 0,
  });
  expect(aggregate.count).toMatchObject({ annotated: 3, scored: 0, unavailable: 3, matching: 0, mae: null });
  expect(aggregate.countByExpectation.expectedToWithhold).toMatchObject({ cases: 1, matching: 0, completed: 0 });
  expect(aggregate.timing).toMatchObject({ annotatedCases: 4, coveredCases: 0, matched: 0, unmatchedExpected: 4 });
});

test("reports invalid pose data as a failure and rejects contradictory references for valid input", () => {
  const { pose } = syntheticBenchmarkCases()[0];
  expect(runBenchmarkCase(ready, {})).toMatchObject({ outcome: "failed", failureReason: "pose_invalid", qualityStatus: null });
  expect(() => runBenchmarkCase({ ...ready, reps: [timing(10, 100, 100_000)] }, pose)).toThrow("ends after the clip");
  expect(() => runBenchmarkCase({ ...ready, requestedProtocol: "raise-front" }, pose)).toThrow("movement differs");
});

test("breaks down expected counts and refusals without changing pooled count or timing denominators", () => {
  const fixtures = syntheticBenchmarkCases();
  const counted = fixtures[0];
  const refusal = fixtures[9];
  const reports = [
    runBenchmarkCase(counted.entry, counted.pose),
    failedBenchmarkCase(counted.entry, "attempt_missing"),
    runBenchmarkCase({ ...refusal.entry, completeRepCount: 3 }, refusal.pose),
    failedBenchmarkCase(refusal.entry, "attempt_failed"),
    runBenchmarkCase({ ...counted.entry, countEligible: false, completeRepCount: 1, reps: null }, counted.pose),
  ];
  const result = aggregateBenchmarks(reports);
  expect(result.failedInputs).toBe(2);
  expect(result.failedInputsByReason).toEqual({ attempt_missing: 1, attempt_failed: 1 });
  for (const clip of [reports[1], reports[3]]) {
    expect(clip).toMatchObject({
      completeRepCount: null, countError: null, effectiveProtocol: null, viewCheck: null, assessmentStatus: null,
      frontSquat: null, reviewObservations: [], neutralObservations: [], withinBandNoObservation: [],
      ruleSuppressions: [], applicableRules: 0, measurementAvailability: { available: [], unavailable: [] },
    });
  }
  expect(reports[4]).toMatchObject({ referenceCountEligible: false, expectedCount: null, countError: null });
  expect(reports[1]).toMatchObject({ expectedCount: 3, countError: null, timingCovered: false });
  expect(result.count).toEqual({ annotated: 3, matching: 1, rate: 1 / 3, scored: 1, unavailable: 2, mae: 0 });
  expect(result.countByExpectation).toEqual({
    expectedToCount: { cases: 2, matching: 1, annotated: 2, completed: 1, returned: 1, maeCases: 1, mae: 0 },
    expectedToWithhold: { cases: 3, matching: 1, annotated: 3, completed: 2, returned: 1, maeCases: 1, mae: 2 },
  });
  expect(result.timing).toMatchObject({ annotatedCases: 2, coveredCases: 1, matched: 3, referenceReps: 6,
    signedMs: { startMs: { mean: 0, median: 0 } } });
  if (!("reps" in counted.entry)) throw new Error("Expected a timing fixture.");
  const reps = counted.entry.reps.map(({ startMs, peakOrBottomMs, endMs }) =>
    timing(startMs - 10, peakOrBottomMs + 20, endMs));
  const report = buildBenchmarkReport([runBenchmarkCase({ ...counted.entry, reps }, counted.pose)]);
  expect(report.aggregate.timing.signedMs).toEqual({
    startMs: { mean: 10, median: 10 }, peakOrBottomMs: { mean: -20, median: -20 }, endMs: { mean: 0, median: 0 },
  });
  expect(formatBenchmarkMarkdown(report)).toContain("10 / -20 / 0 | 10 / 20 / 0");
});

test("pairs overlapping reps in order, skips extras, and scores signed ms and approximate frame errors", () => {
  const predictions = [timing(0, 10, 20), timing(110, 190, 285), timing(410, 530, 625)];
  const references = [timing(100, 200, 300), timing(400, 500, 600), timing(700, 750, 800)];
  const score = scoreTiming(predictions, references, 20);
  expect(score.pairs.map(({ predictedIndex, expectedIndex }) => [predictedIndex, expectedIndex])).toEqual([[1, 0], [2, 1]]);
  expect(score).toMatchObject({ unmatchedPredicted: 1, unmatchedExpected: 1, events: {
    startMs: { ms: { mae: 10, medianAbsoluteError: 10, maxAbsoluteError: 10 } },
    peakOrBottomMs: { ms: { mae: 20, medianAbsoluteError: 20, maxAbsoluteError: 30 } },
    endMs: { approximateFrames: { mae: 0.4, medianAbsoluteError: 0.4, maxAbsoluteError: 0.5 } },
  } });
  expect(score.pairs[0].errors.peakOrBottomMs).toEqual({ errorMs: -10, errorFrames: -0.2 });
});

test("maximizes overlap matches before minimizing the total turning-point error", () => {
  const predictions = [timing(5, 80, 99), timing(99, 100, 199), timing(300, 355, 400), timing(400, 420, 500)];
  const references = [timing(0, 99, 101), timing(101, 140, 200), timing(350, 410, 490)];
  const score = scoreTiming(predictions, references, 30);
  expect(score.pairs.map(({ predictedIndex, expectedIndex }) => [predictedIndex, expectedIndex])).toEqual([[0, 0], [1, 1], [3, 2]]);
  expect(scoreTiming([timing(0, 10, 20)], [timing(20, 30, 40)], 30)).toMatchObject({
    unmatchedPredicted: 1, unmatchedExpected: 1, pairs: [], events: { startMs: { ms: { mae: null } } },
  });
});

test("the weak overlap boundary is strict and approximate frames use the matched case rate", () => {
  const score = scoreTiming([timing(0, 30, 50), timing(100, 110, 149)], [timing(0, 20, 100), timing(100, 120, 200)], 25);
  expect(score.pairs.map(({ temporalIou, weakOverlap }) => [temporalIou, weakOverlap])).toEqual([[0.5, false], [0.49, true]]);
  expect(score.pairs[0].errors.peakOrBottomMs).toEqual({ errorMs: 10, errorFrames: 0.25 });
});

test("aggregates eligible count errors and reports unavailable predictions and unannotated clips separately", () => {
  const { entry, pose } = syntheticBenchmarkCases()[0];
  const missing = structuredClone(pose);
  missing.frames = missing.frames.map(({ frameIndex, timestampMs }) => ({ frameIndex, timestampMs, detected: false, landmarks: [] }));
  const clips = [
    runBenchmarkCase(entry, pose),
    runBenchmarkCase({ ...entry, completeRepCount: 4, reps: null }, pose),
    runBenchmarkCase(entry, missing),
    runBenchmarkCase({ ...entry, completeRepCount: null, reps: null }, pose),
  ];
  expect(clips.map(clip => clip.countError)).toEqual([0, -1, null, null]);
  expect(aggregateBenchmarks(clips)).toMatchObject({
    matches: { view: { matching: 3, annotated: 4, rate: 0.75 }, facingDirection: { annotated: 0, rate: null } },
    count: { matching: 1, annotated: 3, rate: 1 / 3, scored: 2, mae: 0.5, unavailable: 1 },
    timing: { annotatedCases: 2, matched: 3, unmatchedExpected: 3, unmatchedPredicted: 0 },
  });
});

test("hand-calculated scoring keeps failed attempts and separates clips from repeated requests", () => {
  const { entry, pose } = syntheticBenchmarkCases()[0];
  const baseline = runBenchmarkCase(entry, pose);
  if (baseline.outcome !== "completed") throw new Error("Expected valid synthetic data.");
  const refs = [timing(100, 200, 300), timing(500, 600, 700), timing(800, 900, 1000)];
  const rep = (times: RepTiming, index: number) => ({ ...times, repIndex: index + 1,
    durationMs: times.endMs - times.startMs, peakValue: 30, status: "complete" as const });
  const primaryEntry = { ...ready, clipId: "SCORE_A", completeRepCount: 3, reps: refs, countEligible: true,
    caseRole: "primary", referenceQualityClass: "usable" } satisfies BenchmarkCase;
  const primary = scoreBenchmarkCase(primaryEntry, { ...baseline, sampleFps: 20, completeRepCount: 2,
    reps: [timing(160, 190, 400), timing(1100, 1200, 1300)].map(rep) });
  const repeated = scoreBenchmarkCase({ ...primaryEntry, requestedProtocol: "squat-side", expectedViewStatus: "adapted",
    caseRole: "cross-view" }, { ...baseline, sampleFps: 20, completeRepCount: 3, reps: refs.map(rep),
    viewCheck: { ...baseline.viewCheck, requestedView: "side", status: "adapted", detectedView: "front",
      effectiveView: "front", effectiveProtocol: "squat-front", metricEligibility: "protocol" } });
  const failed = failedBenchmarkCase({ ...ready, clipId: "SCORE_B", posePath: null, completeRepCount: 1,
    reps: [refs[0]], referenceQualityEligible: false, referenceQualityClass: "unusable" }, "unextracted");
  const report = buildBenchmarkReport([repeated, failed, primary]);

  expect(primary.timing?.pairs).toEqual([{
    predictedIndex: 0, expectedIndex: 0, temporalIou: 7 / 15, weakOverlap: true,
    errors: { startMs: { errorMs: 60, errorFrames: 1.2 }, peakOrBottomMs: { errorMs: -10, errorFrames: -0.2 },
      endMs: { errorMs: 100, errorFrames: 2 } },
  }]);
  expect(report.uniqueClips).toMatchObject({
    caseCount: 2, count: { matching: 0, annotated: 2, scored: 1, mae: 1, unavailable: 1 },
    failures: { unextracted: 1 },
    timing: { annotatedCases: 2, coveredCases: 1, matched: 1, referenceReps: 4, predictedReps: 2,
      unmatchedExpected: 3, unmatchedPredicted: 1 },
    confusion: { view: { matrix: { matched: { matched: 1, unavailable: 1 } } } },
    quality: { acceptance: { matching: 1, annotated: 2, matrix: { rejected: { unavailable: 1 }, accepted: { accepted: 1 } } },
      classes: { matrix: { unusable: { unavailable: 1 }, usable: { usable: 1 } } } },
  });
  expect(report.aggregate).toMatchObject({
    caseCount: 3, count: { matching: 1, annotated: 3, scored: 2, mae: 0.5, unavailable: 1 },
    timing: { annotatedCases: 3, coveredCases: 2, matched: 4, referenceReps: 7, predictedReps: 5,
      unmatchedExpected: 3, unmatchedPredicted: 1, overlap: { weakMatches: 1, median: 1, minimum: 7 / 15 },
      events: {
        startMs: { ms: { mae: 15, medianAbsoluteError: 0, maxAbsoluteError: 60 } },
        peakOrBottomMs: { ms: { mae: 2.5, medianAbsoluteError: 0, maxAbsoluteError: 10 } },
        endMs: { approximateFrames: { mae: 0.5, medianAbsoluteError: 0, maxAbsoluteError: 2 } },
      },
    },
  });
  expect(report.aggregate.timing.overlap.mean).toBeCloseTo(13 / 15);
  expect(report.crossViewRequests.count).toMatchObject({ matching: 1, annotated: 1 });
  expect(formatBenchmarkMarkdown(report)).toContain("Count MAE 0.500 reps with coverage 2/3");
  expect(formatBenchmarkMarkdown(report)).toContain("| matched | unavailable | 1 |");
});

test("keeps unknown labels, explicitly ineligible references, and verified zeros distinct", () => {
  const { entry, pose } = syntheticBenchmarkCases().find(item => item.entry.clipId === "SYN_STATIC")!;
  const unknown = { ...ready, posePath: null, expectedViewStatus: null, expectedEffectiveProtocol: null } satisfies BenchmarkCase;
  const clips = [failedBenchmarkCase(unknown, "pose_missing"),
    runBenchmarkCase({ ...entry, countEligible: false }, pose), runBenchmarkCase(entry, pose)];
  expect(aggregateBenchmarks(clips)).toMatchObject({
    count: { matching: 1, annotated: 1, scored: 1, mae: 0 },
    timing: { annotatedCases: 2, referenceReps: 0, predictedReps: 0, overlap: { mean: null } },
    confusion: { effectiveProtocol: { matching: 2, annotated: 2 } },
  });
  const blocked = failedBenchmarkCase({ ...unknown, expectedViewStatus: "uncertain" }, "pose_unreadable");
  expect(aggregateBenchmarks([blocked]).confusion.effectiveProtocol).toMatchObject({
    matching: 0, annotated: 1, matrix: { none: { unavailable: 1 } },
  });
});

test("matches live review and offline replay on refined intervals, measurements and evidence", () => {
  const input = frontReviewFixture();
  const { analysis, assessment, quality } = reviewExtraction(input);
  const pose = JSON.parse(JSON.stringify(buildPoseExport(input, quality)));
  const replay = replayParityCase(ready, pose);
  expect(replay.reps).toEqual(analysis.reps);
  expect(replay.reps[0]).toMatchObject(timing(800, 2000, 3200));
  expect(replay.summaryMetrics).toEqual(analysis.summaryMetrics);
  expect(replay.frontSquat).toEqual(assessment.frontSquat);
  expect(replay.observations.length).toBeGreaterThan(0);
  expect(assessment.observations).toMatchObject(replay.observations);
  const scored = runBenchmarkCase({ ...ready, reps: analysis.reps }, pose);
  expect(scored.reps).toEqual(analysis.reps);
  expect(scored.timing).toMatchObject({ unmatchedExpected: 0, unmatchedPredicted: 0, predictedReps: 3 });
});

test("replay beginning at the bottom ignores the opening half rep and scores the next two full cycles", () => {
  const input = fixture("squat", "front", { count: 241, motion: index => motion(index + 60) });
  const refs = [timing(1800, 3000, 4200), timing(4800, 6000, 7200)];
  const result = runBenchmarkCase({ ...ready, completeRepCount: 2, reps: refs },
    buildPoseExport(input, evaluatePoseQuality(input)));
  expect(result).toMatchObject({ outcome: "completed", completeRepCount: 2, countError: 0,
    timing: { unmatchedExpected: 0, unmatchedPredicted: 0 } });
  expect(result.reps).toEqual(refs.map(ref => expect.objectContaining({ ...ref, status: "complete" })));
});

test("runs the synthetic benchmark deterministically through the export, view gate, and loaded knee rules", () => {
  const report = runSyntheticBenchmark();
  expect(report).toEqual(runSyntheticBenchmark());
  expect(report.aggregate).toMatchObject({ caseCount: 11, matches: { view: { matching: 11, annotated: 11 },
    measuredSide: { matching: 3, annotated: 3 }, facingDirection: { matching: 3, annotated: 3 } },
  count: { matching: 9, annotated: 9, mae: 0 }, timing: { matched: 21, unmatchedExpected: 0, unmatchedPredicted: 0 },
  assessmentStatuses: { assessed: 7, capture_guidance_only: 3, limited: 1 }, totalHighlights: 210 });
  expect(report.uniqueClips).toMatchObject({ caseCount: 7, count: { matching: 7, annotated: 7 },
    timing: { matched: 15, overlap: { mean: 1, weakMatches: 0 } } });
  for (const clip of report.clips) {
    for (const pair of clip.timing?.pairs ?? []) {
      for (const event of events) expect(pair.errors[event].errorMs).toBe(0);
    }
  }
  const [wide, loaded, side, adapted] = report.clips;
  expect(wide.highlightCounts.total).toBe(0);
  expect(wide.reviewObservations).toEqual([]);
  expect(loaded.highlightCounts.total).toBeGreaterThan(0);
  expect(loaded.reviewObservations).toMatchObject([{ id: "front_squat_knee_medial_offset" }]);
  expect(adapted).toMatchObject({ effectiveProtocol: "squat-side", viewCheck: { status: "adapted" },
    summaryMetrics: side.summaryMetrics, reviewObservations: side.reviewObservations });
  const blocked = report.clips.filter(clip => clip.expectedViewStatus === "conflict");
  expect(blocked.map(clip => clip.requestedProtocol)).toEqual(["raise-side", "raise-front"]);
  for (const clip of blocked) expect(clip).toMatchObject({
    viewCheck: { status: "conflict" }, effectiveProtocol: null, completeRepCount: null, countEligible: false,
    assessmentStatus: "capture_guidance_only", reps: [], summaryMetrics: [], reviewObservations: [],
  });
  expect(JSON.stringify(report)).not.toMatch(/"(?:posePath|fileName|landmarks|worldLandmarks)"/u);
});

test.each(["category", "count", "timing", "missing timing", "failure"] as const)(
  "the verifier used by --synthetic rejects a %s regression", regression => {
    const { entry, pose } = syntheticBenchmarkCases()[0];
    const clip = runBenchmarkCase(entry, pose);
    if (clip.outcome !== "completed" || !clip.timing) throw new Error("Expected valid synthetic timing.");
    if (regression === "category") clip.measuredSide = "left";
    if (regression === "count") clip.completeRepCount = 0;
    if (regression === "timing") clip.timing.pairs[0].errors.startMs.errorMs = 1;
    if (regression === "missing timing") clip.timing = null;
    const result = regression === "failure" ? failedBenchmarkCase(entry, "unextracted") : clip;
    expect(() => verifySyntheticBenchmark(buildBenchmarkReport([result]), [{ ...entry, expectedMeasuredSide: "none" }]))
      .toThrow("Synthetic benchmark failed");
  },
);

test("replays the 8.5 pose v1 contract while scoring movement tracking separately", () => {
  const { clip, model, frames } = fixture("squat", "side");
  for (const frame of frames) {
    for (const point of frame.landmarks) point.visibility = 0.75;
    for (const index of [12, 24, 26, 28]) frame.landmarks[index].visibility = 1;
    frame.landmarks[16].visibility = 0.25;
  }
  const legacy = { schemaVersion: "kinema.pose.v1", clip, model, frames, quality: {
    qualityStatus: "caution", reasons: ["low_visibility"], messages: ["One or more core landmarks had low visibility."],
    poseCoverageRatio: 1, cropRiskRatio: 0, maxGapMs: 0,
    keyLandmarkVisibility: [11, 12, 15, 16, 23, 24, 25, 26, 27, 28].map(landmarkIndex => ({
      landmarkIndex, meanVisibility: frames[0].landmarks[landmarkIndex].visibility,
      lowVisibilityFrameCount: landmarkIndex === 16 ? frames.length : 0,
    })),
  } };
  const original = structuredClone(legacy);
  const parsed = parsePoseExport(legacy);
  expect(buildPoseExport(parsed, evaluatePoseQuality(parsed))).toStrictEqual(original);
  const result = runBenchmarkCase({ ...ready, requestedProtocol: "squat-side", expectedEffectiveProtocol: "squat-side",
    referenceQualityClass: "usable" }, legacy);
  expect(result).toMatchObject({ qualityStatus: "caution", trackingQualityClass: "usable", measuredSide: "right",
    analysisStatus: "assessed", assessmentStatus: "assessed" });
  const report = buildBenchmarkReport([result]);
  expect(report.aggregate.quality).toMatchObject({ predicted: { usable: 1 }, classes: { matching: 1 }, acceptance: { matching: 1 } });
  expect(formatBenchmarkMarkdown(report)).toContain("caution whole-pose tracking. usable movement tracking.");
  expect(legacy).toEqual(original);
});

test("movement tracking rejects a failed primary trace even if whole-pose tracking passes", () => {
  const input = fixture("squat", "front");
  for (const frame of input.frames.slice(45, 120)) frame.landmarks[23].visibility = frame.landmarks[24].visibility = 0.1;
  const clip = runBenchmarkCase({ ...ready, referenceQualityClass: "unusable" }, buildPoseExport(input, evaluatePoseQuality(input)));
  expect(clip).toMatchObject({ qualityStatus: "usable", trackingQualityClass: "unusable", countEligible: false });
  expect(buildBenchmarkReport([clip]).aggregate.quality.acceptance.matrix).toEqual({ rejected: { rejected: 1 } });
});

test("keeps the pose v1 payload independent of the expanded front squat results", () => {
  const clip = fixture("squat", "front");
  const pose = buildPoseExport(clip, evaluatePoseQuality(clip));
  expect(pose.schemaVersion).toBe("kinema.pose.v1");
  expect(Object.keys(pose).sort()).toEqual(["clip", "frames", "model", "quality", "schemaVersion"]);
  expect(JSON.stringify(pose)).not.toMatch(/frontSquat|summaryMetrics|trigger|changePp|recurrence/);
  expect(runBenchmarkCase(ready, pose).summaryMetrics).toHaveLength(10);
});
