# Axivley validation

The v8.5 evaluation records use the name Kinema.

## Day 8 checks

Day 8 checks the deterministic pose-to-assessment pipeline, confirmed camera view changes, and the phase used for front squat knee offset. The comparison ran the same inputs with baseline `f39665e` (measurement `3a.1`, rules `4.1`) and Day 8 (measurement and rules `8.1`). The two real clips are development recordings from one person.

## Capture and privacy

The camera was about 1 m high and centered with floor tape markers. Each recording began with about 1–2 s standing upright. The person held both arms forward at shoulder width and used a comfortable shoulder-width-or-wider stance. For the side recording, the person turned about 90° left, with the right side facing the camera.

The browser keeps video local. The offline benchmark reads timestamped `kinema.pose.v1` pose exports without opening video or running the model. Videos, pose exports, annotations, and raw benchmark reports stay in the Git-ignored private directory. The tables identify recordings by anonymized clip IDs.

## How to run and read the benchmark

Run `npm.cmd run benchmark -- --synthetic` for the committed fixtures or `npm.cmd run benchmark -- --manifest benchmarks/private/annotations.v1.json` for the local development cases. An optional `--report <stem>` writes JSON and Markdown to the private report directory. Use a new stem for each report. Clip paths in the manifest are relative to the manifest directory. Use `null` for a count or event reference that has yet to be annotated. An empty `reps` array is an explicit reference with zero complete reps.

| Metric | Definition |
| --- | --- |
| View, effective protocol, side, and facing | Exact matches over cases with those expectations. Side refers to the person. Facing refers to screen direction. |
| Complete-rep count | Signed error is predicted minus reference. Exact match rate uses all count-annotated cases. An unavailable prediction counts as a miss and is excluded from MAE. |
| Event timing | Match complete reps in chronological order with positive time overlap. Maximize matched pairs first, then minimize the total absolute bottom or peak error. Count remaining predictions and references separately. |
| Timing error | For each matched start, bottom or peak, and end, report mean, median, and maximum absolute error in ms and approximate sampled frames. Frame error is `ms × sampleFps / 1000`. Aggregate timing pools the matched pairs. |
| Measurements and review | The report lists clip summary measurements, assessment status, review observation IDs, and highlighted samples. Highlights count trace samples, including both sides when both cross. |

## Synthetic results

The synthetic suite matched 9/9 view states, 9/9 effective protocols, 3/3 measured sides, 3/3 facing directions, and 9/9 reference counts. Count MAE was 0 reps. There were 21 matched reps across eight timing-annotated cases, with zero unmatched predictions and zero unmatched references. Start, bottom or peak, and end each had 0 ms MAE, median absolute error, and maximum absolute error, all equivalent to 0 sampled frames. Timing references come from the scripted trajectories. The front arm raise has a count reference and no timing reference.

| Case | Effective protocol | Complete reps | Assessment | Highlights |
| --- | --- | ---: | --- | ---: |
| Wide-stance front squat | Squat — Front | 3 | Assessed | 0 |
| Front squat with inward offset at depth | Squat — Front | 3 | Assessed | 234 |
| Clean side squat | Squat — Side | 3 | Assessed | 0 |
| Side squat requested as front | Squat — Side | 3 | Assessed | 0 |
| Front squat requested as side | Squat — Front | 3 | Assessed | 0 |
| Oblique squat | Uncertain | 3 | Capture guidance only | 0 |
| Static front squat | Squat — Front | 0 | Limited | 0 |
| Front arm raise | Arm Raise — Front | 3 | Assessed | 0 |
| Side arm raise | Arm Raise — Side | 3 | Assessed | 0 |

| Front squat fixture | Median left / right knee peak before | After | Highlights before → after | Knee review before → after |
| --- | ---: | ---: | ---: | --- |
| Wide stance with outward tracking at depth | +27.072% / +27.072% | −15.000% / −15.000% | 320 → 0 | Review → neutral |
| Inward tracking at depth | +27.374% / +27.374% | +15.000% / +15.000% | 602 → 234 | Review → review |

## Real development clips

| Clip and request | Before | After |
| --- | --- | --- |
| `SQ_FRONT_DEV_01`, front | Assessed, 5 predicted reps. Left/right median knee peaks +10.088% / +9.141%. 669 knee highlights. Knee-offset and hip-shift reviews. | Assessed as front, 5 predicted reps. Knee peaks +1.011% / −3.254%. 0 knee highlights. Hip-shift review remained and its median peak was +6.553% in both runs. |
| `SQ_SIDE_DEV_01`, side | Assessed, 5 predicted reps. Measured right side, facing screen right. 0 highlights or review observations. | Same counts, side, facing, measurements, and observations. |
| `SQ_SIDE_DEV_01`, front | Capture guidance only, 5 predicted reps. No side or facing result and no measurement summaries. | Adapted to side and assessed, 5 predicted reps. Measured right side, facing screen right. 0 highlights or review observations. |

The direct side runs and the adapted Day 8 run reported median projected knee flexion of 121.739°, median peak trunk inclination of 38.457°, median peak hip drop of 58.361%, depth range of 5.692 pp, and depth standard deviation of 2.101 pp. The comparison checked exact trace and repetition parity for the two direct real-clip runs and both calibration fixtures. It also checked exact measurement, trace, repetition, and observation parity between the Day 8 direct and adapted side runs.

The front torso geometry agreed in 613/613 samples. The side geometry agreed in 619/665 samples. The manifest’s view state and effective protocol expectations matched 3/3 cases, and its measured-side expectations matched 2/2 cases. Facing direction was observed without an independent facing reference in the manifest. Manual count and start, bottom, and end timing accuracy are **pending annotation** for `SQ_FRONT_DEV_01` and `SQ_SIDE_DEV_01`. The cross-view run shares the side clip’s pending reference. Arm Raise — Front and Arm Raise — Side are **untested on real footage and pending capture**.

## Production browser check

Chromium displayed the adaptation notice, preserved Squat — Front in the selector and pose export, and saved the session under Squat — Side. History showed the saved protocol after reload. The desktop and mobile checks recorded zero console or hydration warnings, CSP violations, or third-party requests. Headless Chromium could not open the private MOV with usable video frames, so the passing check used a generated MP4 and synthetic side landmarks. The real-clip results above use the exported landmark files. The Day 8 MOV check exited 1. The fixture check exited 0 after processing 494 samples at each viewport size.

## Calibration and limits

In a wide stance, the knees can sit inward of the ankles while standing. The old full-rep peak and chart highlights could pick up those frames. Day 8 keeps the full traces in percent of baseline pelvic width and limits knee review to samples where filtered hip drop is at least 12% of standing hip-to-ankle span. This reuses the squat-entry cutoff. The strict inward review threshold remains above 10% of baseline pelvic width. A 75% torso agreement gate requires the frame-level evidence to support the confirmed view. The direct and adapted runs check that view-specific measurements use the confirmed view. Both version strings changed because the measurement window and assessment behavior changed.

A single camera records a 2D projection. Camera tilt, perspective, movement out of plane, clothing, and occlusion can alter apparent angles and offsets. Landmark visibility estimates which side is usable. Hip drop is a phase reference and does not measure applied load. The real clips support this development check. Held-out validation, manual event agreement, real arm raises, and checks across people, stances, camera placements, and quality conditions remain open.

## 8D-Prep tuning and browser checks

Run the tuning comparison with the included fixtures or pass a local `annotations.v1` manifest containing only `development` and `tuning` cases.

```powershell
node scripts/tune.mjs --synthetic
$kinemaTuningManifest = 'benchmarks/private/tuning-annotations.v1.json'
node scripts/tune.mjs --manifest $kinemaTuningManifest --splits development,tuning --report knee-window
```

Both splits are selected by default. Each case needs an explicit split. A manifest that contains an untagged or held-out case is rejected before any pose export opens. Without `--report`, stdout contains Markdown followed by a fenced JSON block. With a new report stem, the script writes `.md` and `.json` files in the private report directory.

The report checks rep count and exact event timing at 5, 8, 10, 12, 15, and 20% minimum hip drop against 12%. The per-leg numerator counts complete reps with a reliable positional peak. Positional peaks are in percent of neutral pelvic width. `ΔK` is the change from the standing reference, in percentage points at the same peak frame. The per-request table includes view and tracking results. The aggregate pools eligible rep measurements from primary requests, so an additional view request does not duplicate a recording. These comparisons describe sensitivity to the eligible squat phase. The shipped 8.3 settings and strict `>10%` positional rule remain in use.

Build and start the production app in one PowerShell window. Run the smoke check in a second window, then stop the server with Ctrl+C.

```powershell
npm.cmd run build
npm.cmd run start -- --hostname 127.0.0.1 --port 3000
```

```powershell
npm.cmd run browser:smoke
```

The smoke check uses an installed Chromium browser and a temporary profile. It opens and cancels native print preview, so run it in a desktop session. To use a different executable or loopback port, pass `npm.cmd run browser:smoke -- --browser <executable> --base-url http://127.0.0.1:3000`.

It exercises the synthetic Assess sample, evidence seek and chart cursor, keyboard symptom intake with an invented note, print layout and note consent, and History after reload at 375 × 812 and 1440 × 960. It checks for horizontal overflow, console and hydration errors, third-party requests, and symptom data in URLs, requests, or browser storage. The final 8D prep run of `npm.cmd run browser:smoke` exited 0. All eight check groups passed at each viewport size. Both runs recorded zero console or hydration errors, failed requests, third-party requests, CSP violations, horizontal overflow, or symptom data leaks.

## Milestone 9 — Locked benchmark accuracy

[Pending post-freeze evaluation]

### Overall accuracy and coverage

| Pipeline | Split | Movement | Unit of analysis | Attempted | Completed | Reference eligible | Prediction covered | Metric | Result |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: |

### View-gate confusion matrix

Use one matrix per pipeline and movement. Report labeled request cases and exact agreement beside each matrix.

| Expected view status | Matched | Adapted | Conflict | Uncertain | Unavailable | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Matched | | | | | | |
| Adapted | | | | | | |
| Conflict | | | | | | |
| Uncertain | | | | | | |

### Event timing and overlap

| Pipeline | Movement | Timing cases covered / labeled | Matched reps | Missed refs | Extra predictions | Weak pairs | Mean / median / min IoU |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |

| Pipeline | Movement | Event | Matched pairs | Mean / median / max absolute error (ms) | Mean / median / max absolute error (sampled frames) |
| --- | --- | --- | ---: | --- | --- |

## Milestone 10 — Digitization, parity, and failure modes

[Pending post-freeze evaluation]

### Manual digitization error

| Movement | View | Planned clips / keyframes | Captured keyframes | Aligned keyframes | Over 50 ms | Unavailable reason |
| --- | --- | --- | ---: | ---: | ---: | --- |

| View | Landmark or metric | Alignment subset | Unit | Planned | Manual eligible | Measured | Mean signed | Mean absolute | Median absolute | Max absolute |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |

### Browser-to-replay parity

| Movement | Selected pairs | Attempted pairs | Comparable pairs | Exact matches | Different pairs | Missing pairs | Fields or reasons |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |

### Failure modes

| Pipeline | Movement | Condition | Stage | Reason | Affected / attempted | Reference or result still available |
| --- | --- | --- | --- | --- | ---: | --- |

## Frozen 8.5 held-out evaluation

### Batch 2 — Held-out squats (v8.5, `c565bb2`)

The squat-only fallback covered 24 clips from the same participant in two sessions separated by a break of about five minutes and a setup reset. One rater completed prediction-blinded intra-rater repeat labeling. Passes A and B matched on 77/108 timestamps exactly and 98/108 within 34 ms. The mean absolute difference was 16.1 ms. The rater adjudicated 10 differences of at least 66 ms before unblinding. Independent multi-rater agreement was not measured.

Both passes marked the two cropped clips reviewed with three reps each and no event times. The records do not show whether the rater entered those counts again in Pass B. The timing comparison covers only the 12 timed clips.

The seal verified 26/26 checksums. All 24 browser attempts completed and 24/24 browser-to-replay pairs matched. Pose timestamps follow the requested 30 Hz grid. The browser counted 8,183 finite media-clock readings with zero repeats. The log retained no per-frame decoded presentation timestamps.

Both view adaptations matched the reference. `SQ_HO_19` requested `squat-side` and used `squat-front` for the recorded front view. `SQ_HO_20` requested `squat-front` and used `squat-side` for the recorded side view.

| Output | Result |
| --- | --- |
| Tracking acceptance | 24/24 accepted |
| Tracking quality class | 11 usable, 13 caution. Exact agreement 13/24. |
| Measurement availability | 22/24 clips counted and measured. All 11 uncropped side clips retained 5/5 measurements and all side rules. Both cropped clips received capture guidance. |
| Observations and reviews | 53 observations across 24 clips. Front had 6 neutral knee observations, 5 knee reviews, 9 hip reviews and 25 left-knee highlights. Side had 33 neutral observations and zero reviews or highlights. |

The 39 neutral observations include three per uncropped side clip. Two within-band hip results produced no observation. Each view excluded one category per clip (24 exclusions). Capture guidance withheld two front rules and three side rules on the cropped clips. These 29 suppressions are separate from the observation total.

Exact count accuracy was 22/24 (91.67%). All 22/22 returned counts were exact, with MAE 0.000 reps. Both cropped clips were expected to count. Refusal performance is unavailable to estimate from Batch 2 because there were zero expected-withhold cases (0/0). The post-hoc constant-three baseline was not pre-registered. It also matched 22/24, with MAE 0.167 across all clips and 0.182 on Kinema’s 22 returns. On the one- and five-rep clips, Kinema matched 2/2 (MAE 0.000) and constant-three matched 0/2 (MAE 2.000).

All 36 timed reps matched across 12 clips. Mean signed errors were +549 ms at start, +43.7 ms at bottom and −385 ms at end. All 36 bottom errors were non-negative. Mean temporal IoU was 0.664.

Manual digitization aligned 12/12 frames at 0 ms. After unblinding, a separate addendum corrected inverted left and right clicks on the turning and return frames of `SQ_HO_01`. The locked files remained untouched.

| MAE | Original locked | Post-unblinding L/R addendum |
| --- | ---: | ---: |
| Landmarks, 78 pairs (normalized / px / % torso) | 0.0649 / 75.69 / 24.31 | 0.0193 / 27.49 / 7.97 |
| Front knee offset, left / right (pp) | 16.12 / 14.62 | 4.48 / 3.03 |
| Side knee flexion / trunk inclination (°) | 3.95 / 2.14 | 3.95 / 2.14 |
| Side hip drop (pp) | 1.90 | 1.90 |

[Batch 2 results](evaluation/BATCH_2_RESULTS.md) · [Limitations](evaluation/LIMITATIONS.md) · [Error analysis](evaluation/ERROR_ANALYSIS.md)

## Version 8.6 development improvements

Both phases used the same 12 timed Batch 2 clips and 36 labeled squats for development. The team had already seen the labels and errors when choosing the boundary method. These clips count only as development data for 8.6.

Phase A (`4207702`) added movement-specific tracking checks, distinguished knee and hip positions from changes since standing, and reported the triggering rep alongside the clip median. The timing replay reproduced the frozen 8.5 results. Phase B (`a8f7d3d`) applied [Candidate C](METHODOLOGY.md#timing-for-complete-squats) after cycle confirmation. Both runs matched all 36 reps with no misses or extras.

| Development metric | Phase A | Phase B |
| --- | ---: | ---: |
| Start mean absolute error (ms) | 549.0 | 185.1 |
| Bottom mean absolute error (ms) | 43.7 | 43.7 |
| End mean absolute error (ms) | 385.1 | 138.8 |
| Mean temporal intersection over union (IoU) | 0.6645 | 0.8871 |

Start error still averaged more than 200 ms in three overlapping groups. Mean absolute error was 253.8 ms for side views (18 reps), 361.2 ms for standard clips (6 reps) and 244.2 ms for slower clips (6 reps).

The filtered bottom stayed 43.7 ms late on average. The earlier [raw hip-drop comparison](evaluation/ERROR_ANALYSIS.md) found a mean signed lag of 30.75 ms. The cause remains open. A paused seek can finish before a frame callback arrives. Even when a callback supplies a presentation timestamp, it cannot establish which pixels the model read. Offline replay uses requested sample times.

## Planned independent Batch 2B evaluation

Independent held-out validation of 8.6 requires fresh recordings and blind labels. The plan calls for 12 primary squat clips balanced across front and side views and four supplemental challenge clips. Freeze the build, catalog and labeling instructions before inspecting predictions. Report the primary and challenge results separately, including count coverage, refusals, missed and extra reps, timing errors and overlap. [Benchmark protocol](BENCHMARK_PROTOCOL.md)
