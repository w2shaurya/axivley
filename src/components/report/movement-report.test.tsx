/**
 * Checks Axivley's printed front squat evidence for distinct hip events, knee counts and exact
 * timestamps.
 */

import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { frontReviewFixture } from "@/lib/biomechanics/__tests__/fixtures";
import { reviewExtraction } from "@/lib/investigation/review-extraction";
import { startInvestigation } from "@/lib/investigation/session";
import { MovementReport } from "./movement-report";

it("prints separate hip events, knee counts and exact times", () => {
  const review = reviewExtraction(frontReviewFixture());
  const investigation = startInvestigation(1, review.analysis, review.assessment, review.quality);
  const { container } = render(<MovementReport input={{ ...review, investigation, source: "local" }}
    request={{ generatedAt: new Date(), note: "omit" }} />);
  expect(container.textContent).toContain("1 of 3 eligible reps above 10.0%");
  expect(container.textContent).toMatch(/\+1.0\s+pp · Rep 1 at 1.800\s+s \(1800 ms\)/);
  expect(container.textContent).toMatch(/-4.0\s+pp · Rep 2 at 5.400\s+s \(5400 ms\)/);
});
