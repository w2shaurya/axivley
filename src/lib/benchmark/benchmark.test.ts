// @vitest-environment node
import { expect, test } from "vitest";
import { parseAnnotationManifest, type BenchmarkCase, type RepTiming } from "./manifest";
import { parsePoseExport } from "./readPose";
import { aggregateBenchmarks, runBenchmarkCase } from "./run";
import { runSyntheticBenchmark, syntheticBenchmarkCases } from "./synthetic";
import { scoreTiming } from "./timing";

const timing = (startMs: number, peakOrBottomMs: number, endMs: number): RepTiming => ({ startMs, peakOrBottomMs, endMs });
const ready: BenchmarkCase = {
  clipId: "DEV_01", posePath: "front/pose.json", requestedProtocol: "squat-front", expectedEffectiveProtocol: "squat-front",
  expectedViewStatus: "matched", completeRepCount: null, reps: null, tags: ["clean"],
};
const manifest = (...cases: unknown[]) => ({ schemaVersion: "annotations.v1", cases });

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

test.each([
  { posePath: "../pose.json" }, { posePath: "C:/pose.json" }, { posePath: "/pose.json" }, { posePath: "sub\\..\\pose.json" },
  { tags: ["unknown"] }, { expectedViewStatus: "adapted" }, { expectedEffectiveProtocol: "raise-front" },
  { completeRepCount: -1 }, { completeRepCount: 2, reps: [timing(0, 5, 10)] },
  { reps: [timing(0, 10, 9)] }, { reps: [timing(0, 5, 10), timing(9, 12, 20)] },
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

test("runs the synthetic benchmark deterministically through the export, view gate, and loaded knee rules", () => {
  const report = runSyntheticBenchmark();
  expect(report).toEqual(runSyntheticBenchmark());
  expect(report.aggregate).toMatchObject({ caseCount: 11, matches: { view: { matching: 11, annotated: 11 },
    measuredSide: { matching: 3, annotated: 3 }, facingDirection: { matching: 3, annotated: 3 } },
  count: { matching: 9, annotated: 9, mae: 0 }, timing: { matched: 21, unmatchedExpected: 0, unmatchedPredicted: 0 },
  assessmentStatuses: { assessed: 7, capture_guidance_only: 3, limited: 1 }, totalHighlights: 234 });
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
