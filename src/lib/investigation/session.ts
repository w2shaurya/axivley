/** Manages Axivley's in-memory guided review, including answer changes and symptom pauses. */

import { anatomyRegions } from "@/lib/anatomy/regions";
import type { MovementAssessmentResult } from "@/lib/assessment/types";
import type { MovementAnalysisResult } from "@/lib/biomechanics/types";
import type { SavedSessionRecord } from "@/lib/history/record";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import { armComparisonDecision } from "./arm-comparison";
import { deriveEvidence } from "./evidence";
import { stepOrder, type Decision, type InvestigationAction, type InvestigationState, type Outcome } from "./types";

export const symptomNoteLimit = 160;
const completionReasons = {
  retry_capture: "The updated setup gives the missing view or landmarks a better chance to be visible.",
  finish_capture: "Movement measurements are unavailable for this recording. You can keep the capture guidance for later.",
  adjust_timing: "The timing is available now. The suggested setup can give a clearer view of the withheld measurements.",
  finish_timing: "The count and available timings are the results this recording supports.",
  compare_saved: "With a similar stance, camera angle and pace, the saved and current measurements give you two recordings to compare.",
  matched_recheck: "There is no compatible saved comparison. If you choose another recording, keep the stance, camera position and pace similar.",
  setup_changed: "A different stance or camera setup can change the projected offset. Review the positions in this clip on their own.",
  setup_unsure: "The setups may differ. Review the measured positions in this clip on their own.",
  knee_summary: "Review the knee position at each marked frame.",
  arm_comparison: "You confirmed the movement plane and visibility. The available 2D readings can now be compared.",
  withheld_plane: "Left-to-right comparison is withheld because the movement plane was unconfirmed or skipped.",
  withheld_visibility: "Left-to-right comparison is withheld because visibility was unconfirmed or skipped.",
  no_findings: "",
  other_findings: "",
} satisfies Record<Outcome, string>;

function complete(currentStep: Outcome, reason = completionReasons[currentStep]): Decision {
  return { status: "completed", currentStep, nextStep: null, reason };
}

function initialDecision({ evidence, initialReason: reason }: Pick<InvestigationState, "evidence" | "initialReason">): Decision {
  switch (evidence.kind) {
    case "capture": return { status: "active", currentStep: "capture_setup",
      nextStep: { retry: "retry_capture", skip: "finish_capture" }, reason };
    case "timing": return { status: "active", currentStep: "timing_setup",
      nextStep: { adjust: "adjust_timing", keep_timing: "finish_timing", skip: "finish_timing" }, reason };
    case "knee": return { status: "active", currentStep: "knee_setup",
      nextStep: { compare: evidence.prior ? "compare_saved" : "matched_recheck", changed: "setup_changed",
        unsure: "setup_unsure", skip: "knee_summary" }, reason };
    case "arm": return { status: "active", currentStep: "arm_plane",
      nextStep: { confirmed: "arm_visibility", unsure: "withheld_plane", skip: "withheld_plane" }, reason };
    case "summary": return complete(evidence.outcome, reason);
  }
}

/** Rebuild the current branch from the initial evidence and recorded answers. */
function deriveDecision(state: Pick<InvestigationState, "evidence" | "initialReason" | "answers">): Decision {
  const first = initialDecision(state);
  if (first.status !== "active") return first;
  const choice = state.answers[first.currentStep];
  const next: Partial<Record<string, Outcome | "arm_visibility">> = first.nextStep;
  const destination = choice === undefined ? undefined : next[choice];
  if (!destination) return first;
  if (destination !== "arm_visibility") return complete(destination);
  const visibility = state.answers.arm_visibility;
  if (visibility !== undefined) return complete(visibility === "confirmed" ? "arm_comparison" : "withheld_visibility");
  return { status: "active", currentStep: "arm_visibility",
    nextStep: { confirmed: "arm_comparison", unsure: "withheld_visibility", skip: "withheld_visibility" },
    reason: "You confirmed the raise was out to the sides. Check that both arms and wrists stayed visible." };
}

/**
 * Initialize a review for one extraction run with optional saved comparisons and complete rep
 * timings.
 */
export function startInvestigation(runId: number, analysis: MovementAnalysisResult, assessment: MovementAssessmentResult,
  quality: PoseQualitySummary, history: readonly SavedSessionRecord[] = []): InvestigationState {
  const { evidence, reason, observations, reps } = deriveEvidence(analysis, assessment, quality, history);
  const comparisonSupport: InvestigationState["comparisonSupport"] = evidence.kind === "arm" ? "available" :
    analysis.movement === "arm-raise" && analysis.viewCheck.effectiveView === "front" && analysis.completeRepCount
      ? "unavailable" : "not_applicable";
  const hip = assessment.frontSquat?.hip;
  const state = { runId, revision: 0, initialReason: reason, evidence, observations, comparisonSupport,
    ...(hip?.trigger && { hip }),
    completeRepCount: analysis.completeRepCount, answers: {},
    reps: reps.map(({ repIndex, startMs, peakOrBottomMs, endMs, durationMs }) =>
      ({ repIndex, startMs, peakOrBottomMs, endMs, durationMs })),
  };
  return { ...state, decision: initialDecision(state) };
}

function updateSymptoms(state: InvestigationState, action: InvestigationAction) {
  const { decision } = state;
  if (decision.status !== "paused_for_symptoms") return state;
  switch (action.type) {
    case "clear_symptoms": return { ...state, decision: { ...decision, region: null, note: "" } };
    case "set_note":
      return typeof action.value === "string" && action.value.length <= symptomNoteLimit
        ? { ...state, decision: { ...decision, note: action.value } } : state;
    case "set_region": {
      const region = anatomyRegions.find(item => item.id === action.value)?.id ?? null;
      return region || action.value === null ? { ...state, decision: { ...decision, region } } : state;
    }
    default: return state;
  }
}

/** Ignore stale run IDs and revisions. Apply answers, edits or symptom actions to the current review. */
export function advanceInvestigation(state: InvestigationState, action: InvestigationAction): InvestigationState {
  if (action.runId !== state.runId || action.revision !== state.revision) return state;
  const { decision, revision } = state;
  if (decision.status === "paused_for_symptoms") return updateSymptoms(state, action);
  if (action.type === "report_symptoms") return { ...state, revision: revision + 1,
    decision: { status: "paused_for_symptoms", currentStep: "symptoms", nextStep: null, region: null, note: "",
      reason: "Movement review is paused. You can open the symptom map for guidance on when to seek care." } };
  if (action.type === "stop" && decision.status === "active") return { ...state, revision: revision + 1,
    decision: { status: "stopped", currentStep: "stop", nextStep: null,
      reason: "The investigation is stopped. You can still review the available recording and timings." } };
  if (action.type === "revise" && decision.status !== "stopped" && Object.hasOwn(state.answers, action.step)) {
    const answers = { ...state.answers };
    for (const step of stepOrder.slice(stepOrder.indexOf(action.step))) delete answers[step];
    return { ...state, revision: revision + 1, answers, decision: deriveDecision({ ...state, answers }) };
  }
  if (action.type !== "answer" || decision.status !== "active" || decision.currentStep !== action.step ||
    typeof action.choice !== "string" || !Object.hasOwn(decision.nextStep, action.choice)) return state;
  const answers = { ...state.answers, [action.step]: action.choice };
  return { ...state, revision: revision + 1, answers, decision: deriveDecision({ ...state, answers }) };
}

/** Return the reason a paired arm comparison is withheld, if any. */
export function armComparisonNotice(state: InvestigationState): string | null {
  const comparison = armComparisonDecision(state);
  return comparison.status === "withheld" ? comparison.notice : null;
}
