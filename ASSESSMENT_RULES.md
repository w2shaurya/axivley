# Movement assessment rules

Version `4.1` describes motion visible in one recording. Every assessment shows the same scope note. “Kinema provides educational 2D movement feedback. This feedback is not a medical diagnosis.” The rules describe the 2D projection. Clinical diagnoses, fault labels, injury-risk claims, muscle attributions, and overall health scores are outside their scope. The thresholds are provisional until Day 8 calibration.

`assessMovementAnalysis` reads the Day 3 result and the Day 2 quality summary. `src/lib/assessment/config.ts` defines the assessment thresholds. [Movement measurements](METHODOLOGY.md) defines the projection, smoothing, references, and repetition boundaries. Assessment compares the unrounded inputs. The workbench displays degree, percent, and percentage-point readings to one decimal and makes the value used by the rule available when the display rounds it. Left and right refer to the person in the recording. Jump times are integer milliseconds on the clip timeline.

## When a measurement is withheld

The requested camera view must match a confirmed apparent view. An uncertain or mismatched view, unusable tracking, or an inadequate primary movement trace produces capture guidance without technique observations. Rep timing can remain available when a squat has a reliable counting trace despite a mismatched view.

A technique observation needs at least one complete rep. A static clip and a recording with partial reps only show a limited assessment. A partial analysis or cautionary tracking can still support observations from available measurements. A remaining trace gap can leave an individual measurement unavailable. Signed trunk rules need known facing. Arm elevation can use visible shoulder and elbow landmarks when wrist visibility is reduced. Front arm comparisons need at least one complete rep with both wrists visible throughout. A gap in either raw upper-arm trace leaves wrist visibility unconfirmed for that rep.

The assessment lists measurements withheld because of camera angle or missing evidence. Front squats omit `front_view_knee_flexion`. Side squats omit `side_view_bilateral_symmetry`. Side arm raises omit `side_view_far_arm_comparison`.

## Squat

| Rule ID | Evidence and trigger | Jump and cue intent |
|---|---|---|
| `front_squat_knee_medial_offset` | Take the maximum signed medial offset per leg from available complete-rep peaks and matching filtered review highlights within those reliable reps. Positive is inward relative to the ankle. Review each measured leg above 10% of baseline pelvic width and name the legs that cross. If neither measured leg crosses, describe the measurements within the band. A leg with no reliable complete peak is withheld. | Jump to the largest crossing. Cue the knees toward the middle toes and note that stance width can affect values near standing. For a neutral observation, cue a repeatable stance and pace. |
| `front_squat_lateral_hip_shift` | Take the largest absolute complete-rep displacement of the hip midpoint from the ankle midpoint. Review above 10% of baseline pelvic width. Positive is anatomical left and negative is right. Below or at the threshold there is no review card. | Jump to the displacement peak. Cue even foot pressure as the person lowers and stands. |
| `side_squat_knee_flexion_range` | Take the median peak projected knee flexion over reliable complete reps. Shallow is below 60°, moderate is 60° to below 100°, and deep is 100° or more. All three bands are neutral descriptions. | No jump. Cue a repeatable range and pace for comparisons. |
| `side_squat_forward_trunk_inclination` | For every reliable complete trunk trace find the maximum signed angle, then take the median. Upright is 0° and forward is positive. Review above 45°. Body proportions and stance can change how trunk inclination looks. | For review, jump to the bottom of the rep with the largest forward angle. Cue a slower descent to compare how chest and hips move. The median and the selected review frame serve different purposes. |
| `side_squat_depth_consistency` | With at least two reliable complete depths, read the range and population standard deviation of the Day 3 peak hip drops in percentage points. Review range above 8 pp or SD above 4 pp. With both at or below threshold, describe steady depth within the clip. | No jump for this clip-level comparison. Cue an even descent pace and a brief bottom pause when depths vary. |

**Day 8 calibration.** Day 3 computes front-view knee medial offset across each complete rep’s full `[startMs, endMs]` interval. Wide-stance upright transitions near either boundary can contribute the largest offset. Compare these frames with the descent, bottom, and ascent during Day 8 and evaluate whether review should use a narrower phase window. Version `4.1` uses the existing measurement interval.

## Arm raise

| Rule ID | Evidence and trigger | Jump and cue intent |
|---|---|---|
| `front_arm_raise_bilateral_elevation` | Average the two independent per-rep upper-arm elevation peaks, then take the median of available complete pairs. The projected scale runs from 0° at the side to 180° overhead. Report reduced confidence when a contributing rep had obscured wrists. | No jump. Cue an even lift and return for comparison. |
| `front_arm_raise_peak_elevation_difference` | Subtract the right peak from the left peak in each reliable complete pair with both wrists visible. Select the signed difference with the largest magnitude. Review strictly above 10° in either direction and name the higher arm. | Jump to the higher arm’s peak in that rep. Cue an even pace and a mirror check. |
| `front_arm_raise_peak_timing_offset` | Subtract the right peak time from the left peak time in each reliable complete pair with both wrists visible. Select the largest absolute offset. Review strictly above 150 ms in either direction and name the arm that peaked later. | Jump to the later peak in that rep. Cue lifting and lowering to the same count. |
| `side_arm_raise_near_arm_elevation` | Take the median peak from the Day 3 measured side’s reliable complete reps. Use the same 0° to 180° scale and report reduced confidence when a contributing rep had obscured wrists. | No jump. Cue a repeatable reach and return. |
| `side_arm_raise_trunk_change` | Look up the signed baseline-relative trunk change at the near arm’s peak time in each eligible complete rep. Both the arm peak and the complete trunk measurement must be available. Review the largest absolute change strictly above 15°. Negative is backward and positive is forward. | Jump to the measured reach frame. Cue a slower reach with the ribcage over the hips and a repeatable range. |

Equal extrema use the earlier rep, then the earlier sample time. When both knee sides still tie, the left side supplies the jump target. Interpret each review card in the context of this clip’s view, stance and pace.
