# Batch 2 error analysis

The frozen v8.5 evaluation covered 24 clips from the same participant in two sessions separated by a break of about five minutes and a setup reset. The post-hoc constant-three baseline was not pre-registered.

Replay produced 53 observations, including 39 neutral and 14 review. Both view adaptations matched the recorded view. `SQ_HO_19` requested side and used front. `SQ_HO_20` requested front and used side.

## 1. Side-view caution and limited assessment

**Confirmed.** All 11 uncropped side clips had `low_visibility` as their only quality reason. The far left wrist alone triggered caution on 9/11 clips, the far left knee alone on 1/11 and both on 1/11. The far elbow fell below 0.5 on every frame. The quality list excludes elbows.

The global check averages visibility over detected frames for ten landmarks. It includes both shoulders, wrists, hips, knees and ankles. Any mean below 0.5 triggers `low_visibility`. The selected right-side shoulder, elbow, wrist, hip, knee and ankle each had mean visibility of at least 0.945 and zero frames below 0.5 in every clip.

The analysis carries the quality reason forward as `partial`. Caution or partial analysis yields a `limited` assessment. Every clip retained all five side measurements and all three neutral observations. Across those 11 clips, all 33 observations were neutral. No side rule was suppressed. The view excluded bilateral symmetry on all 12 side clips, including the cropped clip.

The global status flagged limited assessments even though measurement coverage was complete. The far wrist can affect side selection, but the selected leg and trunk measurements do not require it.

[Core landmarks](../../src/lib/pose/types.ts#L39) · [Quality](../../src/lib/pose/quality.ts#L33-L81) · [Side selection](../../src/lib/biomechanics/viewCheck.ts#L130-L150) · [Analysis](../../src/lib/biomechanics/analyze.ts#L74-L91) · [Assessment](../../src/lib/assessment/assess.ts#L108-L136)

## 2. Rep boundaries and bottom timing

**Confirmed.** All 36 predicted starts were late and all 36 ends were early. Mean signed errors were +549 ms at start and −385 ms at end. Mean temporal IoU was 0.664. Reference duration correlated with start error at `r = +0.823` and end error at `r = −0.873` across 36 reps.

The reference starts at the first sustained visible departure and ends at the first return to the upright posture. The detector arms at filtered hip drop ≤5% of standing span. It reports the first observed sample outside that band as the start once drop reaches ≥12% to confirm the cycle. It ends the rep on the first observed return to ≤5%.

All 36 reference starts were near neutral, from −2.924% to +1.433% filtered drop. All 36 predicted starts crossed above 5%, and all 36 predicted ends crossed back to ≤5%. This explains the narrower intervals. The centered quadratic filter has zero phase in the interior. A common time shift cannot explain the opposite signs at the two boundaries.

All 36 bottom errors were non-negative, with 29 late and seven exact. The mean was +43.7 ms. Taking the raw hip-drop maximum within each predicted interval gave a mean of +30.75 ms, with 24 late, nine exact and three early. Smoothing moved the maximum earlier in some reps and later in others.

**Hypotheses.** The raw lag could reflect differences between the visible pelvis and the estimated hip landmarks, placement of the reference mark on a broad bottom, or timing differences between requested and displayed frames. The data do not identify the cause. All 12 digitized frames matched the requested grid at 0 ms. The pose timestamps follow the requested 30 Hz grid. The browser counted 8,183 finite `video.currentTime` readings after seeks and zero repeated media-clock samples. The log retained no per-frame decoded presentation timestamps. A sub-frame decoder offset remains unverified.

[Reference definitions](../../BENCHMARK_PROTOCOL.md#L63-L70) · [Cycle detection](../../src/lib/biomechanics/cycles.ts#L36-L65) · [Filtering](../../src/lib/biomechanics/signal.ts#L46-L73) · [Pose timestamps](../../src/lib/pose/extract-pose.ts#L101-L113)

## 3. Front-view review thresholds

**Confirmed.** The implementation matches the documented strict `>10%` thresholds. The benchmark prints clip medians. The knee rule uses the highest eligible complete-rep medial peak per leg at filtered hip drop ≥15%. The hip rule uses the largest absolute offset from the ankle midpoint over complete reps. One crossing can trigger a review.

| Clip | Rule | Signed clip median | Triggering offset | Time (ms) | Crossing reps |
| --- | --- | ---: | ---: | ---: | ---: |
| `SQ_HO_11` | Left knee | 9.962% | 10.768% | 1,500 | 1/3 |
| `SQ_HO_23` | Left knee | 9.040% | 11.555% | 1,600 | 1/3 |
| `SQ_HO_03` | Hip | −9.200% | −10.682% | 5,000 | 1/3 |
| `SQ_HO_11` | Hip | −9.663% | −10.638% | 1,367 | 1/3 |
| `SQ_HO_23` | Hip | −13.212% | −14.824% | 1,667 | 2/3 |

The five front knee reviews and nine hip reviews account for all 14 reviews. The other six uncropped front clips emitted neutral knee observations. The two within-band hip results emitted no observation. All 25 highlights were left-knee samples. The front view excluded knee flexion on all 12 front clips.

The percentages use neutral pelvic width. Medial knee offset is positive. Negative hip offset means anatomical right. The two knee examples each produced one highlighted sample. Hip reviews use a jump target without chart highlights.

**Open rule question.** Should the review address position relative to the ankle, movement from standing neutral, or both? All five left-knee review peaks were less medial than standing neutral in 2D. That finding leaves transient inward motion at other phases and 3D valgus unresolved. The corrected manual comparison covered only two front clips. It cannot establish stance geometry as the cause of all five reviews.

[Assessment rules](../../ASSESSMENT_RULES.md#L27-L28) · [Front measurements](../../src/lib/biomechanics/squat.ts#L76-L166) · [Review logic](../../src/lib/assessment/squat.ts#L13-L62) · [Median aggregation](../../src/lib/biomechanics/metrics.ts#L17-L39)

## 4. Cropped clips and count coverage

**Confirmed.** Both `SQ_HO_17` and `SQ_HO_18` had a reference count of three and were expected to count. Both had `frame_edge` caution. The side clip also had `low_visibility`. Neither had a valid standing hip-to-ankle baseline. The detector returned `invalid_baseline`, the analysis returned `unable_to_assess`, and the assessment provided `capture_guidance_only`.

Both passes marked each cropped clip reviewed with three reps and no event times. Pass A included cropping notes and Pass B had empty notes. The records lack entry timestamps or history to establish whether the rater entered the counts again.

Capture guidance withheld both front rules on `SQ_HO_17` and all three side rules on `SQ_HO_18`. Those five suppressions and the 24 view exclusions account for all 29 suppressed entries.

The guard prevents a count when the scale for hip drop is unavailable. The benchmark scores both withheld counts as misses. Refusal performance is unavailable to estimate from Batch 2 because there were zero expected-withhold cases (0/0).

[Count policy](../../BENCHMARK_PROTOCOL.md#L140) · [Standing reference](../../src/lib/biomechanics/squat.ts#L37-L54) · [Analysis guard](../../src/lib/biomechanics/analyze.ts#L134-L145)

## 5. Windows report path casing

**Confirmed in source.** The report writer compares the resolved directory path with the configured path using exact string equality. On Windows, a difference in letter casing can fail this check even when both spellings identify the same directory. The writer reports a generic directory error. This check runs during report output. The audit used the on-disk casing and did not reproduce a write failure.

[Report writer](../../scripts/benchmark.mjs#L58-L68)

## Proposed v8.6 work, pending review

1. **Localize rep boundaries after cycle confirmation.** Test sustained departure and return against a local neutral estimate. Preserve cycle confirmation and check pauses, partial reps, gaps and varied tempos. Compare signed error, IoU and count coverage without fixed timing offsets.
2. **Evaluate side-specific quality.** Compare whole-pose warnings with the support required by each selected-side measurement. Include far-side occlusion and missing near-side joints. Track status, availability and suppression separately.
3. **Check bottom timing.** Log requested and presented frame times locally. Compare raw and filtered maxima with a plateau-aware turning-point estimate on development and tuning clips.
4. **Clarify review evidence.** Show the triggering peak, clip median, neutral change and recurrence together. Review the positional rule’s intended meaning before testing any alternative.
5. **Expand count and refusal coverage.** Include more varied counts, explicitly expected refusals and cropped clips with and without a reliable standing reference. Compare against constant-three on the same denominators.
6. **Check Windows path handling.** Test case-only differences and genuinely redirected directories while preserving the report destination check.

These proposals are unimplemented. Use development and tuning data for candidate selection and a new locked set for confirmation.

[Batch 2 results](BATCH_2_RESULTS.md) · [Limitations](LIMITATIONS.md)
