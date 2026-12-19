import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assessMovementAnalysis } from "@/lib/assessment/assess";
import { fixture } from "@/lib/biomechanics/__tests__/fixtures";
import { analyzePoseExtraction } from "@/lib/biomechanics/analyze";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import { savedSession } from "./history-fixture.test-support";
import { buildSavedSessionRecord, historyNoteMaxLength, historySchemaVersion } from "./record";
import { buildHistoryExportJson, clearSavedSessions, deleteSavedSession, historyStorageKey, loadSavedSessions, saveSessionRecord } from "./storage";

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("saved history", () => {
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
      clip, protocolLabel: "Squat — Front", quality, analysis, assessment,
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
