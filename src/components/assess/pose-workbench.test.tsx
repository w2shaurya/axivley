/**
 * Checks Axivley's upload and example flows, cancellation, replay, guided review, privacy and
 * opt-in saving.
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useImperativeHandle, type Ref } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { buildPoseExport } from "@/lib/benchmark/exportPose";
import { wideStanceSquat } from "@/lib/benchmark/synthetic";
import { fixture, obscure } from "@/lib/biomechanics/__tests__/fixtures";
import { historyStorageKey, loadSavedSessions } from "@/lib/history/storage";
import { protocolFromQuery } from "@/lib/pose/protocols";
import type { PoseExtractionResult, PoseProtocol } from "@/lib/pose/types";
import { PoseWorkbench } from "./pose-workbench";
import type { ReplayHandle } from "./video-replay";

const { extractPose, seekToMs, downloadPose } = vi.hoisted(() => ({
  extractPose: vi.fn(), seekToMs: vi.fn(), downloadPose: vi.fn(),
}));
vi.mock("@/lib/pose/extract-pose", () => ({ extractPose }));
vi.mock("@/lib/benchmark/download-pose", () => ({ downloadPose }));
vi.mock("./analysis-chart", () => ({ AnalysisChart: () => null }));
vi.mock("./video-replay", () => ({
  VideoReplay: function VideoReplay({ ref, onError }: { ref: Ref<ReplayHandle>; onError: (message: string) => void }) {
    useImperativeHandle(ref, () => ({ seekToMs }));
    return <video aria-label="Video replay" onError={() => onError("This browser could not decode the video.")} />;
  },
}));

afterEach(() => {
  extractPose.mockReset();
  seekToMs.mockClear();
  downloadPose.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

it("runs the public sample, seeks to evidence, prints, and clears the review when a local clip replaces it", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unavailable")));
  const readStorage = vi.spyOn(Storage.prototype, "getItem");
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: (file: File) => `blob:${file.name}`,
    revokeObjectURL: vi.fn(),
  }));
  render(<PoseWorkbench />);
  fireEvent.click(screen.getByRole("button", { name: "Try an example" }));
  const sample = within(await screen.findByRole("region", { name: "Squat replay" }));
  expect(screen.getByRole("heading", { name: "Interactive example" })).toBeTruthy();
  expect(screen.getByText(/video example is unavailable/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Switch to the real-video example" }).getAttribute("href")).toBe("/assess?sample=front-squat");
  expect(screen.getAllByText("Synthetic sample demo")).toHaveLength(1);
  expect(screen.getByText("3 complete reps")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Movement observations" }))
    .getByText(/farther inward than it was while standing/).closest("details")).toBeNull();
  expect(screen.queryByLabelText("Choose your video")).toBeNull();
  expect(sample.getByRole<HTMLInputElement>("slider").valueAsNumber).toBe(2000);
  expect(sample.getByText(/Frame 61/)).toBeTruthy();
  expect(sample.getByText(/Frame 61/).closest("section")?.querySelector("line[stroke-dasharray]")).toBeTruthy();
  expect(sample.getByRole("button", { name: "Play" })).toBeTruthy();
  fireEvent.click(sample.getByRole("button", { name: "Replay from start" }));
  expect(sample.getByRole<HTMLInputElement>("slider").valueAsNumber).toBe(0);
  const technical = screen.getByText("Technical measurements and charts");
  const guided = screen.getByText("Explore possible recording factors");
  expect(technical.closest("details")?.open).toBe(false);
  expect(guided.closest("details")?.open).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: /View rep 1 at 2.0.*Rep 1 right knee offset/ }));
  for (const disclosure of [technical, guided, screen.getByText("What does this mean?")]) {
    fireEvent.click(disclosure);
    expect(sample.getByRole<HTMLInputElement>("slider").valueAsNumber).toBe(2000);
    fireEvent.click(disclosure);
    expect(sample.getByRole<HTMLInputElement>("slider").valueAsNumber).toBe(2000);
  }
  fireEvent.click(guided);
  const investigation = within(screen.getByRole("region", { name: "Guided investigation" }));
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Export Timestamped JSON" })).toBeNull();
  expect(readStorage).not.toHaveBeenCalled();
  expect(extractPose).not.toHaveBeenCalled();
  fireEvent.click(investigation.getByRole("button", { name: /^Replay Rep 1, right knee offset/ }));
  expect(sample.getByRole<HTMLInputElement>("slider").valueAsNumber).toBe(2000);
  fireEvent.click(investigation.getByRole("button", { name: "My stance or setup changed" }));
  fireEvent.click(guided);
  fireEvent.click(screen.getByRole("button", { name: "Print summary" }));
  expect(print).toHaveBeenCalledOnce();
  const report = within(document.querySelector<HTMLElement>(".print-document")!);
  expect(report.getByRole("heading", { name: "Axivley movement report" })).toBeTruthy();
  expect(report.getByText("Synthetic sample demo")).toBeTruthy();
  expect(report.getByText("Starting setup changed")).toBeTruthy();
  expect(report.getByText("Repetition timing")).toBeTruthy();
  expect(report.getByText("Front squat positions and changes")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Analyze your own video" }));
  expect(document.activeElement).toBe(screen.getByLabelText("Choose your video"));
  selectClip("replacement.mp4");
  expect(document.querySelector(".print-document")).toBeNull();
  expect(screen.queryByRole("region", { name: "Guided investigation" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Squat replay" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Print summary" })).toBeNull();
  expect(screen.getByLabelText("Video replay")).toBeTruthy();
});

it("labels the real example, exports its pose, and switches to synthetic on a decode error", async () => {
  const { loadSampleSession } = await import("@/lib/sample/session");
  const review = loadSampleSession(1);
  const loader = await import("@/lib/sample/real-video");
  vi.spyOn(loader, "loadRealVideo").mockResolvedValue({ review, video: new Blob() });
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: () => "blob:demo", revokeObjectURL }));
  render(<PoseWorkbench />);
  fireEvent.click(screen.getByRole("button", { name: "Try an example" }));
  expect(await screen.findByText("Real-video example (face-blurred)")).toBeTruthy();
  expect(screen.getByText(/not part of the validation dataset/)).toBeTruthy();
  expect(screen.getByRole("link", { name: "Switch to the synthetic example" }).getAttribute("href"))
    .toBe("/assess?sample=front-squat-synthetic");
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Export Timestamped JSON" }));
  expect(downloadPose).toHaveBeenCalledWith(review.result, review.quality);
  fireEvent.error(screen.getByLabelText("Video replay"));
  expect(await screen.findByText("Synthetic sample demo")).toBeTruthy();
  expect(screen.getByText(/video example is unavailable/)).toBeTruthy();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:demo");
});

it("drops a pending sample when it is cleared", async () => {
  const { unmount } = render(<PoseWorkbench />);
  fireEvent.click(screen.getByRole("button", { name: "Try an example" }));
  await act(async () => {
    unmount();
    render(<PoseWorkbench />);
  });
  expect(screen.queryByRole("region", { name: "Squat replay" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Recording checklist" })).toBeTruthy();
});

function startOver() {
  const setup = screen.queryByText("Change video or camera angle")?.closest("details");
  if (setup && !setup.open) fireEvent.click(setup.querySelector("summary")!);
  fireEvent.click(screen.getByRole("button", { name: "Start over" }));
}

function chooseProtocol(key: "raise-side" | "squat-front") {
  fireEvent.change(screen.getByLabelText("Movement"), { target: { value: key === "raise-side" ? "arm-raise" : "squat" } });
  fireEvent.change(screen.getByLabelText("Camera angle"), { target: { value: key === "raise-side" ? "side" : "front" } });
}

function selectClip(name = "first.mp4") {
  fireEvent.change(screen.getByLabelText("Choose your video"), {
    target: { files: [new File(["clip"], name, { type: "video/mp4" })] },
  });
}

it("shows one actionable decode alert, supports retry and clears it on replacement", async () => {
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: (file: File) => `blob:${file.name}`,
    revokeObjectURL: vi.fn(),
  }));
  const message = "This browser could not decode the video. Try another MP4, MOV, or WebM file.";
  extractPose.mockRejectedValueOnce(new Error(message)).mockResolvedValueOnce(fixture("squat", "front"));
  render(<PoseWorkbench />);
  selectClip("broken.mp4");
  fireEvent.error(screen.getByLabelText("Video replay"));
  expect(screen.getByRole("alert").textContent).toContain("decode");
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  await screen.findByText(message);
  fireEvent.error(screen.getByLabelText("Video replay"));
  expect(screen.getByRole("alert").textContent).toBe(message);
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  await screen.findByRole("region", { name: "Movement analysis" });
  expect(screen.queryByRole("alert")).toBeNull();
  selectClip("broken.mov");
  fireEvent.error(screen.getByLabelText("Video replay"));
  selectClip("replacement.webm");
  expect(screen.queryByRole("alert")).toBeNull();
});

function setupInvestigation(input: PoseExtractionResult, protocol: "squat-front" | "raise-front" = "squat-front") {
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: (file: File) => `blob:${file.name}`,
    revokeObjectURL: vi.fn(),
  }));
  extractPose.mockResolvedValue(input);
  render(<PoseWorkbench initialProtocolKey={protocol} />);
  selectClip();
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  return screen.findByText("Explore possible recording factors").then(disclosure => {
    fireEvent.click(disclosure);
    fireEvent.click(screen.getByText("Technical measurements and charts"));
    fireEvent.click(screen.getByText("Change video or camera angle"));
    return screen.getByRole("region", { name: "Guided investigation" });
  });
}

it("renders knee evidence, seeks to its source frame, branches and clears the investigation on clip replacement", async () => {
  const investigation = within(await setupInvestigation(wideStanceSquat(15)));
  expect(investigation.getByText(/Do you have another recording/)).toBeTruthy();
  expect(investigation.getByRole("button", { name: "Review this recording only" })).toBeTruthy();
  expect(investigation.getAllByText(/3 of 3 eligible reps/)).toHaveLength(2);
  expect(investigation.getAllByText(/farther outward than while standing/)).toHaveLength(6);
  expect(investigation.getAllByText(/Standing reference 27.5%/)).toHaveLength(6);
  const evidence = investigation.getByRole("button", { name: /^Replay Rep 1, right knee offset/ });
  fireEvent.click(evidence);
  const time = /at (\d+\.\d+)\s*s/.exec(evidence.textContent ?? "");
  expect(time).not.toBeNull();
  expect(seekToMs).toHaveBeenCalledWith(Number(time?.[1]) * 1000);
  fireEvent.click(investigation.getByRole("button", { name: "Compare with a similar setup" }));
  expect(document.activeElement).toBe(investigation.getByRole("heading", { name: "Optional matched re-check" }));
  fireEvent.click(investigation.getByRole("button", { name: /Change answer/ }));
  fireEvent.click(investigation.getByRole("button", { name: "My stance or setup changed" }));
  expect(investigation.getByRole("heading", { name: "Starting setup changed" })).toBeTruthy();

  selectClip("replacement.mp4");
  expect(screen.queryByRole("region", { name: "Guided investigation" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  fireEvent.click(await screen.findByText("Explore possible recording factors"));
  const replacement = within(screen.getByRole("region", { name: "Guided investigation" }));
  expect(replacement.getByRole("button", { name: "Compare with a similar setup" })).toBeTruthy();
  expect(replacement.queryByRole("button", { name: /Change answer/ })).toBeNull();
  fireEvent.click(replacement.getByRole("button", { name: "Review this recording only" }));
  expect(replacement.getByRole("heading", { name: "Knee position summary" })).toBeTruthy();
  startOver();
  expect(screen.queryByRole("region", { name: "Guided investigation" })).toBeNull();
});

it("withholds and restores front-arm comparison throughout live review while preserving individual readings", async () => {
  const panel = within(await setupInvestigation(fixture("arm-raise", "front"), "raise-front"));
  const standard = () => within(screen.getByRole("region", { name: "Technical measurements" }));
  expect(standard().getByText("Left arm elevation from vertical")).toBeTruthy();
  expect(standard().queryByText("Peak elevation difference")).toBeNull();
  fireEvent.click(panel.getByRole("button", { name: "Yes, out to the sides" }));
  fireEvent.click(panel.getByRole("button", { name: "Skip" }));
  expect(screen.getAllByText(/comparison is withheld because visibility was unconfirmed or skipped/)).toHaveLength(2);
  expect(screen.queryByRole("heading", { name: "Left arm reached higher" })).toBeNull();
  expect(within(screen.getByRole("region", { name: "Repetition breakdown" })).queryByText("Peak timing offset")).toBeNull();
  fireEvent.click(panel.getByRole("button", { name: /Change answer · Visibility/ }));
  fireEvent.click(panel.getByRole("button", { name: "Yes, both stayed visible" }));
  expect(panel.getByRole("heading", { name: "Compare the recorded arm peaks" })).toBeTruthy();
  expect(standard().getByText("Peak elevation difference")).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Left arm reached higher" })).toBeTruthy();
  fireEvent.click(panel.getByRole("button", { name: /Replay Rep 1, left arm peak/ }));
  expect(seekToMs).toHaveBeenCalledWith(2200);
  fireEvent.click(panel.getByRole("button", { name: /Change answer · Movement plane/ }));
  expect(standard().queryByText("Peak elevation difference")).toBeNull();
  expect(panel.queryByRole("button", { name: /Change answer · Visibility/ })).toBeNull();
});

it("pauses movement, focuses the symptom step, clears optional details and keeps saves, URLs and pose exports clean", async () => {
  const input = fixture("arm-raise", "front");
  const panel = within(await setupInvestigation(input, "raise-front"));
  const exit = screen.getByRole("button", { name: "I felt pain or discomfort" });
  exit.focus();
  expect(document.activeElement).toBe(exit);
  fireEvent.click(exit);
  expect(document.activeElement).toBe(panel.getByRole("heading", { name: "Movement review paused" }));
  expect(panel.queryByRole("button", { name: "Yes, out to the sides" })).toBeNull();
  expect(panel.queryByRole("button", { name: "Choose another recording" })).toBeNull();
  expect(within(screen.getByRole("region", { name: "Movement observations" })).getByText("Movement prompts are paused.")).toBeTruthy();
  expect(screen.queryByText(/Raise and lower at an even pace/)).toBeNull();
  const note = panel.getByLabelText<HTMLTextAreaElement>("Discomfort note (optional)");
  const region = panel.getByLabelText<HTMLSelectElement>("Body region (optional)");
  const handoff = panel.getByRole("link", { name: "Open symptom map" });
  fireEvent.change(region, { target: { value: "anterior-knee" } });
  fireEvent.change(note, { target: { value: "private discomfort fixture" } });
  expect(panel.getByText(/knee locks/)).toBeTruthy();
  expect(handoff.getAttribute("href")).toBe("/symptoms");
  fireEvent.click(screen.getByRole("button", { name: "Export Timestamped JSON" }));
  const [recorded, quality] = downloadPose.mock.calls[0] as Parameters<typeof buildPoseExport>;
  expect(recorded).toBe(input);
  expect(JSON.stringify(buildPoseExport(recorded, quality))).not.toMatch(/private discomfort fixture|anterior-knee/);
  fireEvent.click(screen.getByRole("button", { name: "Save to History" }));
  await screen.findByText("Session saved in this browser.");
  const saved = loadSavedSessions().sessions[0];
  expect(saved.summaryMetrics.some(({ id }) => id === "peakDifference")).toBe(false);
  expect(saved.observations.some(({ id }) => id === "front_arm_raise_peak_elevation_difference")).toBe(false);
  expect(JSON.stringify(saved)).not.toMatch(/private discomfort fixture|anterior-knee/);
  fireEvent.click(panel.getByRole("button", { name: "Clear details" }));
  expect(note.value).toBe("");
  expect(region.value).toBe("");
  fireEvent.change(note, { target: { value: "skip this" } });
  fireEvent.click(panel.getByRole("button", { name: "Skip details" }));
  expect(note.value).toBe("");
  expect(document.activeElement).toBe(handoff);
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  expect(await screen.findByRole("heading", { name: "Did you raise both arms out to the sides?" })).toBeTruthy();
});

it("uses the locked protocol and discards analysis on restart, cancel, replacement and clear", async () => {
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: (file: File) => `blob:${file.name}`,
    revokeObjectURL,
  }));
  const result = fixture("squat", "front");
  let finish: (clip: PoseExtractionResult) => void = () => { throw new Error("Extraction was not started"); };
  extractPose.mockResolvedValueOnce(result).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));

  render(<PoseWorkbench />);
  selectClip();
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  const summary = await screen.findByRole("region", { name: "Movement analysis" });
  expect(summary.textContent).toContain("Squat — Front");
  expect(summary.textContent).toContain("3 complete reps");
  fireEvent.click(screen.getByText("Change video or camera angle"));
  const panel = screen.getByRole("region", { name: "Movement observations" });
  fireEvent.click(within(panel).getByRole("button", { name: /View rep/ }));
  expect(seekToMs.mock.calls).toEqual([[2000]]);
  chooseProtocol("raise-side");
  expect(summary.textContent).toContain("Squat — Front");

  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  await waitFor(() => expect(extractPose).toHaveBeenCalledTimes(2));
  const pending = extractPose.mock.calls[1][0] as {
    protocol: PoseProtocol; signal: AbortSignal;
    onProgress: (progress: { completed: number; total: number; elapsedMs: number }) => void;
  };
  const live = screen.getByText("Preparing video…");
  expect(live.getAttribute("aria-live")).toBe("polite");
  act(() => pending.onProgress({ completed: 1, total: 10, elapsedMs: 100 }));
  expect(live.textContent).toBe("Analyzing video…");
  act(() => pending.onProgress({ completed: 2, total: 10, elapsedMs: 200 }));
  expect(live.textContent).toBe("Analyzing video…");
  expect(live.querySelector("progress")).toBeNull();
  expect(screen.getByText("20%")).toBeTruthy();
  expect(screen.getByText(/2 \/ 10 frames/).closest("[aria-live]")).toBeNull();
  expect(pending.protocol).toEqual({ movement: "arm-raise", requestedView: "side" });
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Movement observations" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(pending.signal.aborted).toBe(true);
  await act(async () => finish(result));
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Movement observations" })).toBeNull();

  extractPose.mockResolvedValue(result);
  chooseProtocol("squat-front");
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  await screen.findByRole("region", { name: "Movement analysis" });
  selectClip("replacement.mp4");
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:first.mp4");
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Movement observations" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  await screen.findByRole("region", { name: "Movement analysis" });
  startOver();
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Movement observations" })).toBeNull();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:replacement.mp4");
});

it("locks a linked protocol during extraction and keeps that choice after clearing the clip", async () => {
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: () => "blob:linked.mp4",
    revokeObjectURL,
  }));
  const initialProtocolKey = protocolFromQuery(new URLSearchParams("movement=arm_raise&view=side"));
  const result = fixture("arm-raise", "side");
  let finish: (clip: PoseExtractionResult) => void = () => { throw new Error("Extraction was not started"); };
  extractPose.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));

  render(<PoseWorkbench initialProtocolKey={initialProtocolKey} />);
  const pickers = screen.getAllByRole<HTMLSelectElement>("combobox");
  expect(pickers.map(picker => picker.value)).toEqual(["arm-raise", "side"]);
  selectClip();
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  expect(pickers.every(picker => picker.matches(":disabled"))).toBe(true);
  await waitFor(() => expect(extractPose).toHaveBeenCalledTimes(1));
  const pending = extractPose.mock.calls[0][0] as { protocol: PoseProtocol; signal: AbortSignal };
  expect(pending.protocol).toEqual({ movement: "arm-raise", requestedView: "side" });

  startOver();
  expect(pending.signal.aborted).toBe(true);
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:linked.mp4");
  expect(pickers.every(picker => !picker.matches(":disabled"))).toBe(true);
  expect(pickers.map(picker => picker.value)).toEqual(["arm-raise", "side"]);
  await act(async () => finish(result));
  expect(screen.getByRole("heading", { name: "Recording checklist" })).toBeTruthy();
});

it("saves only on request, keeps the completed protocol, and resets saving for a new run or clip", async () => {
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: (file: File) => `blob:${file.name}`,
    revokeObjectURL: vi.fn(),
  }));
  const sideClip = fixture("squat", "side");
  sideClip.clip.requestedView = "front";
  obscure(sideClip, [15, 25]);
  extractPose.mockResolvedValue(sideClip);
  render(<PoseWorkbench />);
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  selectClip();
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  const button = await screen.findByRole("button", { name: "Save to History" });
  const summary = within(screen.getByRole("region", { name: "Movement analysis" }));
  fireEvent.click(screen.getByText("Technical measurements and charts"));
  fireEvent.click(screen.getByText("Change video or camera angle"));
  const diagnostics = within(screen.getByRole("region", { name: "Whole-pose tracking" }));
  expect(diagnostics.getByRole("status").textContent).toBe("Review tracking");
  expect(screen.getByText("Squat tracking · right side · Usable")).toBeTruthy();
  expect(summary.getByText("Analysis complete")).toBeTruthy();
  fireEvent.click(diagnostics.getByRole("button", { name: "Export Timestamped JSON" }));
  expect(downloadPose).toHaveBeenCalledWith(sideClip, expect.objectContaining({ qualityStatus: "caution" }));
  expect(summary.getByText("Squat — Side")).toBeTruthy();
  expect(summary.getByText(/This clip shows a clear side view\. Measurements use Squat — Side/)).toBeTruthy();
  expect(screen.getByRole("region", { name: "Your video" }).dataset.protocol).toBe("squat-front");
  expect(localStorage.getItem(historyStorageKey)).toBeNull();
  chooseProtocol("raise-side");
  fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: "  First set  " } });
  const form = button.closest("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect((await screen.findByRole("link", { name: "View history" })).getAttribute("href")).toBe("/history");
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  expect(loadSavedSessions().sessions).toEqual([expect.objectContaining({
    qualityStatus: "caution", analysisStatus: "assessed", assessmentStatus: "assessed",
    note: "First set", protocol: { movement: "squat", requestedView: "side", label: "Squat — Side" },
  })]);

  chooseProtocol("squat-front");
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  await screen.findByRole("button", { name: "Save to History" });
  expect(screen.getByLabelText<HTMLTextAreaElement>("Note (optional)").value).toBe("");
  selectClip("replacement.mp4");
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Analyze video" }));
  fireEvent.click(await screen.findByRole("button", { name: "Save to History" }));
  await screen.findByText("Session saved in this browser.");
  startOver();
  expect(screen.queryByRole("link", { name: "View history" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  expect(loadSavedSessions().sessions).toHaveLength(2);
});
it("saves individual arm angles after the movement plane is unconfirmed", async () => {
  const panel = within(await setupInvestigation(fixture("arm-raise", "front"), "raise-front"));
  fireEvent.click(panel.getByRole("button", { name: "Different or unsure" }));
  fireEvent.click(screen.getByRole("button", { name: "Save to History" }));
  await screen.findByText("Session saved in this browser.");
  const [saved] = loadSavedSessions().sessions;
  expect(saved.summaryMetrics.some(metric => metric.id === "leftArmElevation")).toBe(true);
  expect(saved.summaryMetrics.some(metric => ["peakDifference", "peakTimingOffset"].includes(metric.id))).toBe(false);
  expect(saved.observations.some(observation => observation.category === "symmetry")).toBe(false);
});

it("withholds paired results while a wrist is obscured", async () => {
  const input = fixture("arm-raise", "front");
  obscure(input, [15]);
  await setupInvestigation(input, "raise-front");
  const summary = within(screen.getByRole("region", { name: "Technical measurements" }));
  expect(summary.getByText("Left arm elevation from vertical")).toBeTruthy();
  expect(summary.queryByText("Peak elevation difference")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save to History" }));
  await screen.findByText("Session saved in this browser.");
  expect(loadSavedSessions().sessions[0].summaryMetrics.some(metric => metric.id === "peakTimingOffset")).toBe(false);
});

it("saves confirmed paired values from the same eligible reps shown in the review", async () => {
  const input = fixture("arm-raise", "front");
  obscure(input, [15], 40, 80);
  const panel = within(await setupInvestigation(input, "raise-front"));
  fireEvent.click(panel.getByRole("button", { name: "Yes, out to the sides" }));
  fireEvent.click(panel.getByRole("button", { name: "Yes, both stayed visible" }));
  expect(panel.getByRole("heading", { name: "Compare the recorded arm peaks" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Save to History" }));
  await screen.findByText("Session saved in this browser.");
  const [saved] = loadSavedSessions().sessions;
  const paired = saved.summaryMetrics.find(metric => metric.id === "peakTimingOffset");
  expect(paired?.repValues.map(rep => rep.value)).toEqual([null, 200, 200]);
  expect(saved.observations.some(observation => observation.category === "symmetry")).toBe(true);
});
