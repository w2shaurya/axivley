export type AssessmentRulesConfig = Readonly<{
  rulesVersion: "4.1";
  minimumCompleteReps: 1;
  minimumDepthReps: 2;
  medialKneeOffsetPct: number;
  lateralHipShiftPct: number;
  moderateKneeFlexionDeg: number;
  deepKneeFlexionDeg: number;
  forwardSquatLeanDeg: number;
  depthRangePp: number;
  depthSdPp: number;
  armElevationDifferenceDeg: number;
  armTimingOffsetMs: number;
  armTrunkChangeDeg: number;
}>;

export const defaultAssessmentRules: AssessmentRulesConfig = Object.freeze({
  rulesVersion: "4.1",
  minimumCompleteReps: 1,
  minimumDepthReps: 2,
  medialKneeOffsetPct: 10,
  lateralHipShiftPct: 10,
  moderateKneeFlexionDeg: 60,
  deepKneeFlexionDeg: 100,
  forwardSquatLeanDeg: 45,
  depthRangePp: 8,
  depthSdPp: 4,
  armElevationDifferenceDeg: 10,
  armTimingOffsetMs: 150,
  armTrunkChangeDeg: 15,
});
