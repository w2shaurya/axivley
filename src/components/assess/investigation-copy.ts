/** Supplies Axivley's guided review prompts, answer labels and outcome headings. */

import type { Choices, Outcome, Step } from "@/lib/investigation/types";

export const questions = {
  capture_setup: "Check your recording setup",
  timing_setup: "Keep timing or adjust the setup?",
  knee_setup: "Do you have another recording to compare? If so, did your stance and camera position match?",
  arm_plane: "Did you raise both arms out to the sides?",
  arm_visibility: "Did both arms and wrists stay visible?",
} satisfies Record<Step, string>;

export const choices = {
  capture_setup: { retry: "Retry with updated setup", skip: "Skip" },
  timing_setup: { adjust: "Adjust the setup", keep_timing: "Finish with timing", skip: "Skip" },
  knee_setup: { compare: "Compare with a similar setup", changed: "My stance or setup changed",
    unsure: "I’m unsure", skip: "Review this recording only" },
  arm_plane: { confirmed: "Yes, out to the sides", unsure: "Different or unsure", skip: "Skip" },
  arm_visibility: { confirmed: "Yes, both stayed visible", unsure: "Obscured or unsure", skip: "Skip" },
} satisfies { [K in Step]: Record<Choices[K], string> };

export const summaries = {
  retry_capture: "Setup to try", finish_capture: "Capture summary", adjust_timing: "Timing and setup",
  finish_timing: "Timing summary", compare_saved: "Compare with your saved squat",
  matched_recheck: "Optional matched re-check", setup_changed: "Starting setup changed",
  setup_unsure: "Setup comparison is uncertain", knee_summary: "Knee position summary",
  arm_comparison: "Compare the recorded arm peaks", withheld_plane: "Arm comparison withheld",
  withheld_visibility: "Arm comparison withheld", no_findings: "Review summary", other_findings: "Review summary",
} satisfies Record<Outcome, string>;

/**
 * Resolve an answer within its question's choices, falling back to the stored answer when no label
 * matches.
 */
export function answerLabel(step: Step, answer: Choices[Step]) {
  const labels: Record<Step, Partial<Record<Choices[Step], string>>> = choices;
  return labels[step][answer] ?? answer;
}
