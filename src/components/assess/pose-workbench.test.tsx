import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { fixture } from "@/lib/biomechanics/__tests__/fixtures";
import type { PoseExtractionResult, PoseProtocol } from "@/lib/pose/types";
import { PoseWorkbench } from "./pose-workbench";

const { extractPose } = vi.hoisted(() => ({ extractPose: vi.fn() }));
vi.mock("@/lib/pose/extract-pose", () => ({ extractPose }));
vi.mock("./video-replay", () => ({ VideoReplay: () => <div aria-label="Video replay" /> }));

afterEach(() => {
  extractPose.mockReset();
  vi.unstubAllGlobals();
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
  const observers = class implements ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  vi.stubGlobal("ResizeObserver", observers);
  const result = fixture("squat", "front");
  let finish: (clip: PoseExtractionResult) => void = () => { throw new Error("Extraction was not started"); };
  extractPose.mockResolvedValueOnce(result).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));

  render(<PoseWorkbench />);
  selectClip();
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  const summary = await screen.findByRole("region", { name: "Movement analysis" });
  expect(summary.textContent).toContain("Squat — Front");
  expect(summary.textContent).toContain("3 complete reps");
  fireEvent.change(screen.getByLabelText("Movement and requested view"), { target: { value: "raise-side" } });
  expect(summary.textContent).toContain("Squat — Front");

  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  await waitFor(() => expect(extractPose).toHaveBeenCalledTimes(2));
  const pending = extractPose.mock.calls[1][0] as { protocol: PoseProtocol; signal: AbortSignal };
  expect(pending.protocol).toEqual({ movement: "arm-raise", requestedView: "side" });
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(pending.signal.aborted).toBe(true);
  await act(async () => finish(result));
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();

  extractPose.mockResolvedValue(result);
  fireEvent.change(screen.getByLabelText("Movement and requested view"), { target: { value: "squat-front" } });
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  await screen.findByRole("region", { name: "Movement analysis" });
  selectClip("replacement.mp4");
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:first.mp4");
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Extract pose" }));
  await screen.findByRole("region", { name: "Movement analysis" });
  fireEvent.click(screen.getByRole("button", { name: "Clear session" }));
  expect(screen.queryByRole("region", { name: "Movement analysis" })).toBeNull();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:replacement.mp4");
});
