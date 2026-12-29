/**
 * Checks Axivley's symptom intake for skipped answers, regional screening, note limits and print
 * consent.
 */

import { describe, expect, it } from "vitest";
import { anatomyRegions, type RegionId } from "@/lib/anatomy/regions";
import { currentPrompt, intakeSummary, symptomNoteLimit, updateIntake, type Intake } from "./intake";

function start(id: RegionId) {
  return updateIntake({ status: "idle" }, { type: "start", region: anatomyRegions.find(region => region.id === id)! });
}

function answer(state: Intake, value: string | string[]) {
  return updateIntake(updateIntake(state, { type: "answer", value }), { type: "next" });
}

function skipTo(state: Intake, field: string) {
  let next = state;
  while (next.status === "questions" && next.field !== field) next = updateIntake(next, { type: "skip" });
  if (next.status !== "questions") throw new Error(`Could not reach ${field}`);
  return next;
}

describe("symptom intake", () => {
  it("records intensity zero and leaves skipped answers out of the summary", () => {
    const side = answer(start("anterior-knee"), "Front of knee");
    const intensity = updateIntake(side, { type: "skip" });
    const sensation = answer(intensity, "0 · None");
    const review = updateIntake(sensation, { type: "stop" });
    expect(review.status).toBe("review");
    if (review.status !== "review") throw new Error("Expected a review");
    expect(intakeSummary(review).rows).toEqual([
      { label: "Location", value: "Front of knee" }, { label: "Intensity", value: "0 / 10" },
    ]);
    expect(updateIntake(review, { type: "edit" })).toMatchObject({ status: "questions", field: "location" });
    expect(updateIntake(review, { type: "clear" })).toEqual({ status: "idle" });
  });

  it("uses onset to order regional checks and shows only positively reported items", () => {
    const onset = skipTo(answer(start("lateral-hip"), "Outer hip"), "onset");
    const screening = answer(onset, "Suddenly");
    expect(screening).toMatchObject({ status: "questions", field: "check-1" });
    const followUp = answer(screening, "Yes");
    const review = answer(followUp, "Unsure");
    if (review.status === "idle") throw new Error("Expected a draft");
    expect(intakeSummary(review).flags).toEqual([{
      question: "Did severe hip pain start suddenly, or is the hip hot and swollen?",
      guidance: review.region.seekCareGuidance[1],
    }]);
    const edit = updateIntake(review, { type: "edit" });
    const noLocation = updateIntake(edit, { type: "skip" });
    if (noLocation.status === "idle") throw new Error("Expected a draft");
    expect(intakeSummary(noLocation).flags).toEqual([]);
    expect(noLocation.answers["check-1"]).toBeUndefined();
  });

  it.each(anatomyRegions)("covers the reviewed guidance for $id with onset unanswered", region => {
    let step = skipTo(answer(start(region.id), region.name), "check-0");
    const guidance: string[] = [];
    while (step.status === "questions") {
      const prompt = currentPrompt(step);
      if (prompt.kind !== "check") break;
      guidance.push(prompt.guidance);
      const next = answer(step, "No");
      if (next.status !== "questions") throw new Error("Expected more questions");
      step = next;
    }
    expect(guidance).toEqual(region.seekCareGuidance);
    expect(intakeSummary(step).flags).toEqual([]);
  });

  it("caps notes, excludes them by default, and keeps them out of screening", () => {
    const note = skipTo(start("lumbar"), "note");
    const review = answer(note, "new numbness ".repeat(30));
    if (review.status !== "review") throw new Error("Expected a review");
    expect(String(review.answers.note)).toHaveLength(symptomNoteLimit);
    expect(intakeSummary(review)).toEqual({ rows: [], flags: [] });
    expect(intakeSummary(review, "include").rows[0].value).toHaveLength(symptomNoteLimit);
  });
});
