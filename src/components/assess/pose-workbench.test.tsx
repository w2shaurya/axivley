import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useImperativeHandle, type Ref } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { fixture } from "@/lib/biomechanics/__tests__/fixtures";
import { historyStorageKey, loadSavedSessions } from "@/lib/history/storage";
import { protocolFromQuery } from "@/lib/pose/protocols";
import type { PoseExtractionResult, PoseProtocol } from "@/lib/pose/types";
import { PoseWorkbench } from "./pose-workbench";
import type { ReplayHandle } from "./video-replay";

const { extractPose, seekToMs } = vi.hoisted(() => ({ extractPose: vi.fn(), seekToMs: vi.fn() }));
vi.mock("@/lib/pose/extract-pose", () => ({ extractPose }));
vi.mock("./analysis-chart", () => ({ AnalysisChart: () => null }));
vi.mock("./video-replay", () => ({
  VideoReplay: function VideoReplay({ ref }: { ref: Ref<ReplayHandle> }) {
    useImperativeHandle(ref, () => ({ seekToMs }));
    return <div aria-label="Video replay" />;
  },
}));

afterEach(() => {
  extractPose.mockReset();
  seekToMs.mockClear();
  vi.unstubAllGlobals();
  localStorage.clear();
});

function selectClip(name = "first.mp4") {
  fireEvent.change(screen.getByLabelText("Video file"), {
    target: { files: [new File(["clip"], name, { type: "video/mp4" })] },
  });
}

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
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  const summary = await screen.findByRole("region", { name: "Movement analysis" });
  expect(summary.textContent).toContain("Squat — Front");
  expect(summary.textContent).toContain("3 complete reps");
  const panel = screen.getByRole("region", { name: "Observations & Cues" });
  fireEvent.click(within(panel).getByRole("button", { name: /Jump to frame/ }));
  expect(seekToMs.mock.calls).toEqual([[2000]]);
  fireEvent.change(screen.getByLabelText("Movement and requested view"), { target: { value: "raise-side" } });
  expect(summary.textContent).toContain("Squat — Front");

  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  await waitFor(() => expect(extractPose).toHaveBeenCalledTimes(2));
  const pending = extractPose.mock.calls[1][0] as { protocol: PoseProtocol; signal: AbortSignal };
  expect(pending.protocol).toEqual({ movement: "arm-raise", requestedView: "side" });
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Observations & Cues" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(pending.signal.aborted).toBe(true);
  await act(async () => finish(result));
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Observations & Cues" })).toBeNull();

  extractPose.mockResolvedValue(result);
  fireEvent.change(screen.getByLabelText("Movement and requested view"), { target: { value: "squat-front" } });
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  await screen.findByRole("region", { name: "Movement analysis" });
  selectClip("replacement.mp4");
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:first.mp4");
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Observations & Cues" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  await screen.findByRole("region", { name: "Movement analysis" });
  fireEvent.click(screen.getByRole("button", { name: "Clear session" }));
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(screen.queryByRole("region", { name: "Observations & Cues" })).toBeNull();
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
  const picker = screen.getByLabelText<HTMLSelectElement>("Movement and requested view");
  expect(picker.value).toBe("raise-side");
  selectClip();
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  expect(picker.disabled).toBe(true);
  await waitFor(() => expect(extractPose).toHaveBeenCalledTimes(1));
  const pending = extractPose.mock.calls[0][0] as { protocol: PoseProtocol; signal: AbortSignal };
  expect(pending.protocol).toEqual({ movement: "arm-raise", requestedView: "side" });

  fireEvent.click(screen.getByRole("button", { name: "Clear session" }));
  expect(pending.signal.aborted).toBe(true);
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:linked.mp4");
  expect(picker.disabled).toBe(false);
  expect(picker.value).toBe("raise-side");
  await act(async () => finish(result));
  expect(screen.getByRole("heading", { name: "No video selected" })).toBeTruthy();
});

it("saves only on request, keeps the completed protocol, and resets saving for a new run or clip", async () => {
  vi.stubGlobal("URL", Object.assign(class extends URL {}, {
    createObjectURL: (file: File) => `blob:${file.name}`,
    revokeObjectURL: vi.fn(),
  }));
  const sideClip = fixture("squat", "side");
  sideClip.clip.requestedView = "front";
  extractPose.mockResolvedValue(sideClip);
  render(<PoseWorkbench />);
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  selectClip();
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  const button = await screen.findByRole("button", { name: "Save to History" });
  const summary = within(screen.getByRole("region", { name: "Movement analysis" }));
  expect(summary.getByText("Squat — Side")).toBeTruthy();
  expect(summary.getByText(/This clip shows a clear side view\. Measurements use Squat — Side/)).toBeTruthy();
  expect(screen.getByLabelText<HTMLSelectElement>("Movement and requested view").value).toBe("squat-front");
  expect(localStorage.getItem(historyStorageKey)).toBeNull();
  fireEvent.change(screen.getByLabelText("Movement and requested view"), { target: { value: "raise-side" } });
  fireEvent.change(screen.getByLabelText("Note (optional)"), { target: { value: "  First set  " } });
  const form = button.closest("form")!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect((await screen.findByRole("link", { name: "View history" })).getAttribute("href")).toBe("/history");
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  expect(loadSavedSessions().sessions).toEqual([expect.objectContaining({
    note: "First set", protocol: { movement: "squat", requestedView: "side", label: "Squat — Side" },
  })]);

  fireEvent.change(screen.getByLabelText("Movement and requested view"), { target: { value: "squat-front" } });
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  await screen.findByRole("button", { name: "Save to History" });
  expect(screen.getByLabelText<HTMLTextAreaElement>("Note (optional)").value).toBe("");
  selectClip("replacement.mp4");
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  fireEvent.click(await screen.findByRole("button", { name: "Save to History" }));
  await screen.findByText("Session saved in this browser.");
  fireEvent.click(screen.getByRole("button", { name: "Clear session" }));
  expect(screen.queryByRole("link", { name: "View history" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Save to History" })).toBeNull();
  expect(loadSavedSessions().sessions).toHaveLength(2);
});
