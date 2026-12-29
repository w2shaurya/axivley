/** Combines tracking, view eligibility and movement rules into Axivley's review and capture guidance. */

import { brand } from "@/lib/brand";
import type { MovementAnalysisResult, MovementQualityReason } from "@/lib/biomechanics/types";
import type { PoseQualitySummary } from "@/lib/pose/quality";
import { assessArmRaise } from "./arm-raise";
import { defaultAssessmentRules, type AssessmentRulesConfig } from "./config";
import { frontSquatReview } from "./front-squat";
import { assessSquat } from "./squat";
import type { AssessmentRuleId, MovementAssessmentResult, SuppressedCategory } from "./types";

const scopeDisclaimer = brand.scope;

const trackingTips: Partial<Record<MovementQualityReason, string>> = {
  no_pose: "Keep your whole body in frame and record in even light with a plain background.",
  low_coverage: "Keep your whole body in frame from the first position through the last rep.",
  frame_edge: "Move the camera farther back so your hands and feet stay in frame throughout the movement.",
  low_visibility: "Use brighter, even light and clothing that stands out from the background.",
  detection_gap: "Keep the camera still and clear any objects between you and the camera.",
};

const protocolRules = {
  squat: {
    front: ["front_squat_knee_medial_offset", "front_squat_lateral_hip_shift"],
    side: ["side_squat_knee_flexion_range", "side_squat_forward_trunk_inclination", "side_squat_depth_consistency"],
  },
  "arm-raise": {
    front: ["front_arm_raise_bilateral_elevation", "front_arm_raise_peak_elevation_difference", "front_arm_raise_peak_timing_offset"],
    side: ["side_arm_raise_near_arm_elevation", "side_arm_raise_trunk_change"],
  },
} as const satisfies Record<MovementAnalysisResult["movement"], Record<MovementAnalysisResult["requestedView"], readonly AssessmentRuleId[]>>;

function viewExclusion({ movement, requestedView, viewCheck }: MovementAnalysisResult): SuppressedCategory[] {
  if ((viewCheck.effectiveView ?? requestedView) === "front") return movement === "squat" ? [{
    id: "front_view_knee_flexion", reason: "view", detail: "Use a side recording to see how much the knee bends.",
  }] : [];
  return movement === "squat" ? [{
    id: "side_view_bilateral_symmetry", reason: "view", detail: "Use a front recording to compare both sides.",
  }] : [{
    id: "side_view_far_arm_comparison", reason: "view", detail: "Use a front recording to compare both arms.",
  }];
}

function assessabilityTips(analysis: MovementAnalysisResult, quality: PoseQualitySummary) {
  const { reasons, requestedView, viewCheck } = analysis;
  const isSide = (viewCheck.effectiveView ?? requestedView) === "side";
  const angle = isSide ? "from the side, with your near shoulder and hip in profile" : "straight on, with both shoulders and hips facing the camera";
  const tips: string[] = [];
  if (viewCheck.status === "conflict") {
    const detectedTask = viewCheck.detectedView === "side" ? "a forward raise" : "a raise out to the sides";
    tips.push(`You selected the ${requestedView} view for an arm raise. This clip shows the torso from the ${viewCheck.detectedView}.`);
    tips.push(`If you recorded ${detectedTask}, select the ${viewCheck.detectedView} arm-raise protocol and run the review again. Otherwise, retake the selected task from the ${requestedView}.`);
  } else if (viewCheck.status === "uncertain") {
    if (viewCheck.reason === "front_back_ambiguous") {
      tips.push("Facing is unclear. For a front raise, face the camera, keep your face visible and turn off mirroring. For a side raise, retake with your shoulder and hip in profile.");
    } else if (viewCheck.reason === "low_torso_coverage") {
      tips.push(`Keep both shoulders and hips in frame. Set the camera ${angle}.`);
    } else {
      tips.push(`Set the camera ${angle} and avoid a diagonal angle.`);
    }
  }
  const tracking = quality.qualityStatus === "unusable" ? quality.reasons : analysis.movementQuality.reasons;
  for (const reason of tracking) {
    const tip = trackingTips[reason];
    if (tip) tips.push(tip);
    if (reason === "required_joint_low_visibility" || reason === "required_chain_low_coverage" || reason === "required_chain_gap") {
      tips.push(isSide ? "Keep your near shoulder, hip, knee and ankle visible throughout the squat."
        : "Keep both shoulders, hips, knees and ankles visible throughout the squat.");
    }
  }
  if (reasons.includes("no_measured_side")) tips.push("Keep your near shoulder, hip, knee and ankle visible in profile.");
  if (reasons.includes("insufficient_trace")) tips.push("Keep the moving joints in frame for the entire repetition.");
  if (reasons.includes("invalid_input")) tips.push("Re-record the clip with a steady camera and try opening the new file.");
  if (reasons.includes("invalid_baseline") || reasons.includes("partial_rep")) {
    tips.push(analysis.movement === "squat" ? "Start and finish standing, with a brief pause." : "Start and finish with your arms down, with a brief pause.");
  }
  if (reasons.includes("unknown_facing") || (isSide && analysis.measuredSide !== "none" && analysis.facingDirection === "unknown")) {
    tips.push("Keep your face and near foot visible in profile so Axivley can tell which way you’re facing.");
  }
  if (reasons.includes("low_wrist_visibility") || analysis.series.some(trace => trace.reducedConfidenceMs.length > 0)) {
    tips.push("Keep your wrists in frame from arms down to the top of the reach.");
  }
  if (reasons.includes("incomplete_measurement") && !tips.length) tips.push("Keep your hands, feet and the joints between them visible throughout the rep.");
  if (analysis.viewAdaptationNotice) tips.push(analysis.viewAdaptationNotice);
  return [...new Set(tips)];
}

function withheldProtocol(analysis: MovementAnalysisResult, reason: "capture" | "no_complete_rep", detail: string) {
  const view = analysis.viewCheck.effectiveView ?? analysis.requestedView;
  return [...viewExclusion(analysis), ...protocolRules[analysis.movement][view].map(id => ({ id, reason, detail }))];
}

/**
 * Withhold movement observations when tracking or view checks fail. An eligible squat can still
 * show timing.
 */
function captureOnly(analysis: MovementAnalysisResult, rulesVersion: AssessmentRulesConfig["rulesVersion"],
  tips: string[]): MovementAssessmentResult {
  const timingAvailable = analysis.movement === "squat" && analysis.countEligible && analysis.viewCheck.status === "uncertain";
  const [first = "Keep your whole body in frame and record in brighter, even light.", ...rest] = tips;
  return {
    rulesVersion, status: "capture_guidance_only",
    headline: analysis.viewCheck.status === "conflict" ? "Check the selected arm raise" : "This clip needs a clearer recording",
    summary: analysis.viewCheck.status === "conflict"
      ? "The selected arm raise needs a different camera view."
      : timingAvailable
      ? "You can still review rep timing. Record straight on or from the side for movement observations."
      : "The view or tracking in this clip leaves too little information for movement observations.",
    scopeDisclaimer, observations: [], captureGuidance: [first, ...rest],
    suppressedCategories: withheldProtocol(analysis, "capture", "The view or tracking did not support this measurement."),
  };
}

function observationSummary(observations: number, limited: boolean) {
  if (!observations) return "There were no observations to show from the available measurements.";
  if (limited) return "The observations use the complete reps with reliable measurements.";
  return "Compare this set with another recording from the same camera view.";
}

/** Apply versioned rules to existing image-plane measurements without changing analysis or quality data. */
export function assessMovementAnalysis(analysis: MovementAnalysisResult, quality: PoseQualitySummary,
  config: AssessmentRulesConfig = defaultAssessmentRules): MovementAssessmentResult {
  const { rulesVersion, minimumCompleteReps } = config;
  const captureGuidance = assessabilityTips(analysis, quality);
  if (analysis.assessmentStatus === "unable_to_assess" || analysis.movementQuality.reliabilityStatus === "unusable" ||
    quality.qualityStatus === "unusable" ||
    analysis.viewCheck.metricEligibility !== "protocol" || !analysis.countEligible) {
    return captureOnly(analysis, rulesVersion, captureGuidance);
  }
  const reps = analysis.reps.filter(rep => rep.status === "complete");
  if (analysis.completeRepCount < minimumCompleteReps || reps.length < minimumCompleteReps) {
    return {
      rulesVersion, status: "limited", headline: "Record a complete repetition",
      summary: analysis.reps.some(rep => rep.status === "partial")
        ? "Only partial reps were tracked. Movement observations need at least one complete rep."
        : "Movement observations need at least one complete rep from start to finish.",
      scopeDisclaimer, observations: [], captureGuidance,
      suppressedCategories: withheldProtocol(analysis, "no_complete_rep", "This measurement needs a complete rep."),
    };
  }
  const input = { analysis, reps };
  const frontSquat = analysis.movement === "squat" && analysis.viewCheck.effectiveView === "front"
    ? frontSquatReview(input, config) : undefined;
  const results = analysis.movement === "squat" ? assessSquat(input, config, frontSquat) : assessArmRaise(input, config);
  const observations = results.flatMap(result => result.outcome === "observation" ? [result.observation] : []);
  const suppressed = results.flatMap(result => result.outcome !== "within_band" && result.suppression ? [result.suppression] : []);
  const limited = analysis.assessmentStatus === "partial" || analysis.movementQuality.reliabilityStatus === "caution" ||
    suppressed.some(item => item.reason !== "too_few_reps");
  return {
    rulesVersion, status: limited ? "limited" : "assessed", headline: limited ? "Some measurements are limited" : "Movement observations are ready",
    ...(frontSquat && { frontSquat }),
    withinBandNoObservation: results.flatMap(result => result.outcome === "within_band" ? [result.rule] : []),
    summary: observationSummary(observations.length, limited), scopeDisclaimer, captureGuidance, observations,
    suppressedCategories: [...viewExclusion(analysis), ...suppressed],
  };
}
