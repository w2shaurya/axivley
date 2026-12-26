# Batch 2 limitations

## Participants and recordings

One participant recorded 24 squat clips across two sessions separated by a break of about five minutes and setup reset. The sessions are repeated observations of the same participant. They provide no estimate of variation across people or demographic groups. The 36 timed reps share the same participant and come from 12 clips.

The squat-only fallback covered front and side views. It included zero arm raises and zero secondary cross-view requests. Two primary requests tested an incorrect view selection. `SQ_HO_19` requested side and used front. `SQ_HO_20` requested front and used side. Both adapted to the recorded view. The recordings used a stationary tripod-mounted smartphone.

## Reference labels

Prediction-blinded intra-rater repeat labeling measures how consistently one person marked the same events. Pass A and Pass B agreed exactly on 77/108 marks and within 34 ms on 98/108. The mean absolute difference was 16.1 ms. The rater adjudicated the 10 differences of at least 66 ms before unblinding.

Both passes marked the two cropped clips reviewed, with three reps each and no event times. The records lack timestamps or entry history that would establish a fresh second-pass count. Those clips were outside the timing comparison.

The same rater supplied the visual knee ratings and manual digitization. Independent multi-rater agreement was not measured. A consistent labeling convention can still differ from another rater’s interpretation of departure, bottom or return.

## Count distribution and refusals

Twenty-two of 24 clips contained three reps. The post-hoc constant-three baseline tied Kinema at 22/24 exact matches. The comparison was not pre-registered. Kinema counted both varied clips correctly, one with one rep and one with five. Those two examples provide limited evidence about other counts.

The 22/22 exact returned counts cover 91.67% of clips. Both cropped clips had readable reference counts and were expected to count. Refusal performance is unavailable to estimate from Batch 2 because there were zero expected-withhold cases (0/0).

## Observation coverage

The 53 observations include 39 neutral and 14 review. Front contributed six neutral knee observations and 14 reviews. Side contributed 33 neutral observations and zero reviews. The two within-band hip results produced no observation. The 29 suppression entries include 24 view exclusions and five capture suppressions. The 25 highlighted left-knee samples are trace points counted separately.

## Manual digitization

The comparison covered four clips and 12 frames. Only two front clips and six front frames contributed to the knee-offset comparison. All 12 frames aligned to the requested sample grid at 0 ms.

On the turning and return frames of `SQ_HO_01`, the rater inverted left and right clicks for shoulders, hips, knees and ankles. The separate post-unblinding addendum corrected those two frames. The original locked files remained untouched.

| MAE | Original locked | Post-unblinding L/R addendum |
| --- | ---: | ---: |
| Landmark distance, 78 pairs (normalized / px / % torso) | 0.0649 / 75.69 / 24.31 | 0.0193 / 27.49 / 7.97 |
| Front knee offset, left / right (pp) | 16.12 / 14.62 | 4.48 / 3.03 |
| Side knee flexion / trunk inclination (°) | 3.95 / 2.14 | 3.95 / 2.14 |
| Side hip drop (pp) | 1.90 | 1.90 |

The corrected left-knee mean signed error was −3.91 pp. The two front clips showed no gross landmark error after correction. The addendum describes the effect of the clerical change on the same samples. It cannot verify stance geometry or explain every knee review in the full set.

## Projected motion and review rules

A single camera projects movement into two dimensions. Perspective, camera tilt, occlusion and movement out of plane can change the apparent positions. Batch 2 had no 3D laboratory motion-capture reference.

A negative change from neutral means the sampled knee peak was less medial than the standing neutral offset in image coordinates. It leaves open whether the knee moved inward transiently at another phase or showed 3D valgus. The review uses the signed medial position relative to the ankle during the eligible phase. The rater’s visual question concerned inward movement.

Six front clips had visual knee ratings. Three received a left-knee review. The ratings and rule answer different questions, so this comparison cannot establish a false-positive rate for inward movement.

## Runtime and timestamps

Each of the 24 clips used a fresh browser context. The log contains no warm-cache comparison or per-asset cache status. The desktop GPU timings describe this environment.

The browser recorded 8,183 requested, decoded and detected samples with zero repeated media-clock readings. Pose times follow the requested 30 Hz grid. The browser counted finite `video.currentTime` values after seeks. It retained no per-frame decoded presentation timestamps. Exact alignment of the 12 manual frames to the requested grid leaves small presentation-time differences unresolved.

[Batch 2 results](BATCH_2_RESULTS.md) · [Error analysis](ERROR_ANALYSIS.md)
