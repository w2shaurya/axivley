/** Checks Axivley's printable readings, example labels, arm confirmation and per-print note consent. */

import { expect, it } from "vitest";
import { fixture } from "@/lib/benchmark/synthetic-pose";
import { shallowFrontSquat } from "@/lib/biomechanics/__tests__/fixtures";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { advanceInvestigation, startInvestigation } from "@/lib/investigation/session";
import { loadSampleSession } from "@/lib/sample/session";
import { movementReport } from "./movement-report-model";

const request = { generatedAt: new Date("2026-01-01T12:30:00Z"), note: "omit" } as const;

it("prints the shallow squat count with both knee readings unavailable", () => {
  const review = reviewExtraction(shallowFrontSquat());
  const investigation = startInvestigation(1, review.analysis, review.assessment, review.quality);
  const report = movementReport({ ...review, source: "local", investigation }, request);
  expect(report.session).toContainEqual({ label: "Complete reps", value: "1" });
  for (const label of ["Left knee median positional peak", "Right knee median positional peak"]) {
    expect(report.metrics).toContainEqual(expect.objectContaining({ label, status: "unavailable", value: "Unavailable" }));
  }
  expect(report.findings.some(finding => finding.id === "front_squat_knee_medial_offset")).toBe(false);
});

it("annotates the synthetic report with actual versions, measurements, recurrence, and exact replay times", () => {
  const session = loadSampleSession(1);
  const report = movementReport({ ...session, source: "sample" }, request);
  expect(report.sourceLabel).toBe("Synthetic sample demo");
  expect(report.generatedAt).toBe(request.generatedAt);
  expect(report.session).toEqual(expect.arrayContaining([
    { label: "Requested protocol", value: "Squat — Front" },
    { label: "Effective protocol", value: "Squat — Front" },
    { label: "Complete reps", value: "3" },
    { label: "Partial reps", value: "0" },
    { label: "Measurement configuration", value: session.analysis.configVersion },
    { label: "Assessment rules", value: session.assessment.rulesVersion },
  ]));
  expect(report.metrics.map(({ value }) => value)).toEqual(expect.arrayContaining(["+15.0%", "+15.0\u00a0pp"]));
  expect(report.findings[0].recurrence.join(" ")).toMatch(/3 of 3 eligible reps above the review range.*2000 ms/);
  expect(report.findings[0].jump).toContain("2000 ms");
  expect(report.reps[0].start).toContain(`${session.analysis.reps[0].startMs} ms`);
});

it("follows the same arm gate before confirmation, after confirmation, and when revising", () => {
  const review = reviewExtraction(fixture("arm-raise", "front"));
  const initial = startInvestigation(3, review.analysis, review.assessment, review.quality);
  const report = (investigation = initial) => movementReport({ ...review, source: "local", investigation }, request);
  expect(report().metrics.map(({ value }) => value).join()).toContain("°");
  expect(JSON.stringify(report().findings)).not.toMatch(/left arm reached higher|peaked later/i);
  expect(report().metrics.some(({ label }) => label === "Peak timing offset")).toBe(false);
  const plane = advanceInvestigation(initial, { type: "answer", runId: 3, revision: initial.revision, step: "arm_plane", choice: "confirmed" });
  expect(report(plane).comparisonNotice).toBeTruthy();
  const confirmed = advanceInvestigation(plane, { type: "answer", runId: 3, revision: plane.revision, step: "arm_visibility", choice: "confirmed" });
  const visible = report(confirmed);
  expect(visible.comparisonNotice).toBeNull();
  expect(visible.metrics).toContainEqual(expect.objectContaining({ label: "Peak timing offset", value: "200\u00a0ms" }));
  expect(visible.findings[0].recurrence.join()).toMatch(/Left peak .*2200 ms.*Right peak .*2000 ms/);
  expect(visible.investigation.answers).toHaveLength(2);
  const revised = advanceInvestigation(confirmed, { type: "revise", runId: 3, revision: confirmed.revision, step: "arm_plane" });
  expect(report(revised).metrics).toEqual(report().metrics);
});

it("uses only pause guidance by default and includes a note only for that print request", () => {
  const session = loadSampleSession(2);
  const active = session.investigation;
  const answered = advanceInvestigation(active, { type: "answer", runId: 2, revision: active.revision, step: "knee_setup", choice: "changed" });
  const paused = advanceInvestigation(answered, { type: "report_symptoms", runId: 2, revision: answered.revision });
  const investigation = advanceInvestigation(paused, { type: "set_note", runId: 2, revision: paused.revision, value: "private pause note" });
  const input = { ...session, source: "sample", investigation } as const;
  expect(movementReport(input, request).investigation).toMatchObject({ title: "Movement review paused", note: "", answers: [] });
  expect(movementReport(input, { ...request, note: "include" }).investigation.note).toBe("private pause note");
  expect(movementReport(input, request).captureGuidance).toEqual([]);
});

it("prints global diagnostic messages separately from movement limitations", () => {
  const input = fixture("squat", "side");
  for (const frame of input.frames) frame.landmarks[15].visibility = 0.1;
  const review = reviewExtraction(input);
  const investigation = startInvestigation(1, review.analysis, review.assessment, review.quality);
  const report = movementReport({ ...review, source: "local", investigation }, request);
  expect(report.session).toEqual(expect.arrayContaining([
    { label: "Whole-pose tracking", value: "Review tracking" },
    { label: "Whole-pose diagnostic", value: review.quality.messages[0] },
    { label: "Movement tracking", value: "Usable tracking" },
    { label: "Measured side", value: "right" },
    { label: "Assessment", value: "Analysis complete" },
  ]));
  expect(report.limitations).not.toContain(review.quality.messages[0]);
});
