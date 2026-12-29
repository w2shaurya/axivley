/**
 * Checks Axivley's review for withheld readings, accessible timing controls, chart alignment and
 * separate hip events.
 */

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { assessMovementAnalysis } from "@/lib/assessment/assess";
import { frontReviewFixture, fixture, motion, obscure, run, shallowFrontSquat } from "@/lib/biomechanics/__tests__/fixtures";
import { evaluatePoseQuality } from "@/lib/pose/quality";
import type { PoseExtractionResult } from "@/lib/pose/types";
import { AnalysisChart } from "./analysis-chart";
import { AnalysisReview } from "./analysis-review";
import { AnalysisSummary } from "./analysis-summary";
import { buildChartGroups, formatTime, groupReviewHighlights } from "./analysis-view-model";
import { createReplayClock } from "./replay-clock";

afterEach(() => vi.unstubAllGlobals());

const scopeDisclaimer = "Axivley provides educational 2D movement feedback. This feedback is not a medical diagnosis.";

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

function renderReview(clip: PoseExtractionResult) {
  watchChartSize();
  const clock = createReplayClock();
  const onJump = vi.fn();
  const analysis = run(clip);
  const assessment = assessMovementAnalysis(analysis, evaluatePoseQuality(clip));
  const view = render(<AnalysisReview analysis={analysis} assessment={assessment}
    durationMs={10100} clock={clock} onJump={onJump} />);
  const technical = screen.getByText("Technical measurements and charts");
  expect(technical.closest("details")?.open).toBe(false);
  fireEvent.click(technical);
  for (const explanation of screen.queryAllByText("What does this mean?")) fireEvent.click(explanation);
  return { ...view, clock, onJump };
}

function assessmentPanel() {
  return within(screen.getByRole("region", { name: "Movement observations" }));
}

it.each(["front squat", "count-only squat", "front arm raise"] as const)("shows the single-limb count source for a %s", scenario => {
  const input = scenario === "front arm raise" ? fixture("arm-raise", "front") :
    fixture("squat", scenario === "front squat" ? "front" : "side");
  if (scenario === "front squat") {
    for (const { landmarks } of input.frames) landmarks[27].x = -0.01;
  } else if (scenario === "count-only squat") {
    input.clip.requestedView = "front";
    obscure(input, [11]);
    obscure(input, [23], 55, 65);
  } else {
    input.frames[60].landmarks[13].x = -0.01;
  }
  const analysis = run(input);
  expect(analysis).toMatchObject({ trackingSource: "right", countEligible: true, completeRepCount: 3 });
  const notice = /Rep count uses one (leg|arm)/u;
  expect(analysis.limitations).toEqual(expect.arrayContaining([expect.stringMatching(notice)]));
  render(<AnalysisSummary analysis={analysis} assessment={assessMovementAnalysis(analysis, evaluatePoseQuality(input))} />);
  expect(screen.getByText("3 complete reps")).toBeTruthy();
  if (scenario === "count-only squat") {
    expect(analysis.movementQuality.reliabilityStatus).toBe("unusable");
    expect(screen.getByText("Rep count only")).toBeTruthy();
  }
  expect(within(screen.getByRole("list", { name: "Measurement limitations" })).getByText(notice)).toBeTruthy();
});

it("shows withheld shallow squat readings before the technical disclosure opens", () => {
  const clip = shallowFrontSquat();
  const analysis = run(clip);
  const assessment = assessMovementAnalysis(analysis, evaluatePoseQuality(clip));
  render(<AnalysisReview assessment={assessment} analysis={analysis} onJump={vi.fn()}
    clock={createReplayClock()} durationMs={clip.clip.durationS * 1000} />);
  const summary = within(screen.getByRole("region", { name: "Movement analysis" }));
  expect(summary.getByText("Limited analysis")).toBeTruthy();
  expect(summary.getByRole("list", { name: "Measurement limitations" }).textContent).toMatch(/knee readings are unavailable.*15% hip drop/i);
  expect(screen.getByText("Technical measurements and charts").closest("details")?.open).toBe(false);
  expect(screen.queryByRole("list", { name: "Movement observations" })).toBeNull();
});

it("renders front squat measurements and valid zero without presenting side measurements", async () => {
  const { onJump } = renderReview(fixture("squat", "front"));
  const summary = screen.getByRole("region", { name: "Movement analysis" });
  expect(within(summary).getByRole("status").textContent).toBe("Analysis complete");
  expect(within(summary).getByText("Squat — Front")).toBeTruthy();
  expect(within(summary).getByText("3 complete reps")).toBeTruthy();
  const technical = within(screen.getByRole("region", { name: "Technical measurements" }));
  const knees = within(technical.getByRole("table", { name: "Knee measurements" }));
  expect(knees.getByRole("columnheader", { name: "Left knee" })).toBeTruthy();
  expect(knees.getByRole("rowheader", { name: "Median positional peak" }).nextElementSibling?.textContent).toBe("0.0%");
  expect(knees.getByText("Median change at positional peaks").nextElementSibling?.nextElementSibling?.textContent).toBe("+15.0\u00a0pp");
  expect(technical.getByText("Hip standing alignment").nextElementSibling?.textContent).toBe("0.0%");
  expect(technical.getByText("Median of largest hip excursions from standing").nextElementSibling?.textContent).toBe("0.0\u00a0pp");
  const rep = screen.getByRole("rowheader", { name: "Rep 1, complete" }).closest("tr")!;
  expect(within(rep).getByText("Right knee change from standing at positional peak").nextElementSibling?.textContent).toContain("+15.0\u00a0pp · Rep 1 at 2.000");
  expect(within(rep).getByText("Largest hip excursion from standing").nextElementSibling?.textContent).toContain("0.0\u00a0pp");
  const panel = assessmentPanel();

  expect(panel.getByText("Right knee · Flagged in 3 of 3 measured reps")).toBeTruthy();
  expect(panel.getByText(/farther inward/).textContent).not.toContain("2.000");
  fireEvent.click(panel.getByText("What does this mean?"));
  const evidence = panel.getByText("Measurements and review criteria");
  expect(evidence.closest("details")?.open).toBe(false);
  fireEvent.click(evidence);
  expect(panel.getAllByText("+15.0%")[0]).toBeTruthy();
  expect(panel.getByText(scopeDisclaimer)).toBeTruthy();
  fireEvent.click(panel.getByRole("button", { name: /View rep 1 at 2.0.*Rep 1 right knee offset/ }));
  expect(onJump.mock.calls).toEqual([[2000]]);
  fireEvent.click(panel.getByText("Not evaluated in this view"));
  expect(panel.getByText("Side-on knee flexion").closest("details")?.open).toBe(true);
  await screen.findByRole("region", { name: "Movement over time" });
  expect(screen.queryByText("Projected knee flexion")).toBeNull();
  expect(screen.queryByText("Trunk inclination")).toBeNull();
});

it("presents cautionary wrist and facing states with eligible measurements", () => {
  const arm = fixture("arm-raise", "front");
  obscure(arm, [15]);
  const first = renderReview(arm);
  expect(screen.getByText("Limited analysis", { selector: "[role=status]" })).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Movement analysis" })).getByText(/Wrist visibility was low/)).toBeTruthy();
  expect(screen.getAllByText("Left arm elevation from vertical").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Left upper-arm angle from torso").length).toBeGreaterThan(0);
  expect(screen.getByText("Limited analysis")).toBeTruthy();
  expect(assessmentPanel().getByText(scopeDisclaimer)).toBeTruthy();
  expect(assessmentPanel().getByText("156.0°")).toBeTruthy();
  expect(assessmentPanel().getByText(/Wrist visibility was reduced/)).toBeTruthy();
  first.unmount();

  const squat = fixture("squat", "side");
  for (const frame of squat.frames) {
    if (frame.detected) frame.landmarks[0].x = frame.landmarks[8].x - 0.1;
  }
  renderReview(squat);
  expect(screen.getByText("Facing unclear")).toBeTruthy();
  expect(within(screen.getByRole("region", { name: "Movement analysis" })).getByText(/Facing direction is unclear/)).toBeTruthy();
  expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(0);
  expect(screen.queryByText("Peak timing offset")).toBeNull();
  expect(screen.queryByText("Left knee offset")).toBeNull();
});

it.each([1, 5])("renders the review badge for %d of 5 eligible reps", affected => {
  const clip = fixture("squat", "front", { count: 460, motion: i => motion(i % 90) });
  if (affected === 1) for (const { frameIndex, landmarks } of clip.frames) {
    if (frameIndex > 100) landmarks[26].x = landmarks[28].x;
  }
  renderReview(clip);
  const card = assessmentPanel().getByRole("heading", { name: "Knee position inside the ankle" }).closest("li")!;
  expect(within(card).getByText(`Right knee · Flagged in ${affected} of 5 measured reps`)).toBeTruthy();
});

it("jumps to the peak forward trunk sample when it follows the squat bottom", () => {
  const clip = fixture("squat", "side", { lean: index => 55 * motion(index - 3) });
  const { onJump } = renderReview(clip);
  expect(within(screen.getByRole("region", { name: "Technical measurements" }))
    .getByText("Median of each rep’s largest trunk angle")).toBeTruthy();
  expect(assessmentPanel().getByText("Median of the most forward trunk angles")).toBeTruthy();
  expect(assessmentPanel().getByText("Peak forward trunk angle")).toBeTruthy();
  fireEvent.click(assessmentPanel().getByRole("button", { name: /Rep 1 peak forward trunk angle/ }));
  expect(onJump.mock.calls).toEqual([[2100]]);
});

it("shows requested arm protocol and mismatch guidance while withholding metrics", () => {
  const clip = fixture("arm-raise", "side");
  clip.clip.requestedView = "front";
  renderReview(clip);
  expect(screen.getByText("Requested Arm Raise — Front")).toBeTruthy();
  expect(screen.getByText("View differs from request")).toBeTruthy();
  expect(assessmentPanel().getByText(/select the side arm-raise protocol/)).toBeTruthy();
  expect(assessmentPanel().queryByRole("list", { name: "Movement observations" })).toBeNull();
  expect(screen.queryByText("Right upper-arm angle from torso")).toBeNull();
});

it("distinguishes static recordings from partial-only clips", () => {
  const first = renderReview(fixture("squat", "front", { motion: () => 0 }));
  expect(screen.getByText("0 complete reps")).toBeTruthy();
  expect(screen.getByText(/No complete repetitions detected/)).toBeTruthy();
  expect(screen.getByText("No repetitions detected in this clip.")).toBeTruthy();
  expect(screen.getAllByText("Unavailable")).toHaveLength(7);
  expect(screen.getByText("Limited analysis")).toBeTruthy();
  expect(assessmentPanel().queryByRole("list", { name: "Movement observations" })).toBeNull();
  first.unmount();

  renderReview(fixture("squat", "front", { count: 65 }));
  expect(screen.getByText("0 complete reps · 1 partial")).toBeTruthy();
  expect(screen.getByText(/Only partial reps were detected/)).toBeTruthy();
  expect(screen.getByRole("button", { name: /Jump to rep 1 Bottom \d+\.\d{3}\s+s/ })).toBeTruthy();
  expect(screen.queryByText("No repetitions detected in this clip.")).toBeNull();
});

it.each(["squat", "arm-raise"] as const)("respects uncertain view gating for %s", (movement) => {
  const clip = fixture(movement, "front");
  for (const frame of clip.frames) {
    if (!frame.detected) continue;
    frame.landmarks[11].x -= 28 / clip.clip.widthPx;
    frame.landmarks[12].x += 28 / clip.clip.widthPx;
  }
  renderReview(clip);
  const summary = within(screen.getByRole("region", { name: "Movement analysis" }));
  expect(summary.getByRole("status").textContent).toBe(movement === "squat" ? "Rep count only" : "Unable to assess");
  const panel = assessmentPanel();

  expect(panel.getByText(scopeDisclaimer)).toBeTruthy();
  expect(panel.getByText(/avoid a diagonal angle/)).toBeTruthy();
  expect(panel.queryByRole("list", { name: "Movement observations" })).toBeNull();
  expect(screen.getByText("View uncertain")).toBeTruthy();
  expect(screen.queryByText("Projected knee flexion")).toBeNull();
  expect(screen.queryByText("Left knee offset")).toBeNull();
  expect(screen.queryByText("Left arm elevation from vertical")).toBeNull();
  expect(screen.queryByRole("region", { name: "Movement over time" })).toBeNull();
  if (movement === "squat") {
    expect(screen.getByText("3 complete reps")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Jump to rep 1 Bottom \d+\.\d{3}\s+s/ })).toBeTruthy();
  } else {
    expect(screen.getByText("Rep count unavailable")).toBeTruthy();
    expect(screen.getByText("Repetition timing is unavailable for this clip.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  }
});

it("includes each visible timing label and timestamp together in its accessible name", () => {
  renderReview(fixture("squat", "front"));
  const buttons = screen.getAllByRole("button", { name: /^Jump to rep / });
  expect(buttons).toHaveLength(9);
  for (const button of buttons) {
    const visible = button.textContent!.replace(/\s+/gu, " ");
    expect(visible).toMatch(/^(Start|Bottom|End) \d+\.\d{3} s$/u);
    expect(button.getAttribute("aria-label")?.replace(/\s+/gu, " ")).toContain(visible);
  }
});

it("jumps to exact repetition timestamps and tracks the active row", () => {
  const clip = fixture("arm-raise", "side");
  const analysis = run(clip);
  const { clock, onJump } = renderReview(clip);
  const [rep] = analysis.reps;
  for (const [event, timestamp] of [["Start", rep.startMs], ["Peak", rep.peakOrBottomMs], ["End", rep.endMs]] as const) {
    fireEvent.click(screen.getByRole("button", { name: `Jump to rep 1 ${event} ${formatTime(timestamp)}` }));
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
  expect(container.querySelector("svg.recharts-surface")).toBeNull();
  setWidth(550);
  const plot = container.querySelector("rect.cursor-crosshair")!;
  expect(plot).toBeTruthy();
  vi.spyOn(plot, "getBoundingClientRect").mockReturnValue({ left: 40, width: 400 } as DOMRect);
  fireEvent.click(plot, { clientX: 120 });
  fireEvent.change(screen.getByRole("slider", { name: "Chart sample" }), { target: { value: "60" } });
  fireEvent.click(screen.getByRole("button", { name: "Jump to sample" }));
  expect(onJump.mock.calls).toEqual([[2000], [2000]]);
  const values = within(screen.getByRole("group", { name: "Chart sample values" }));
  expect(values.getByText(/2000 ms/)).toBeTruthy();
  expect(values.getByText(groups[0].series[0].label)).toBeTruthy();
  const trace = groups[0].series[0];
  const exact = values.getByText("Exact smoothed values");
  fireEvent.click(exact);
  expect(exact.closest("details")?.textContent).toContain(`${groups[0].rows[60][trace.id + "-smoothed"]}${groups[0].unit}`);
  expect(container.querySelector(".recharts-tooltip-wrapper")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "Show raw trace" }));
  expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: "Depth and offsets (%)" }));
  expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(2);
});

it("switches from positional percentages to neutral changes on a separate axis", () => {
  const setWidth = watchChartSize();
  const analysis = run(fixture("squat", "front"));
  const { container } = render(<AnalysisChart groups={buildChartGroups(analysis.series)} reps={analysis.reps} turningPoint="Bottom"
    highlights={groupReviewHighlights(analysis.highlights)} durationMs={10000} clock={createReplayClock()} onJump={vi.fn()} />);
  setWidth(550);
  const curves = container.querySelectorAll(".recharts-line-curve");
  expect(curves).toHaveLength(4);
  expect(new Set(Array.from(curves, curve => curve.getAttribute("stroke-dasharray"))).size).toBe(4);
  expect(screen.getByText(/Review highlights/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Changes from standing (pp)" }));
  expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(3);
  const readout = screen.getByRole("slider", { name: "Chart sample" }).getAttribute("aria-valuetext");
  expect(readout).toContain("0.0\u00a0pp");
  expect(readout).not.toMatch(/[%°]/);
  expect(screen.queryByText(/Review highlights/)).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "Show raw trace" }));
  expect(container.querySelectorAll(".recharts-line-curve")).toHaveLength(6);
});

it("shows usable movement tracking and no squat guidance for a hidden wrist", () => {
  const input = fixture("squat", "side");
  obscure(input, [16]);
  renderReview(input);
  expect(screen.getByText("Squat tracking · right side · Usable")).toBeTruthy();
  expect(screen.getByText("Analysis complete")).toBeTruthy();
  expect(assessmentPanel().queryByText("For your next recording")).toBeNull();
});

it("seeks to the hip position and excursion separately and shows one knee crossing", async () => {
  const { onJump } = renderReview(frontReviewFixture());
  const chart = within(await screen.findByRole("region", { name: "Movement over time" }));
  expect(assessmentPanel().getByText(/knee · Flagged in 1 of 3 measured reps/)).toBeTruthy();
  fireEvent.click(chart.getByRole("button", { name: /Hip review peak.*1.800/ }));
  fireEvent.click(chart.getByRole("button", { name: "Changes from standing (pp)" }));
  fireEvent.click(chart.getByRole("button", { name: /Hip change at review peak.*1.800/ }));
  fireEvent.click(chart.getByRole("button", { name: /Largest hip excursion.*5.400/ }));
  expect(onJump.mock.calls).toEqual([[1800], [1800], [5400]]);
});
