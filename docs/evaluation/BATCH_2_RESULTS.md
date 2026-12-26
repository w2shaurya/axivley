# Batch 2 held-out squat results

Kinema returned an exact count on 22/24 clips (91.67%). All 22 returned counts were correct. Both cropped clips had a reference count of three and received capture guidance. The post-hoc constant-three baseline also matched 22/24 clips.

## Evaluation record

| Item | Value |
| --- | --- |
| Evaluated commit | `c565bb24d12125dd7f5cbd6980314322bc85c6f4` |
| Freeze tag | `kinema-8.5-freeze` |
| Measurement configuration / assessment rules | 8.5 / 8.5 |
| Production deployment | `kinema-c565bb24d12125dd7f5cbd6980314322bc85c6f4-eb460a2545d54144ad810d9f396812a7` |
| Attempt-log SHA-256 | `f29af06799109961b7ca251954a5980065c81337d9a3f34e3b9456ae947048ed` |
| Input seal | 26/26 checksums verified, Git commit matched |
| Browser-to-replay parity | 24/24 selected, attempted, comparable and matched. Zero different or missing pairs. |

Replay recomputed quality, measurements and assessment from the browser landmarks. Parity checks reproducibility from the same inputs. The reference comparisons below measure agreement with manual labels.

## Study design

The same participant recorded 24 squat clips in two sessions using a stationary tripod-mounted smartphone. A break of about five minutes and a setup reset separated the sessions. The squat-only fallback was selected before freezing, sealing and unblinding to focus Batch 2 on squats. The catalog contained 12 front and 12 side clips, zero arm raises and zero secondary cross-view requests. Two primary requests deliberately specified the opposite view.

One rater completed both labeling passes, adjudication, pre-extraction visual knee ratings and manual 2D digitization. Prediction-blinded intra-rater repeat labeling covered 36 reps in 12 clips. The same rater marked each start, bottom and return twice. Independent multi-rater agreement was not measured.

| Pass A versus Pass B | Result |
| --- | ---: |
| Exact timestamp matches | 77/108 |
| Within 34 ms, including exact matches | 98/108 |
| Mean absolute difference | 16.1 ms |
| Differences of at least 66 ms adjudicated before unblinding | 10/108 |

Both passes recorded counts for all 24 clips. The two cropped clips were marked reviewed with three reps each in both passes. Neither had event times. Pass A recorded cropping notes and Pass B left those notes blank. There is no entry history or review timestamp to establish whether the counts were entered again. The 108-mark comparison covers only the 12 timed clips.

## Output coverage

| Output | Result |
| --- | --- |
| Tracking acceptance | 24/24 accepted as `usable` or `caution`. Binary agreement with the reference was 24/24. |
| Tracking quality class | 11 `usable` uncropped front clips and 13 `caution` clips. All 11 uncropped side clips had `low_visibility`. Both cropped clips had `frame_edge`, with `low_visibility` also present on the cropped side clip. Exact class agreement was 13/24. |
| Measurement availability | 22/24 counted and measured. Each uncropped side clip had 5/5 measurements and zero suppressed side rules. Both cropped clips had `invalid_baseline`, yielding `unable_to_assess` and `capture_guidance_only`. |
| Observations and reviews | 53 observations across 24 clips, including 39 neutral and 14 review. The 11 uncropped front clips produced 6 neutral observations, 14 reviews and 25 highlighted left-knee samples. The 11 uncropped side clips produced 33 neutral observations, zero reviews and zero highlights. |

The reference classified 22 clips as usable and two as caution. The 11 class disagreements were all uncropped side clips. The detected view and effective protocol each matched 24/24 references. Both deliberately incorrect requests adapted to the recorded view.

| Clip | Requested protocol | Actual view | Expected effective protocol | Predicted effective protocol | View status |
| --- | --- | --- | --- | --- | --- |
| `SQ_HO_19` | `squat-side` | front | `squat-front` | `squat-front` | `adapted` |
| `SQ_HO_20` | `squat-front` | side | `squat-side` | `squat-side` | `adapted` |

### Rule outcomes by effective protocol

| Rule | Neutral | Review | Within band, no observation | Suppressed for capture |
| --- | ---: | ---: | ---: | ---: |
| Front knee medial offset | 6 | 5 | 0 | 1 |
| Front lateral hip shift | 0 | 9 | 2 | 1 |
| Side knee flexion range | 11 | 0 | 0 | 1 |
| Side forward trunk inclination | 11 | 0 | 0 | 1 |
| Side depth consistency | 11 | 0 | 0 | 1 |
| Total | 39 | 14 | 2 | 5 |

All six uncropped front clips without knee reviews emitted a neutral knee observation. The hip rule emitted no observation on the two clips within band. The five capture suppressions came from the two cropped clips. View exclusions added 12 `front_view_knee_flexion` and 12 `side_view_bilateral_symmetry` exclusions, bringing the total to 29 suppressed entries.

## Complete-rep counts

All 24 attempts completed. Exact accuracy includes unavailable predictions as misses. Mean absolute error (MAE) uses returned counts with a numeric reference. Both cropped clips were designated to count. Refusal performance is unavailable to estimate from Batch 2 because there were zero expected-withhold cases (0/0).

| Group | Exact | Returned | Exact among returns | MAE (reps) |
| --- | ---: | ---: | ---: | ---: |
| All expected to count | 22/24 (91.67%) | 22/24 (91.67%) | 22/22 (100%) | 0.000 |
| Actual front | 11/12 | 11/12 | 11/11 | 0.000 |
| Actual side | 11/12 | 11/12 | 11/11 | 0.000 |
| Requested front | 11/12 | 11/12 | 11/11 | 0.000 |
| Requested side | 11/12 | 11/12 | 11/11 | 0.000 |
| Expected to withhold | 0/0 | 0/0 | 0/0 | Undefined |

| Recording condition | Exact | Returned | MAE (reps) |
| --- | ---: | ---: | ---: |
| Standard front | 3/3 | 3/3 | 0.000 |
| Standard side | 3/3 | 3/3 | 0.000 |
| Slower tempo | 2/2 | 2/2 | 0.000 |
| Faster comfortable tempo | 2/2 | 2/2 | 0.000 |
| Greater camera distance | 2/2 | 2/2 | 0.000 |
| Lower camera | 2/2 | 2/2 | 0.000 |
| Reduced lighting | 2/2 | 2/2 | 0.000 |
| Required landmarks cropped | 0/2 | 0/2 | Undefined |
| Incorrect requested view | 2/2 | 2/2 | 0.000 |
| One and five reps | 2/2 | 2/2 | 0.000 |
| Pauses at neutral | 2/2 | 2/2 | 0.000 |

### Post-hoc constant-three baseline

This comparison was not pre-registered.

Twenty-two clips had three reference reps. The other two had one and five. Always predicting three matched both cropped clips and missed both varied counts. Kinema matched both varied counts and withheld both cropped counts.

| Subset | Kinema exact | Kinema MAE (reps) | Constant-three exact | Constant-three MAE (reps) |
| --- | ---: | ---: | ---: | ---: |
| All 24 | 22/24 | 0.000 over 22 returns | 22/24 | 0.167 |
| Kinema’s 22 returns | 22/22 | 0.000 | 20/22 | 0.182 |
| One- and five-rep clips | 2/2 | 0.000 | 0/2 | 2.000 |

## Event timing and overlap

All 36 reps in the 12 timed clips matched. There were zero missed references, extra predictions or pairs below 0.5 temporal intersection over union (IoU). Signed error is predicted minus reference. Positive values indicate later predictions.

| Event | Min (ms) | Median (ms) | Mean (ms) | Max (ms) | Positive / zero / negative |
| --- | ---: | ---: | ---: | ---: | ---: |
| Start | 333 | 533 | 549.0 | 967 | 36 / 0 / 0 |
| Bottom | 0 | 34 | 43.7 | 167 | 29 / 7 / 0 |
| End | −699 | −367 | −385.1 | −167 | 0 / 0 / 36 |

| Actual view | Reps | Mean start (ms) | Mean bottom (ms) | Mean end (ms) | IoU mean / median / min |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 36 | +549.0 | +43.7 | −385.1 | 0.664 / 0.667 / 0.556 |
| Front | 18 | +516.6 | +33.4 | −362.9 | 0.671 / 0.667 / 0.556 |
| Side | 18 | +581.4 | +53.9 | −407.2 | 0.658 / 0.665 / 0.559 |

| Timed condition | Reps | Mean reference duration (ms) | Mean start (ms) | Mean bottom (ms) | Mean end (ms) | Mean IoU |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Standard | 6 | 2,927.8 | +622.2 | +50.3 | −399.8 | 0.654 |
| Slower tempo | 6 | 4,605.0 | +755.5 | +78.3 | −583.0 | 0.710 |
| Faster comfortable tempo | 6 | 1,683.2 | +416.3 | +16.7 | −205.7 | 0.632 |
| Greater camera distance | 6 | 2,905.7 | +544.5 | +50.2 | −355.5 | 0.691 |
| Lower camera | 6 | 2,633.3 | +499.8 | +22.2 | −383.3 | 0.664 |
| Pauses at neutral | 6 | 2,300.0 | +455.7 | +44.3 | −383.2 | 0.636 |

## Manual 2D digitization

The rater marked neutral, turning and return frames from the first complete rep in four clips. All 12/12 keyframes aligned to the requested sample grid at 0 ms. The comparison included 78 eligible landmark pairs across six front and six side frames.

The locked results are the primary record. After unblinding, a clerical check found inverted left and right clicks on the turning and return frames of `SQ_HO_01`, two of six front keyframes. The separate addendum swapped the shoulder, hip, knee and ankle labels on those frames. The locked files remained untouched.

| Landmark MAE | Pairs | Original locked | Post-unblinding L/R addendum |
| --- | ---: | ---: | ---: |
| Normalized distance | 78 | 0.0649 | 0.0193 |
| Image distance (px) | 78 | 75.69 | 27.49 |
| Distance (% of torso length) | 78 | 24.31 | 7.97 |

| Projected measurement MAE | Frames | Original locked | Post-unblinding L/R addendum |
| --- | ---: | ---: | ---: |
| Front left knee offset (pp) | 6 | 16.12 | 4.48 |
| Front right knee offset (pp) | 6 | 14.62 | 3.03 |
| Front hip offset (pp) | 6 | 5.91 | 5.91 |
| Front hip drop (pp) | 6 | 1.03 | 1.03 |
| Side knee flexion (°) | 6 | 3.95 | 3.95 |
| Side trunk inclination (°) | 6 | 2.14 | 2.14 |
| Side hip drop (pp) | 6 | 1.90 | 1.90 |

The corrected front left-knee mean signed error was −3.91 percentage points (pp). The two front clips showed no gross landmark error after the clerical correction. Six frames cannot establish the anatomical cause of reviews across the full set.

## Front reviews and visual knee ratings

The rules produced five knee-offset and nine hip-offset reviews across 11 uncropped front clips. All five knee reviews involved the left knee. The rater assessed six of the 11 clips visually before extraction.

| Pre-extraction rating or review | Left | Right |
| --- | ---: | ---: |
| Rated medial at neutral | 6/6 | 6/6 |
| Rated as moving inward | 0/6 | 0/6 |
| Knee-offset review among rated clips | 3/6 | 0/6 |
| Knee-offset review across all uncropped front clips | 5/11 | 0/11 |

The rule compares the strongest eligible position with the ankle. The visual rating asked about motion. At each triggering peak, the measured left knee was less medial than its standing neutral offset in 2D. That comparison leaves transient inward motion at other phases and 3D valgus unresolved.

## Browser runtime

All 24 clips ran in Chrome/159.0.8154.113 on a desktop-class device with the GPU delegate, `@mediapipe/tasks-vision` 0.10.35 and `pose_landmarker_full.task`. Each clip used a fresh browser context and 30 Hz sampling. The log records no warm-cache comparison.

| Metric | Clips | Min | Median | Mean | Max |
| --- | ---: | ---: | ---: | ---: | ---: |
| Elapsed (ms) | 24 | 13,560 | 23,577.5 | 24,536.54 | 50,871 |
| Browser result (ms) | 24 | 13,074 | 23,211 | 24,132.71 | 50,457 |
| Model load (ms) | 24 | 1,314.9 | 1,394.6 | 1,439.70 | 1,714.4 |
| Inference (ms) | 24 | 5,740.6 | 11,014.0 | 12,125.60 | 24,345.7 |
| Effective inference (FPS) | 24 | 13.226 | 30.371 | 29.137 | 34.843 |

Requested, decoded and detected samples totaled 8,183 / 8,183 / 8,183. Counts matched on 24/24 clips. The pose timestamps follow the requested 30 Hz grid. The browser counted finite `video.currentTime` readings after seeks and recorded zero repeated media-clock samples. The log kept aggregate counts and no per-frame decoded presentation timestamps.

[Limitations](LIMITATIONS.md) · [Error analysis](ERROR_ANALYSIS.md) · [Benchmark protocol](../../BENCHMARK_PROTOCOL.md)
