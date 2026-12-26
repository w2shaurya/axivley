import type { FrontSquatReview, PositionReview } from "@/lib/assessment/types";
import { formatMeasurement, formatTime } from "@/lib/format/numbers";
import { defaultAssessmentRules } from "@/lib/assessment/config";

export function markedKnee(front: FrontSquatReview | undefined, timestampMs: number | undefined) {
  return (["right", "left"] as const).find(side => front?.knees[side].trigger?.timestampMs === timestampMs &&
    timestampMs !== undefined);
}

export function directional(value: number | null, unit: "%" | "pp", threshold = defaultAssessmentRules.medialKneeOffsetPct) {
  const limits = unit === "%" ? [threshold, 0] : [0];
  return formatMeasurement(value, unit, true, limits);
}

export const frontLabels: Record<string, string> = {
  leftKneeOffset: "Left knee median positional peak",
  rightKneeOffset: "Right knee median positional peak",
  hipDisplacement: "Hip median positional peak",
  leftKneeInwardChange: "Left knee median change at positional peaks",
  rightKneeInwardChange: "Right knee median change at positional peaks",
  hipNeutralAlignment: "Hip standing alignment",
  hipLateralExcursion: "Median of largest hip excursions from standing",
  hipChangeAtOffsetPeak: "Hip median change at positional peaks",
  leftKneeNeutralAlignment: "Left knee standing alignment",
  rightKneeNeutralAlignment: "Right knee standing alignment",
};

export const positionIds = ["leftKneeOffset", "rightKneeOffset", "hipDisplacement"];
export const frontGuide = "Positions use % of neutral pelvic width. Changes from standing use percentage points (pp). Positive means inward for each knee and toward your left for your hips.";

export function time(event: { repIndex: number; timestampMs: number }) {
  return `Rep ${event.repIndex} at ${formatTime(event.timestampMs)} (${event.timestampMs} ms)`;
}

function positionRows(name: string, review: PositionReview) {
  const { standing, peak, trigger, thresholdPct, eligibleReps, crossingReps } = review;
  const rows = [{ label: name + " standing alignment", value: standing.status === "available"
    ? directional(standing.alignmentPct, "%") : standing.reason === "not_recorded"
      ? "Standing alignment wasn’t saved in this session." : "Standing reference unavailable" }];
  if (!peak) return [...rows, { label: name + " positional peak", value: "Unavailable" }];
  rows.push({ label: name + " review range", value: `${crossingReps} of ${eligibleReps} eligible reps above ${formatMeasurement(thresholdPct, "%")}` },
    { label: name + " median positional peak", value: directional(review.medianOffsetPct, "%", thresholdPct) },
    { label: name + (trigger ? " review peak" : " positional peak"), value: `${directional(peak.offsetPct, "%", thresholdPct)} · ${time(peak)}` },
    { label: name + " change from standing at positional peak", value: peak.change.status === "available"
      ? `${directional(peak.change.changePp, "pp")} · ${time(peak)}` : "Unavailable at this frame" });
  return rows;
}

export function hipRows(hip: FrontSquatReview["hip"]) {
  const rows = positionRows("Hip", hip);
  const excursion = hip.maxExcursion;
  rows.push({ label: "Largest hip excursion from standing", value: excursion
    ? `${directional(excursion.changePp, "pp")} · ${time(excursion)}` : "Unavailable" });
  return rows;
}

export function frontRows(review: FrontSquatReview) {
  return [...positionRows("Left knee", review.knees.left), ...positionRows("Right knee", review.knees.right), ...hipRows(review.hip)];
}

export function repRows(review: FrontSquatReview, repIndex: number) {
  const rows = [];
  for (const [name, joint] of [["Left knee", review.knees.left], ["Right knee", review.knees.right], ["Hip", review.hip]] as const) {
    const peak = joint.events.find(event => event.repIndex === repIndex);
    rows.push({ label: name + " positional peak", value: peak ? `${directional(peak.offsetPct, "%", joint.thresholdPct)} · ${time(peak)}` : "Unavailable" });
    if (peak) rows.push({ label: name + " change from standing at positional peak", value: peak.change.status === "available"
      ? `${directional(peak.change.changePp, "pp")} · ${time(peak)}` : "Unavailable at this frame" });
  }
  const excursion = review.hip.excursions.find(event => event.repIndex === repIndex);
  if (excursion) rows.push({ label: "Largest hip excursion from standing", value: `${directional(excursion.changePp, "pp")} · ${time(excursion)}` });
  return rows;
}
