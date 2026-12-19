import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { fixture, obscure, run } from "@/lib/biomechanics/__tests__/fixtures";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import { AnalysisChart } from "./analysis-chart";
import { AnalysisReview } from "./analysis-review";
import { buildChartGroups, groupReviewHighlights } from "./analysis-view-model";
import { createReplayClock } from "./replay-clock";

afterEach(() => vi.unstubAllGlobals());

function watchChartSize() {
  const callbacks = new Set<ResizeObserverCallback>();
  class TestResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe() { callbacks.add(this.callback); }
    unobserve() { callbacks.delete(this.callback); }
    disconnect() { callbacks.delete(this.callback); }
  }
  vi.stubGlobal("ResizeObserver", TestResizeObserver);
  return (width: number) => act(() => {
    callbacks.forEach((callback) => callback([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver));
  });
}

function renderReview(analysis: MovementAnalysisResult) {
  watchChartSize();
  const clock = createReplayClock();
  const onJump = vi.fn();
  const view = render(<AnalysisReview analysis={analysis} protocolLabel="Locked protocol" durationMs={10100} clock={clock} onJump={onJump} />);
  return { ...view, clock, onJump };
}

it("renders front squat measurements and valid zero without presenting side measurements", async () => {
  renderReview(run(fixture("squat", "front")));
  const summary = screen.getByRole("region", { name: "Movement analysis" });
  expect(within(summary).getByRole("status").textContent).toBe("Assessed");
  expect(within(summary).getByText("Locked protocol")).toBeTruthy();
  expect(within(summary).getByText("3 complete reps")).toBeTruthy();
  expect(within(summary).getByText("Left knee offset").nextElementSibling?.textContent).toBe("0%");
  await screen.findByRole("region", { name: "Movement over time" });
  expect(screen.queryByText("Projected knee flexion")).toBeNull();
  expect(screen.queryByText("Trunk inclination")).toBeNull();
});

it("presents cautionary wrist and facing states with eligible measurements", () => {
  const arm = fixture("arm-raise", "front");
  obscure(arm, [15]);
  const first = renderReview(run(arm));
  expect(screen.getByText("Partial", { selector: "[role=status]" })).toBeTruthy();
  expect(screen.getByText(/Wrist visibility was low/)).toBeTruthy();
  expect(screen.getAllByText("Left arm elevation").length).toBeGreaterThan(0);
  first.unmount();

  const squat = fixture("squat", "side");
  for (const frame of squat.frames) {
    if (frame.detected) frame.landmarks[0].x = frame.landmarks[8].x - 0.1;
  }
  renderReview(run(squat));
  expect(screen.getByText("Facing unclear")).toBeTruthy();
  expect(screen.getByText(/Facing direction is unclear/)).toBeTruthy();
  expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
  expect(screen.queryByText("Peak timing offset")).toBeNull();
  expect(screen.queryByText("Left knee offset")).toBeNull();
});

it("distinguishes static recordings from partial-only clips", () => {
  const first = renderReview(run(fixture("squat", "front", { motion: () => 0 })));
  expect(screen.getByText("0 complete reps")).toBeTruthy();
  expect(screen.getByText("No repetitions detected in this clip.")).toBeTruthy();
  expect(screen.getAllByText("Unavailable")).toHaveLength(3);
  first.unmount();

  renderReview(run(fixture("squat", "front", { count: 65 })));
  expect(screen.getByText("0 complete reps · 1 partial")).toBeTruthy();
  expect(screen.getByRole("button", { name: /Jump to rep 1 bottom/ })).toBeTruthy();
  expect(screen.queryByText("No repetitions detected in this clip.")).toBeNull();
});

it.each(["squat", "arm-raise"] as const)("respects view gating for %s", (movement) => {
  const clip = fixture(movement, "side");
  clip.clip.requestedView = "front";
  renderReview(run(clip));
  expect(screen.getByRole("status").textContent).toBe("Unable to assess");
  expect(screen.getByText("View mismatch · Appears side")).toBeTruthy();
  expect(screen.queryByText("Projected knee flexion")).toBeNull();
  expect(screen.queryByText("Left knee offset")).toBeNull();
  expect(screen.queryByText("Left arm elevation")).toBeNull();
  expect(screen.queryByRole("region", { name: "Movement over time" })).toBeNull();
  if (movement === "squat") {
    expect(screen.getByText("3 complete reps")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Jump to rep 1 bottom/ })).toBeTruthy();
  } else {
    expect(screen.getByText("Rep count unavailable")).toBeTruthy();
    expect(screen.getByText("Repetition timing is unavailable for this clip.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  }
});

it("jumps to exact repetition timestamps and tracks the active row", () => {
  const analysis = run(fixture("arm-raise", "side"));
  const { clock, onJump } = renderReview(analysis);
  const [rep] = analysis.reps;
  for (const event of ["start", "peak", "end"]) {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`Jump to rep 1 ${event}`) }));
  }
  expect(onJump.mock.calls).toEqual([[rep.startMs], [rep.peakOrBottomMs], [rep.endMs]]);
  const row = screen.getByRole("rowheader", { name: "Rep 1, complete" }).closest("tr");
  act(() => clock.publish(rep.endMs));
  expect(row?.getAttribute("aria-current")).toBe("true");
  act(() => clock.publish(rep.endMs + 1));
  expect(row?.hasAttribute("aria-current")).toBe(false);
});

it("waits for a positive chart width and jumps to the same exact sample from plot and keyboard controls", () => {
  const setWidth = watchChartSize();
  const analysis = run(fixture("squat", "side"));
  const groups = buildChartGroups(analysis.series);
  const onJump = vi.fn();
  const { container } = render(<AnalysisChart groups={groups} reps={analysis.reps} turningPoint="Bottom"
    highlights={groupReviewHighlights(analysis.highlights)} durationMs={10000} clock={createReplayClock()} onJump={onJump} />);
  setWidth(0);
  expect(container.querySelector("svg")).toBeNull();
  setWidth(550);
  const plot = container.querySelector("rect.cursor-crosshair")!;
  expect(plot).toBeTruthy();
  vi.spyOn(plot, "getBoundingClientRect").mockReturnValue({ left: 40, width: 400 } as DOMRect);
  fireEvent.click(plot, { clientX: 120 });
  fireEvent.change(screen.getByRole("slider", { name: "Chart sample" }), { target: { value: "60" } });
  fireEvent.click(screen.getByRole("button", { name: "Jump to sample" }));
  expect(onJump.mock.calls).toEqual([[2000], [2000]]);
  fireEvent.click(screen.getByRole("checkbox", { name: "Show raw trace" }));
  expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: "Depth and offsets (%)" }));
  expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(2);
});
