/** Checks Axivley's opt-in storage, recovery, export and deletion behavior across saved versions. */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assessMovementAnalysis } from "@/lib/assessment/assess";
import { fixture, frontSquatOffsets, shallowFrontSquat } from "@/lib/biomechanics/__tests__/fixtures";
import { analyzePoseExtraction } from "@/lib/biomechanics/analyze";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import { buildLongitudinalSeries, compareTwoSessions } from "./compare";
import { savedMetric, savedSession } from "./history-fixture.test-support";
import { buildSavedSessionRecord, historyNoteMaxLength, historySchemaVersion } from "./record";
import { buildHistoryExportJson, clearSavedSessions, deleteSavedSession, historyStorageKey, loadSavedSessions, saveSessionRecord } from "./storage";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("saved history", () => {
  it("saves the shallow squat count without a knee-position finding or reading", async () => {
    const input = shallowFrontSquat();
    const quality = evaluatePoseQuality(input);
    const analysis = analyzePoseExtraction(input, quality);
    const assessment = assessMovementAnalysis(analysis, quality);
    const record = buildSavedSessionRecord({ id: "shallow", savedAtIso: "2026-12-20T12:00:00.000Z",
      note: "", clip: input.clip, quality, analysis, assessment });
    expect(record.completeRepCount).toBe(1);
    for (const id of ["leftKneeOffset", "rightKneeOffset"]) {
      expect(record.summaryMetrics.find(metric => metric.id === id)).toMatchObject({
        status: "unavailable", value: null, repValues: [{ repIndex: 1, value: null, timestampMs: null }],
      });
    }
    expect(record.observations.some(observation => observation.id === "front_squat_knee_medial_offset")).toBe(false);
    expect(await saveSessionRecord(record)).toEqual({ status: "ok" });
    expect(loadSavedSessions().sessions).toEqual([record]);
  });

  it("keeps legacy arm data in storage while exporting and comparing only confirmed pairs", async () => {
    const input = fixture("arm-raise", "front");
    const quality = evaluatePoseQuality(input);
    const analysis = analyzePoseExtraction(input, quality);
    const assessment = assessMovementAnalysis(analysis, quality);
    const confirmed = buildSavedSessionRecord({ id: "confirmed", savedAtIso: "2026-12-20T12:00:00.000Z",
      note: "", clip: input.clip, quality, analysis, assessment, comparison: { status: "confirmed" } });
    const legacy = { ...confirmed, id: "legacy", configVersion: "8.3", rulesVersion: "8.3",
      summaryMetrics: confirmed.summaryMetrics.map(metric => metric.id === "peakDifference" ?
        { ...metric, convention: "Left minus right peak elevation." } : metric) };
    expect(await saveSessionRecord(legacy)).toEqual({ status: "ok" });
    expect(await saveSessionRecord(confirmed)).toEqual({ status: "ok" });
    const raw = localStorage.getItem(historyStorageKey);
    const { sessions } = loadSavedSessions();
    expect(sessions.find(record => record.id === "legacy")).toEqual(legacy);
    const exported = JSON.parse(buildHistoryExportJson(sessions)).sessions;
    const legacyExport = exported.find((record: typeof legacy) => record.id === "legacy");
    expect(legacyExport.limitations).toContain("Arm comparison confirmation is unknown for this saved session.");
    expect(legacyExport.summaryMetrics).not.toContainEqual(expect.objectContaining({ id: "peakDifference" }));
    expect(legacyExport.observations).not.toContainEqual(expect.objectContaining({ category: "symmetry" }));
    expect(exported.find((record: typeof legacy) => record.id === "confirmed").summaryMetrics)
      .toContainEqual(expect.objectContaining({ id: "peakTimingOffset", value: 200 }));
    const comparison = compareTwoSessions(legacy, confirmed);
    if (comparison.status !== "compared") throw new Error("Expected compatible protocols");
    expect(comparison.metrics.find(metric => metric.id === "peakDifference")).toMatchObject({ baseline: null, delta: null });
    const { groups } = buildLongitudinalSeries(sessions, "raise-front");
    const times = groups.find(group => group.unit === "ms")!;
    expect(times.rows.map(row => Object.values(row.values)[0])).toEqual([200, null]);
    expect(localStorage.getItem(historyStorageKey)).toBe(raw);
  });
  it("reads 8.1 and 8.2 alongside 8.6 and compares only matching measurement definitions", async () => {
    const before = savedSession("before", {
      configVersion: "8.1", rulesVersion: "8.1", measuredSide: "none", facingDirection: "unknown",
      summaryMetrics: [
        { ...savedMetric(12, "%", "leftKneeOffset"), label: "Left knee offset",
          convention: "Peak offset from ankle at ≥ 12% hip drop, in % of baseline pelvic width. Medial is positive." },
        { ...savedMetric(12, "%", "hipDisplacement"), label: "Lateral hip displacement",
          convention: "Largest displacement from ankle midpoint in % of baseline pelvic width. Left is positive." },
      ],
      observations: [{ id: "front_squat_lateral_hip_shift", category: "alignment", severity: "review",
        title: "Hip shift toward your left", evidence: [{ metricLabel: "Largest hip shift", observedValue: 12, unit: "%" }] }],
    }, "squat-front");
    localStorage.setItem(historyStorageKey, JSON.stringify({ schemaVersion: historySchemaVersion, sessions: [before] }));
    expect(loadSavedSessions()).toEqual({ status: "ready", sessions: [before] });

    const extraction = frontSquatOffsets({ knee: () => 15, hip: () => 14 });
    const quality = evaluatePoseQuality(extraction);
    const analysis = analyzePoseExtraction(extraction, quality);
    const assessment = assessMovementAnalysis(analysis, quality);
    const after = buildSavedSessionRecord({ id: "after", savedAtIso: "2026-12-19T12:00:00.000Z",
      note: "", clip: extraction.clip, quality, analysis, assessment });
    expect(after).toMatchObject({ configVersion: "8.6", rulesVersion: "8.6", schemaVersion: "kinema.history.v1" });
    expect(await saveSessionRecord(after)).toEqual({ status: "ok" });
    const { sessions } = loadSavedSessions();
    expect(sessions).toEqual([before, after]);
    const comparison = compareTwoSessions(sessions[0], sessions[1]);
    if (comparison.status !== "compared") throw new Error("Expected matching front squat protocols");
    const metric = (id: string) => comparison.metrics.find(metric => metric.id === id);
    expect(metric("leftKneeOffset")).toMatchObject({ definitionChanged: true, delta: null });
    expect(metric("hipDisplacement")?.delta).toBeCloseTo(2, 9);
    expect(metric("hipNeutralAlignment")).toMatchObject({ baseline: null, delta: null });
    expect(metric("hipLateralExcursion")).toMatchObject({ baseline: null, comparison: { units: "pp", value: 0 }, delta: null });
    expect(comparison.caveats.join(" ")).toMatch(/configuration version differs.*8\.1, 8\.6.*rules version differs.*definitions differ/i);
    expect(comparison.observationChanges.some(({ id }) => id === "front_squat_lateral_hip_shift")).toBe(false);

    const { groups } = buildLongitudinalSeries(sessions, "squat-front");
    expect(groups.map(({ unit }) => unit)).toEqual(["%", "pp"]);
    const [percent, change] = groups;
    for (const trace of percent.series.filter(({ label }) => label === "Left knee offset")) {
      expect(percent.rows.filter(({ values }) => values[trace.key] === null)).toHaveLength(1);
    }
    expect(percent.series.filter(({ label }) => label === "Left knee offset")).toHaveLength(2);
    expect(Object.values(change.rows[0].values)).toEqual([null, null, null, null]);
    expect(Object.values(change.rows[1].values)).toEqual([0, 0, 0, 0]);

    const previous = { ...after, id: "previous", configVersion: "8.2", rulesVersion: "8.2", savedAtIso: before.savedAtIso };
    expect(await saveSessionRecord(previous)).toEqual({ status: "ok" });
    const mixed = loadSavedSessions().sessions;
    expect(mixed).toEqual([before, after, previous]);
    expect(compareTwoSessions(mixed[2], mixed[1])).toMatchObject({ status: "compared", metrics: expect.arrayContaining([
      expect.objectContaining({ id: "leftKneeOffset", definitionChanged: false, delta: 0 }),
    ]) });
    expect(JSON.stringify(after.observations)).not.toMatch(/"(?:recurrence|sample|jumpTarget)"/);
  });

  it("retains the requested protocol for a capture-only arm raise and compares compatible arm metrics", async () => {
    const extraction = fixture("arm-raise", "side");
    const quality = evaluatePoseQuality(extraction);
    const save = (id: string) => {
      const analysis = analyzePoseExtraction(extraction, quality);
      return buildSavedSessionRecord({ id, savedAtIso: "2026-12-20T12:00:00.000Z", note: "",
        clip: extraction.clip, quality, analysis, assessment: assessMovementAnalysis(analysis, quality) });
    };
    const matched = save("matched");
    const legacy = { ...matched, id: "legacy", configVersion: "8.2", rulesVersion: "8.2", savedAtIso: "2026-12-19T12:00:00.000Z",
      summaryMetrics: matched.summaryMetrics.filter(({ id }) => !id.endsWith("ArmTorsoRelativeAngle")) };
    extraction.clip.requestedView = "front";
    const blocked = save("blocked");
    for (const record of [legacy, matched, blocked]) expect(await saveSessionRecord(record)).toEqual({ status: "ok" });
    const { sessions } = loadSavedSessions();
    expect(sessions[2]).toMatchObject({ protocol: { movement: "arm-raise", requestedView: "front" },
      assessmentStatus: "capture_guidance_only", completeRepCount: null, summaryMetrics: [], observations: [] });
    expect(compareTwoSessions(sessions[0], sessions[1])).toMatchObject({ status: "compared",
      caveats: expect.arrayContaining([expect.stringContaining("selected automatically")]), metrics: expect.arrayContaining([
        expect.objectContaining({ id: "rightArmElevation", definitionChanged: false, delta: 0 }),
        expect.objectContaining({ id: "rightArmTorsoRelativeAngle", baseline: null, delta: null }),
      ]) });
    const [degrees] = buildLongitudinalSeries(sessions, "raise-side").groups;
    const torso = degrees.series.find(({ label }) => label === "Right upper-arm angle from torso")!;
    expect(degrees.rows.map(({ values }) => values[torso.key])).toEqual([null, expect.any(Number)]);
  });

  it("adds records, treats a repeated ID as one save, deletes by ID, and only clears the history key", async () => {
    const first = savedSession("first");
    const second = savedSession("second");
    localStorage.setItem("unrelated", "kept");
    expect(loadSavedSessions()).toEqual({ status: "ready", sessions: [] });
    expect(await saveSessionRecord(first)).toEqual({ status: "ok" });
    expect(await saveSessionRecord({ ...first, note: "Second click" })).toEqual({ status: "ok" });
    expect(await saveSessionRecord(second)).toEqual({ status: "ok" });
    expect(loadSavedSessions()).toEqual({ status: "ready", sessions: [first, second] });
    expect(JSON.parse(buildHistoryExportJson(loadSavedSessions().sessions))).toEqual({
      schemaVersion: historySchemaVersion, sessions: [first, second],
    });
    expect(await deleteSavedSession(first.id)).toEqual({ status: "ok" });
    expect(loadSavedSessions().sessions).toEqual([second]);
    expect(await clearSavedSessions()).toEqual({ status: "ok" });
    expect(localStorage.getItem(historyStorageKey)).toBeNull();
    expect(localStorage.getItem("unrelated")).toBe("kept");
  });

  it.each(["{", "null", "[]", '{"schemaVersion":"kinema.history.v2","sessions":[]}'])(
    "recovers from malformed or unknown collections without a read-time write (%s)", async (raw) => {
      localStorage.setItem(historyStorageKey, raw);
      expect(loadSavedSessions()).toEqual({ status: "recovered", sessions: [] });
      expect(localStorage.getItem(historyStorageKey)).toBe(raw);
      const record = savedSession("first");
      expect(await saveSessionRecord(record)).toEqual({ status: "ok" });
      expect(loadSavedSessions()).toEqual({ status: "ready", sessions: [record] });
    },
  );

  it("recovers valid records, rejecting malformed fields, extra nested media, and duplicate IDs", async () => {
    const good = savedSession("good");
    localStorage.setItem(historyStorageKey, JSON.stringify({
      schemaVersion: historySchemaVersion,
      sessions: [
        good, good, { ...good, id: "duplicate-note", note: " a note " },
        { ...good, id: "old", schemaVersion: 1 }, { ...good, id: "date", savedAtIso: "yesterday" },
        { ...good, id: "path", clipMeta: { ...good.clipMeta, fileName: "C:\\fixtures\\synthetic.mp4" } },
        { ...good, id: "count", completeRepCount: 0 },
        { ...good, id: "unknown-unit", summaryMetrics: [{ ...good.summaryMetrics[0], units: "km" }] },
        { ...good, id: "nested", summaryMetrics: [{ ...good.summaryMetrics[0], landmarks: [] }] },
        { ...good, id: "wrong-protocol", protocol: { ...good.protocol, label: "Arm Raise — Side" } },
      ],
    }));
    expect(loadSavedSessions()).toEqual({ status: "recovered", sessions: [good] });
    expect(await saveSessionRecord({ ...good, id: "blob", note: "blob:example" })).toEqual({ status: "invalid" });
    expect(await saveSessionRecord({ ...good, id: "nonfinite", clipMeta: { ...good.clipMeta, durationS: Infinity } }))
      .toEqual({ status: "invalid" });
  });

  it("returns quota and blocked-storage errors without altering saved records", async () => {
    const existing = savedSession("existing");
    await saveSessionRecord(existing);
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(await saveSessionRecord(savedSession("new"))).toEqual({ status: "full" });
    expect(loadSavedSessions().sessions).toEqual([existing]);
    setItem.mockRestore();
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    expect(loadSavedSessions()).toEqual({ status: "unavailable", sessions: [] });
    expect(await saveSessionRecord(existing)).toEqual({ status: "unavailable" });
    expect(await deleteSavedSession(existing.id)).toEqual({ status: "unavailable" });
    expect(await clearSavedSessions()).toEqual({ status: "unavailable" });
  });

  it("can read or call mutations with no window present", async () => {
    vi.stubGlobal("window", undefined);
    expect(loadSavedSessions()).toEqual({ status: "unavailable", sessions: [] });
    expect(await saveSessionRecord(savedSession("first"))).toEqual({ status: "unavailable" });
    expect(await deleteSavedSession("first")).toEqual({ status: "unavailable" });
    expect(await clearSavedSessions()).toEqual({ status: "unavailable" });
  });

  it("stores and exports only compact summaries from a result that contains full pose frames", async () => {
    const result = fixture("squat", "front");
    const quality = evaluatePoseQuality(result);
    const analysis = analyzePoseExtraction(result, quality);
    const assessment = assessMovementAnalysis(analysis, quality);
    const clip = { ...result.clip, fileName: "C:\\fixtures\\synthetic.mp4",
      url: "blob:private", blob: new Blob(["private-video"]), frames: result.frames };
    const record = buildSavedSessionRecord({
      id: "privacy", savedAtIso: "2026-12-18T12:00:00.000Z", note: `  ${"x".repeat(250)}  `,
      clip, quality, analysis, assessment,
    });
    expect(record.note).toBe("x".repeat(historyNoteMaxLength));
    expect(record.clipMeta.fileName).toBe("synthetic.mp4");
    expect(record.reps).toHaveLength(3);
    expect(await saveSessionRecord(record)).toEqual({ status: "ok" });
    for (const payload of [localStorage.getItem(historyStorageKey) ?? "", buildHistoryExportJson([record])]) {
      expect(payload).not.toMatch(/blob:|private-video|fixtures|"(?:frames|frameImages|landmarks|worldLandmarks|series|raw|smoothed|sampledFrameCount|peakValue|url|blob)"\s*:/u);
      expect(JSON.parse(payload).sessions).toEqual([record]);
    }
  });
});

it("loads and exports 8.5 beside an assessed 8.6 squat with global caution, rejecting extra v1 fields", async () => {
  const legacy = savedSession("previous", { configVersion: "8.5", rulesVersion: "8.5", qualityStatus: "caution",
    analysisStatus: "partial", assessmentStatus: "limited" });
  const raw = JSON.stringify({ schemaVersion: "kinema.history.v1", sessions: [legacy] });
  localStorage.setItem(historyStorageKey, raw);
  expect(loadSavedSessions()).toEqual({ status: "ready", sessions: [legacy] });
  expect(localStorage.getItem(historyStorageKey)).toBe(raw);
  const input = fixture("squat", "side");
  for (const frame of input.frames) frame.landmarks[15].visibility = 0.1;
  const quality = evaluatePoseQuality(input);
  const analysis = analyzePoseExtraction(input, quality);
  const record = buildSavedSessionRecord({ id: "current", savedAtIso: "2026-12-25T12:00:00.000Z", note: "",
    clip: input.clip, quality, analysis, assessment: assessMovementAnalysis(analysis, quality) });
  expect(record).toMatchObject({ configVersion: "8.6", rulesVersion: "8.6", qualityStatus: "caution",
    analysisStatus: "assessed", assessmentStatus: "assessed" });
  expect(record).not.toHaveProperty("movementQuality");
  expect(await saveSessionRecord(record)).toEqual({ status: "ok" });
  expect(JSON.parse(buildHistoryExportJson(loadSavedSessions().sessions)).sessions).toEqual([legacy, record]);
  expect(await deleteSavedSession(record.id)).toEqual({ status: "ok" });
  expect(loadSavedSessions().sessions).toEqual([legacy]);
  localStorage.setItem(historyStorageKey, JSON.stringify({ schemaVersion: "kinema.history.v1",
    sessions: [legacy, { ...record, movementQuality: analysis.movementQuality }] }));
  expect(loadSavedSessions()).toEqual({ status: "recovered", sessions: [legacy] });
});
