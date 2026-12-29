/** Defines Axivley's versioned review thresholds and minimum rep counts for each movement. */

export type AssessmentRulesConfig = Readonly<{
  rulesVersion: "8.6";
  minimumCompleteReps: 1;
  minimumDepthReps: 2;
  medialKneeOffsetPct: number;
  lateralHipOffsetPct: number;
  moderateKneeFlexionDeg: number;
  deepKneeFlexionDeg: number;
  forwardSquatLeanDeg: number;
  depthRangePp: number;
  armElevationDifferenceDeg: number;
  armTimingOffsetMs: number;
  armTrunkChangeDeg: number;
}>;

export const defaultAssessmentRules: AssessmentRulesConfig = Object.freeze({
  rulesVersion: "8.6",
  minimumCompleteReps: 1,
  minimumDepthReps: 2,
  medialKneeOffsetPct: 10,
  lateralHipOffsetPct: 10,
  moderateKneeFlexionDeg: 60,
  deepKneeFlexionDeg: 100,
  forwardSquatLeanDeg: 45,
  depthRangePp: 8,
  armElevationDifferenceDeg: 10,
  armTimingOffsetMs: 150,
  armTrunkChangeDeg: 15,
});
