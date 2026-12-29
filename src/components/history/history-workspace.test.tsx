/** Checks Axivley's opt-in History, protocol filters, trend units, comparisons, export and deletion. */

import { currentFrontSquat, legacyFrontSquat } from "@/lib/history/history-fixture.test-support";
import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import HistoryPage from "@/app/history/page";
import { savedMetric, savedSession } from "@/lib/history/history-fixture.test-support";
import { buildHistoryExportJson, historyStorageKey, loadSavedSessions } from "@/lib/history/storage";
import type { SavedSessionRecord } from "@/lib/history/record";
import type { TrendGroup } from "@/lib/history/compare";

vi.mock("./trend-chart", () => ({
  TrendChart: ({ group }: { group: TrendGroup }) => <div role="img" aria-label={`Saved measurements in ${group.unit}`} />,
}));

const baseline = savedSession("baseline", { note: "First set" });
const later = savedSession("later", {
  savedAtIso: "2026-12-19T12:00:00.000Z", measuredSide: "right", configVersion: "3a.2", rulesVersion: "4.2",
  assessmentStatus: "limited", analysisStatus: "partial", summaryMetrics: [savedMetric(46.4), savedMetric(21.8, "%", "depth")],
  observations: [{ ...baseline.observations[0], severity: "review" }],
});

function seed(...sessions: SavedSessionRecord[]) {
  localStorage.setItem(historyStorageKey, buildHistoryExportJson(sessions));
}

function chooseProtocol(value: string) {
  fireEvent.change(screen.getByLabelText("Movement and camera angle"), { target: { value } });
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [3, "usable", "Rep count only"],
  [0, "caution", "Rep count only"],
  [null, "usable", "Unable to assess"],
  [3, "unusable", "Unable to assess"],
] as const)("shows the saved status for %s complete reps with %s tracking", (count, qualityStatus, label) => {
  seed(savedSession("capture", {
    configVersion: "8.5", rulesVersion: "8.5", qualityStatus,
    assessmentStatus: "capture_guidance_only", analysisStatus: "unable_to_assess",
    completeRepCount: count, summaryMetrics: [], observations: [],
    reps: Array.from({ length: count ?? 0 }, (_, index) => ({ ...baseline.reps[0], repIndex: index + 1 })),
  }));
  render(<HistoryPage />);
  expect(screen.getByText(label)).toBeTruthy();
});

it("keeps a limited assessment with zero complete reps distinct from count-only results", () => {
  seed({ ...later, completeRepCount: 0, reps: [], observations: [], summaryMetrics: [] });
  render(<HistoryPage />);
  expect(screen.getByText("Limited assessment")).toBeTruthy();
});

it("explains opt-in on an empty history and disables empty data actions", () => {
  render(<HistoryPage />);
  expect(screen.getByText(/When a review finishes in Assess/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Go to Assess" }).getAttribute("href")).toBe("/assess");
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Export History JSON" }).disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Delete all sessions" }).disabled).toBe(true);
});

it("shows a saved note, observations, limitations, and guidance to save a second matching session", () => {
  seed(baseline);
  render(<HistoryPage />);
  expect(screen.getByText(/same movement and camera angle/)).toBeTruthy();
  const list = screen.getByRole("list", { name: "Saved session list" });
  expect(within(list).getByText("First set")).toBeTruthy();
  expect(within(list).getByText("Squat — Side")).toBeTruthy();
  fireEvent.click(within(list).getByText("Measurements, observations and limitations"));
  expect(within(list).getByRole("list", { name: "Observations" }).textContent).toContain("Median peak flexion");
  expect(within(list).getByRole("list", { name: "Limitations" }).textContent).toContain("Only the near side");
  chooseProtocol("squat-side");
  expect(screen.getByText(/Save another matching session/)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

it("filters protocols, switches chart units, and compares both directions with explicit caveats", async () => {
  seed(later, savedSession("other-view", {}, "squat-front"), baseline);
  render(<HistoryPage />);
  expect(screen.queryByRole("region", { name: "Trends" })).toBeNull();
  expect(screen.getByText(/same movement and camera angle/)).toBeTruthy();
  chooseProtocol("squat-side");
  const trends = screen.getByRole("region", { name: "Trends" });
  expect(await within(trends).findByRole("img", { name: "Saved measurements in °" })).toBeTruthy();
  fireEvent.click(within(trends).getByRole("button", { name: "% (percent)" }));
  expect(await within(trends).findByRole("img", { name: "Saved measurements in %" })).toBeTruthy();
  expect(screen.queryByText("other-view.mp4")).toBeNull();
  const compare = screen.getByRole("region", { name: "Compare sessions" });
  const baselinePicker = within(compare).getByLabelText<HTMLSelectElement>("Baseline");
  const comparisonPicker = within(compare).getByLabelText<HTMLSelectElement>("Comparison");
  expect(baselinePicker.value).toBe("baseline");
  expect(comparisonPicker.value).toBe("later");
  expect(within(compare).getByRole("cell", { name: "+6.4°" })).toBeTruthy();
  expect(within(compare).getByRole("cell", { name: /-3.2\s+pp/ })).toBeTruthy();
  expect(within(compare).getByText(/measured side differs/i)).toBeTruthy();
  expect(within(compare).getByText(/limited assessment/i)).toBeTruthy();
  expect(within(compare).getByText(/Baseline Neutral.*Comparison Review/)).toBeTruthy();
  fireEvent.change(baselinePicker, { target: { value: "later" } });
  expect(comparisonPicker.value).toBe("baseline");
  expect(within(compare).getByRole("cell", { name: "-6.4°" })).toBeTruthy();
  chooseProtocol("squat-front");
  expect(screen.queryByRole("region", { name: "Compare sessions" })).toBeNull();
  expect(screen.getByText("other-view.mp4")).toBeTruthy();
});

it("exports all saved summaries and gives both deletions a cancelable confirmation", async () => {
  seed(baseline, later, savedSession("other-view", {}, "squat-front"));
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:export");
  const linkClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    expect(this.download).toBe("kinema_history_v1.json");
  });
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL: vi.fn() }));
  render(<HistoryPage />);
  chooseProtocol("squat-side");
  fireEvent.click(screen.getByRole("button", { name: "Export History JSON" }));
  expect(linkClick).toHaveBeenCalledOnce();
  const reader = new FileReader();
  const download = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(createObjectURL.mock.calls[0][0]);
  });
  expect(JSON.parse(download).sessions).toHaveLength(3);

  fireEvent.click(screen.getByRole("button", { name: /Delete session saved.*later\.mp4/ }));
  expect(loadSavedSessions().sessions).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: "Delete session" }));
  await screen.findByText("Saved session deleted.");
  expect(loadSavedSessions().sessions.map(({ id }) => id)).toEqual(["baseline", "other-view"]);

  fireEvent.click(screen.getByRole("button", { name: "Delete all sessions" }));
  expect(loadSavedSessions().sessions).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("button", { name: "Confirm delete all" })).toBeNull();
  expect(loadSavedSessions().sessions).toHaveLength(2);
  fireEvent.click(screen.getByRole("button", { name: "Delete all sessions" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm delete all" }));
  await screen.findByText("Saved sessions deleted.");
  expect(localStorage.getItem(historyStorageKey)).toBeNull();
  expect(screen.getByRole("link", { name: "Go to Assess" })).toBeTruthy();
});

it("surfaces corrupted storage without discarding the original collection on read", () => {
  localStorage.setItem(historyStorageKey, "{");
  render(<HistoryPage />);
  expect(screen.getByText(/Some saved history could not be read/)).toBeTruthy();
  expect(localStorage.getItem(historyStorageKey)).toBe("{");
  act(() => {
    seed(baseline);
    window.dispatchEvent(new StorageEvent("storage", { key: historyStorageKey }));
  });
  expect(screen.getByText("baseline.mp4")).toBeTruthy();
  expect(screen.queryByText(/Some saved history could not be read/)).toBeNull();
});

it("keeps history and save copy free of clinical, fault, risk, and improvement claims", () => {
  const blocked = /diagnos|impingement|patholog|injury[- ]risk|prevent(?:s|ing)? injur|\bfaults?\b|poor form|correct form|(?:improv|worsen|recovery score|health score)|\bdeclin(?:e|ed|ing)\b/iu;
  for (const file of [
    "src/app/history/page.tsx", "src/components/assess/save-session.tsx", "src/components/history/history-workspace.tsx",
    "src/components/history/session-card.tsx", "src/components/history/compare-sessions.tsx", "src/components/history/history-trends.tsx",
    "src/components/history/trend-chart.tsx", "src/components/history/history-ui.tsx", "src/lib/history/compare.ts", "src/lib/history/storage.ts",
  ]) {
    expect(readFileSync(file, "utf8"), file).not.toMatch(blocked);
  }
});

it("keeps whole-pose caution distinct from the saved assessment across versions", () => {
  seed(savedSession("older", { configVersion: "8.5", rulesVersion: "8.5", qualityStatus: "caution",
    analysisStatus: "partial", assessmentStatus: "limited" }),
    savedSession("current", { configVersion: "8.6", rulesVersion: "8.6", qualityStatus: "caution" }));
  render(<HistoryPage />);
  const list = within(screen.getByRole("list", { name: "Saved session list" }));
  expect(list.getAllByText("Whole-pose tracking · caution")).toHaveLength(2);
  expect(list.getByText("Movement analysis · assessed")).toBeTruthy();
  expect(list.getByText("Movement analysis · partial")).toBeTruthy();
});

it("shows saved front squat event times and a percentage-point comparison", () => {
  seed(legacyFrontSquat(), currentFrontSquat());
  render(<HistoryPage />);
  chooseProtocol("squat-front");
  expect(screen.getByRole("button", { name: "pp (percentage points)" })).toBeTruthy();
  expect(screen.getAllByText(/\+10.8% · Rep 1 at 2.000/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/-4.0\s+pp · Rep 2 at 5.400/).length).toBeGreaterThan(0);
  expect(screen.getByRole("cell", { name: /-5.5\s+pp/ })).toBeTruthy();
});
