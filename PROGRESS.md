# Progress

## Day 1

The shell renders Home, Assess, Symptoms, and History. Home explains the preview's privacy behavior. The other routes show their planned milestones. `BENCHMARK_PROTOCOL.md` contains the draft reference and prediction headers.

Verified on Windows with Node.js 26.15.1 and npm 11.21.3.

| Command | Result |
|---|---|
| `npm.cmd run lint` | Passed. |
| `npm.cmd run typecheck` | Passed. |
| `npm.cmd run test` | 4 passed, 0 failed. |
| `npm.cmd run build` | Passed. All four app routes were prerendered. |

A production HTTP smoke check returned 200 for all four routes. It verified the headings and pending states and fetched the local WOFF2 assets referenced by the compiled CSS for both font families.

Browser layout, keyboard navigation, and browser network behavior remain untested. The next feature is the squat workflow.

## Day 2

`/assess` opens a local clip, samples pose landmarks, and replays them over the video. The workbench reports tracking quality and exports timestamped JSON. Clear session releases the clip and its results.

| Command | Result |
|---|---|
| `npm.cmd run setup:mediapipe` | Verified the model hash and six runtime copies. |
| `npm.cmd run lint` | Passed. |
| `npm.cmd run typecheck` | Passed. |
| `npm.cmd run test` | 25 passed across 3 files. |
| `npm.cmd run build` | Passed. `/assess` prerendered. |

Chromium loaded the route directly and through Home under the app's content security policy. A generated portrait MP4 returned 33 landmarks on all 36 samples with the GPU delegate. A generated landscape WebM exercised the no-pose state and the CPU fallback after a simulated GPU startup failure. The checks also covered cancellation and retry, blob download, replay controls, canvas resizing, and clearing the session. Neither fixture made third-party requests during extraction or export. Development hydration and the hot-reload connection passed under the development policy.

The eight private development clips and MOV playback still need review. The next milestone takes the exported samples into squat biomechanics.

## Part 3A

The TypeScript engine measures front and side squats and arm raises from Day 2 pose samples. It returns raw and filtered traces, repetition times, review highlights and measurement limitations. [Methodology](METHODOLOGY.md) records the conventions for configuration `3a.1`.

| Command | Result |
|---|---|
| `npm.cmd run test -- src/lib/biomechanics --reporter=verbose` | 53 passed, 0 failed across 6 files on the final targeted run. |
| `npm.cmd run lint` | Passed. |
| `npm.cmd run typecheck` | Passed. |
| `npm.cmd run test` | 78 passed, 0 failed across 9 files. |
| `npm.cmd run build` | Passed. All four app routes prerendered. |

The mirrored front squat fixtures returned 15% medial offset on the right, 0% on the left and 10% displacement toward anatomical left. Both side orientations returned 95° knee flexion and 30° forward lean. Hiding the far knee and ankle preserved all three reps. The bilateral arm fixture recovered a 12° higher left peak 200 ms after the right peak.

Part 3B can connect the traces and event times to Recharts and frame navigation. The workbench still uses the Day 2 interface. Real footage, threshold tuning and comparison against reference annotations remain untested in Part 3A.

## Part 3B

`/assess` runs movement analysis when extraction finishes. The review workspace shows the locked protocol, available measurements, and repetition timing next to the video. The charts keep gaps in the trace. The playback cursor, repetition buttons, and review highlights share the video's sample timeline.

| Command | Result |
|---|---|
| `npm.cmd install --save-exact recharts@3.11.3 react-is@19.3.1` | Exit 0. npm reported 0 vulnerabilities. |
| `npm.cmd ls next react react-dom react-is recharts --depth=0` | Exit 0. Resolved Next.js 16.5.3, React, React DOM and React Is 19.3.1, and Recharts 3.11.3. |
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `npm.cmd run test` | Exit 0. 91 passed and 0 failed across 12 files. |
| `npm.cmd run build` | Exit 0. `/assess` and the other app routes prerendered. |

Chromium 159 opened the production build at desktop and mobile widths. MediaPipe detected 33 landmarks on all 36 samples of the generated portrait clip on both viewports. Frame stepping and `kinema.pose.v1` export passed. A separate temporary browser harness supplied synthetic squat landmarks for the chart and seek checks. Both viewports passed unit switching, raw trace toggling, the long-gap check, timeline and repetition jumps, and skeleton alignment after seeking. The front-view fixture also passed review highlight navigation.

The browser checks recorded zero third-party requests and zero CSP violations. React and Recharts emitted no hydration or chart sizing warnings. MediaPipe logged OpenGL and ROI warnings, and the desktop smoke check logged a same-origin favicon 404.

The private front and side development clips still need comparison with reference counts, event times, and visible motion. Day 4 can use the existing analysis result for deterministic assessment rules and coaching cues.

## Day 4

The Observations & Cues panel shows version `4.1` assessment evidence, recording tips, and the reasons a measurement was withheld. Its scope note identifies the feedback as educational and states that it is not a medical diagnosis. Observation jumps use the same paused replay, overlay, and chart cursor as repetition jumps. The repetition breakdown keeps the three event buttons on one row and displays percentages and angles to one decimal. [Assessment rules](ASSESSMENT_RULES.md) records the thresholds and their evidence. The rules and the video stay in the browser.

| Command | Result |
|---|---|
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `npm.cmd run test` | Exit 0. 129 passed and 0 failed across 13 files. |
| `npm.cmd run build` | Exit 0. `/assess` and its local tab icon were prerendered. |

The production server started with `npm.cmd run start -- -H 127.0.0.1 -p 3129`. The temporary Chromium 159 harness used generated video and synthetic landmarks and found the exact scope text visible in all three panel states at 1440 × 960 and 375 × 812. The 12.167 s, 13.000 s, and 13.867 s rep buttons shared one row and the page fit both viewports. A jump during playback paused the video at 13.000 s and aligned the skeleton and chart cursor. A mismatched squat kept rep timing. Both viewports recorded zero third-party requests, CSP violations, hydration warnings, console warnings, and console errors. The first desktop run identified a missing favicon request. A local Assess icon resolved the 404 and returned HTTP 200 in the verified run.

Unit tests check the evidence, frame targets, capture gates, and terminology across all four protocols. The language test permits the exact scope note in its own field and checks the rest of the generated copy for diagnostic, fault, injury-risk, and muscle-attribution claims. This browser run exercised production UI integration with a pose fixture. Real-clip inference and threshold calibration were outside the run. In Day 8, compare front squat medial-offset peaks from wide-stance standing transitions with peaks from the movement phases. Day 5 can proceed with the interactive anatomical symptom mapper.

## Day 5

`/symptoms` maps 12 regions across front and back diagrams. The map and region index share a selection. A movement filter narrows the video checks, and each region shows when to seek clinical evaluation. The links open `/assess` with a validated squat or arm-raise protocol. Tests cover query fallback, protocol locking while extracting, and Clear session with a linked protocol.

| Command | Result |
|---|---|
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `npm.cmd run test` | Exit 0. 169 passed and 0 failed across 15 files. |
| `npm.cmd run build` | Exit 0. All four app routes prerendered. |
| `npm.cmd run start -- -H 127.0.0.1 -p 3129` | Production server ready. Stopped with Ctrl+C after browser checks, exit 1. |
| `node "$env:TEMP/kinema-day5-check.mjs"` | Exit 0 on the final run. Desktop and mobile passed. |

Chromium 159 checked the production build at 1440 × 960 and 375 × 812. Both viewports passed the view and filter controls, SVG pointer or touch selection, keyboard selection on the map and index, and the clinical callout check. On mobile, the details link moved focus to the inspector. The arm-raise link opened the exact Assess URL with Arm Raise — Side selected. Direct navigation selected Squat — Side, and a repeated view parameter opened Squat — Front.

All four app routes returned HTTP 200 with CSP headers. Each viewport recorded 68 same-origin requests, zero third-party requests, CSP violations, hydration warnings, console warnings, and console errors. Both pages fit the viewport. The language scan passed for all regions and the mapper UI. This run used the Assess intake controls. Real-clip inference and threshold calibration remain open. Day 6 can add explicit local session saving, review and deletion controls, and longitudinal comparison.

## Day 6

Save to History keeps a measurement summary in this browser after the user chooses to save a completed review. History lists and exports those summaries and asks for confirmation before deletion. Trends use saved sessions from one protocol at a time. The comparison table shows signed differences, rep counts and timing, observation changes, and caveats about the recorded side, versions, or assessment limits.

| Command | Final result |
|---|---|
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `npm.cmd run test` | Exit 0. 190 passed and 0 failed across 18 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run start -- -H 127.0.0.1 -p 3129` | Server ready. Stopped after the browser checks with Ctrl+C, exit 1. |
| `node --check "$env:TEMP/kinema-day6-check.cjs"` | Exit 0. |
| `node "$env:TEMP/kinema-day6-check.cjs"` | Exit 0. Desktop and mobile passed. |

Chromium 159.0.8154.108 checked the production build at 1440 × 960 and 375 × 812. Each viewport completed two opt-in saves, kept both summaries across reload, rendered the trend and a signed comparison, and passed JSON export, single deletion, and cancel and confirm for Delete all sessions. Storage and export contained no video, blob URLs, frame images, or landmark arrays.

All four routes and their icon requests returned HTTP 200. The routes sent CSP headers. Each viewport recorded 119 same-origin requests and zero third-party requests, CSP violations, hydration or chart sizing warnings, console warnings, and console errors. Both layouts fit the viewport, including the chart labels and comparison heading. Earlier runs identified an outdated Symptoms icon reference and unused Symptoms stylesheet preloads. The final build uses the shared icon and loads the Symptoms stylesheet on navigation.

The browser harness supplied synthetic landmarks for a generated video. The checks exercised video decoding, analysis, assessment, and history without testing real-clip model inference or threshold calibration. Day 7 can proceed with home page polish.

## Day 7

Home now links to all four recording protocols and explains what each camera view can measure. It includes a camera setup checklist, the steps from local extraction to optional summary saving, and a brief explanation of the 2D measurements and evidence checks.

All four routes share the skip link, main landmark, active navigation style, and footer. The skip link moves keyboard focus into the page, and the navigation stays on one row at 375 px. Each route has its own title and description.

| Command | Result |
|---|---|
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `npm.cmd run test` | Exit 0. 200 passed and 0 failed across 18 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run start -- -H 127.0.0.1 -p 3129` | Server ready. Ctrl+C shutdown exited 1. |
| `node --check "$env:TEMP/kinema-day7-check.cjs"` | Exit 0. |
| `node "$env:TEMP/kinema-day7-check.cjs"` | Final exit 0. The first run exited 1 because the harness used the page response header method on the icon probe. |

Chromium 159.0.8154.108 checked all four routes at 1440 × 960 and 375 × 812 with reduced motion enabled. Every route and icon probe returned HTTP 200 with CSP and without the `unsafe-eval` source. Each viewport passed all four protocol launches, keyboard navigation, skip-link focus, metadata, and layout checks. Each recorded 273 same-origin browser requests, excluding the separate icon probes, and zero third-party requests, failed requests, HTTP errors, CSP violations, hydration warnings, console warnings, console errors, or horizontal overflow.

Route tests scan home and shared chrome copy, including accessible labels, and allow the exact educational disclaimer in the footer. The Day 7 walkthrough stopped at the Assess intake controls. It did not run pose extraction on real clips or recheck the saved-session trend and comparison flows.

Day 8 starts with a benchmark harness for real clips. Compare rep counts, event times, and measured values with manual annotations before calibrating thresholds. For front squats, compare standing transitions with movement phases to decide which frames should contribute to medial knee offset review.

## Day 8

Assess uses the confirmed front or side view and keeps the requested view in the selector and pose export. The workbench names the analyzed protocol when the views differ, and History stores the effective protocol under `kinema.history.v1`. An uncertain squat can still show rep timing when tracking supports it.

Front squat knee peaks and review highlights use samples at or above 12% hip drop. That window removed 669 knee-offset highlights and the knee review from `SQ_FRONT_DEV_01`. The synthetic fixture with +15% offset at depth still triggered review. Both the measurement configuration and assessment rules use `8.1`. [Validation](VALIDATION.md) records the baseline, benchmark outputs, and annotation gaps.

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `npm.cmd run test` | Exit 0. 222 passed and 0 failed across 19 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. Nine cases, nine exact counts, and 21 matched repetitions. |
| `npm.cmd run benchmark -- --manifest benchmarks/private/annotations.v1.json --report day8-real-final` | Exit 0. Three cases from two clips. Manual count and timing references are blank. |
| `npm.cmd run benchmark -- --synthetic --report day8-synthetic-final` | Exit 0. Wrote private JSON and Markdown reports. |
| `npm.cmd run start -- -H 127.0.0.1 -p 3129` | Production server ready. Ctrl+C shutdown exited 1. |
| `node (Join-Path $env:TEMP 'kinema-day8-browser.mjs')` | Exit 1. Headless Chromium opened the private MOV without usable video frames. |
| `node (Join-Path $env:TEMP 'kinema-day8-fixture-browser.cjs')` | Exit 0. Both production viewport checks passed. |

Chromium 159.0.8154.108 checked `/assess` and `/history` at 1440 × 960 and 375 × 812 using a generated MP4 and synthetic side landmarks. Each viewport processed 494 samples, showed the adaptation notice, kept Squat — Front in the selector and pose export, and saved the session under Squat — Side. History showed the side measurements after reload. Each viewport recorded 50 same-origin requests and zero third-party requests, uncanceled request failures, HTTP errors, CSP violations, hydration warnings, console warnings, or console errors. The fixture check exercised video decoding, measurement, export, and storage. Live inference on the private MOV remains unverified in this browser.

## Milestone 8B.2

Front squat review distinguishes knee position relative to the ankle from knee change relative to neutral. The eligible squat phase uses filtered hip drop of at least 12%. The knee position review still applies above 10% of neutral pelvic width. The hip review card describes alignment relative to the ankle midpoint. The summary also shows neutral hip alignment and signed hip excursion from neutral.

Assess displays neutral-relative traces in a percentage-point chart view. Side squat depth review uses range above 8 pp and reports both range and population standard deviation. Configuration and rules use `8.2`. History reads 8.1 records and withholds differences when the saved knee definitions differ. [Methodology](METHODOLOGY.md) describes the neutral reference and missing-sample checks.

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test` | Exit 0. 244 passed and 0 failed across 19 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. Nine exact counts and 21 matched repetitions across nine cases. |
| `git diff --check` | Exit 0. |
| `npm.cmd run start -- -H 127.0.0.1 -p 3129` | Server ready. Stopped with Ctrl+C after browser checks, exit 1. |
| `node --check (Join-Path $env:TEMP 'kinema-8b2-browser.cjs')` | Exit 0. |
| `node (Join-Path $env:TEMP 'kinema-8b2-browser.cjs')` | Final exit 0. Desktop and mobile checks passed. |

The first targeted run passed 107 tests and failed one chart assertion because jsdom did not render the axis ticks. The first full run passed 241 tests and failed one static-clip assertion that assumed all summaries needed a rep. After updating those assertions, the default worker pool timed out while the browser was running. The two-worker run completed the full suite.

Chromium 159 tested the production build at 1440 × 960 and 375 × 812 with generated video and synthetic front-squat landmarks. Both viewports processed 494 samples, switched between percent and percentage-point axes, toggled the raw traces, and exported `kinema.pose.v1`. History read 8.1 and 8.2 records together, showed the percentage-point trends, withheld the incompatible knee difference, and displayed the compatible hip-offset difference. Both layouts fit their viewports. The final run recorded zero console or hydration warnings, console errors, CSP violations, third-party requests, HTTP errors, or uncanceled request failures. Earlier browser runs timed out on fixture sampling or test selectors. Real-clip inference and threshold calibration remain unverified for this milestone.

## Milestone 8B.3

Arm raises now keep the selected plane when the torso view conflicts with the request. The workbench asks the user to confirm the task or retake the clip, and capture-only saves keep the selected protocol. Squats can still use a confirmed opposite view. Arm measurements report projected elevation from image vertical and projected upper-arm angle from the same-side torso.

Review cards show eligible and affected rep counts and identify the sample behind each extreme. The side-squat trunk jump follows the peak forward angle. The side-arm trunk review reads the change at the peak near-arm elevation, and the summary reports whole-rep trunk change separately. Extraction records repeated decoder-clock readings in memory. Configuration and assessment rules use `8.3`. History reads 8.1 and 8.2 records alongside new sessions, and the pose and History export schemas both stay at `v1`.

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0, with zero warnings in the final run. |
| `npm.cmd run typecheck` | Exit 0. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test` | Exit 0. 264 passed and 0 failed across 20 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. Eleven view and protocol matches, nine exact scored counts, 21 matched reps, and two arm-view conflicts with count and measurements withheld. |
| `npm.cmd run start -- -H 127.0.0.1 -p 3129` | Server ready. Stopped with Ctrl+C after the browser checks, exit 1. |
| `node --check (Join-Path $env:TEMP 'kinema-8b3-browser.cjs')` | Exit 0. |
| `node (Join-Path $env:TEMP 'kinema-8b3-browser.cjs')` | Final exit 0. Both production viewports passed. |
| `git diff --check` | Exit 0. |

The first full test run passed 263 tests and failed one UI assertion that queried the summary label outside its region. The first typecheck found a nullable value in the depth regression, and lint flagged two unused mock parameters. The final runs passed after those checks were corrected.

Chromium 159.0.8154.108 tested 1440 × 960 and 375 × 812 with generated MP4 video and synthetic landmarks. Each viewport processed 461 samples per recording across four reviews. Both displayed the `1 of 5` and `5 of 5` recurrence counts, jumped to the squat trunk peak at 2,100 ms and the side-arm reach at 2,000 ms, and showed the arm-view mismatch guidance. History retained the requested front arm protocol for the capture-only save and read 8.1 and 8.2 records after reload. It withheld the 8.1 knee difference and displayed compatible hip and 8.2 knee differences. The timestamped pose download stayed at `kinema.pose.v1`.

The first browser run reached the History check in both viewports and timed out resolving the protocol picker. The final run passed with a selector scoped to Saved sessions. Both layouts fit their viewports. Each made 134 same-origin requests with zero third-party requests, CSP violations, hydration warnings, console warnings or errors, HTTP errors, or uncanceled request failures. Live MediaPipe inference on real recordings and threshold calibration remain unverified for this milestone.

## Milestone 8C

[Threshold rationale](THRESHOLD_RATIONALE.md) records the source-verified 8.3 boundaries, the reasons behind the documented choices, and the evidence still needed for calibration. [Benchmark protocol](BENCHMARK_PROTOCOL.md) assigns 8 development, 16 tuning, and 48 held-out recording slots, with a predeclared 24-clip squat fallback. It defines blind count, event and 2D measurement labels and the browser and replay evaluations.

The offline scorer reads existing `annotations.v1` cases and accepts optional reference eligibility, quality and catalog labels. Reports show all requests, primary cases per unique clip, and cross-view requests. Known failures remain in the relevant accuracy denominators. Timing uses chronological positive-overlap matches and reports temporal IoU, missed and extra reps, and event errors. The synthetic command fails on fixture mismatches, including any nonzero event error. Biomechanics and assessment versions are both `8.3`.

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0, with zero warnings. |
| `npm.cmd run typecheck` | Exit 0. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test -- src/lib/benchmark/benchmark.test.ts` | Exit 0. 34 passed and 0 failed. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test` | Exit 0. 280 passed and 0 failed across 20 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. View and protocol each matched 11/11 request cases. Count matched 9/9. All 21 matched reps had 0 ms event errors and IoU 1. Primary cases covered 7 unique clips. |
| `npm.cmd run benchmark -- --manifest $kinemaFixtureManifest` | Exit 0 using a temporary generated manifest. Both case failures remained in the count denominator. One referenced rep was missed. |
| `git diff --check` | Exit 0. |

The hand-calculated fixture checked distinct clip and request denominators, a failed count, a missed and an extra rep, and a weak match with IoU `7/15`. The CLI smoke check used invented references and no pose files. Browser end-to-end evaluation, parity on real pose exports, held-out accuracy and threshold calibration remain untested in 8C.

## Milestone 8E.1

Assess now offers a short guided investigation after extraction. It can explain a capture issue, retain reliable timing when a metric is unavailable, or guide a review of knee offset or arm asymmetry. The knee path shows the standing reference and change from standing at the flagged rep, reuses the evidence frame for replay, and offers to compare a compatible local History summary. Front-arm differences stay withheld in the live review until the person confirms the movement plane and visibility. Editing those answers updates the comparison. The calculation and rule versions are both `8.3`.

The symptom exit pauses movement prompts and recording suggestions. An optional region or note stays in memory for the current review. The symptom map link carries no answers. The pose export and History save continue to use the original results.

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0, with zero warnings. |
| `npm.cmd run typecheck` | Final exit 0. The first check found two type errors in the withheld-measurement labels. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test -- src/lib/investigation/session.test.ts src/components/assess/pose-workbench.test.tsx` | First targeted run, 13 passed and 1 failed. The test used a squat fixture that triggers a knee review. A no-review fixture corrected the expectation. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test` | Exit 0. 291 passed and 0 failed across 21 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. 11 request cases from 7 unique clips, 9 exact count matches, and 21 matched reps with 0 ms event error and IoU 1. |
| `npm.cmd run start -- -H 127.0.0.1 -p 3129` | Production server ready. |
| `node --check (Join-Path $env:TEMP 'kinema-8e1-browser.mjs')` | Exit 0. |
| `node (Join-Path $env:TEMP 'kinema-8e1-browser.mjs')` | Final exit 0. Both production viewports passed. |
| `git diff --check` | Exit 0. |

Chromium 159.0.8154.108 ran the production app at 375 × 812 and 1440 × 960 with a generated WebM. The harness supplied deterministic landmark samples at the inference boundary. Both viewports compared a saved squat, changed the setup answer, paused and sought to the 2,000 ms evidence frame, and used the keyboard to report discomfort. Both hid movement prompts and opened the symptom map without carrying the note or region. The mobile run recorded 35 same-origin HTTP requests and desktop recorded 34. Both recorded zero third-party requests, console or hydration warnings, errors, or horizontal overflow.

The first browser harness compared the document width with the full viewport, including the scrollbar. A second attempt sent Enter before focus had settled. The final check used the document’s client width and waited for focus before keyboard navigation. Live MediaPipe inference on real footage remains untested for 8E.1.

## Milestone 8E.2a

The symptom map has a one-region intake. Answers stay on the page, and Clear intake removes them immediately. Stop opens the answers entered so far. Both Assess and the symptom intake can open a print report. The reports use the current results, and optional notes require consent for each print.

Home and Assess open a synthetic front squat with three complete reps. The sketch, charts, and evidence buttons share its replay clock. The demo runs through 8.3, including the knee review and guided investigation, and stays out of personal History. Both export formats still use their existing `v1` schemas. The evaluation freeze is scheduled for 8E.2b.

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0, with zero warnings. |
| `npm.cmd run typecheck` | Final exit 0. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test` | Final exit 0. 315 passed and 0 failed across 25 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. Versions stayed at 8.3. All 11 request cases ran, 9 scored counts matched exactly, and 21 matched reps had zero event error and IoU 1. |
| `npm.cmd run start -- --hostname 127.0.0.1 --port 3000` | Production server ready. |
| `node --check (Join-Path $env:TEMP 'kinema-8e2a-browser.mjs')` | Exit 0. |
| `node (Join-Path $env:TEMP 'kinema-8e2a-browser.mjs')` | Final exit 0. Both production viewports passed. |
| `node --check (Join-Path $env:TEMP 'kinema-8e2a-native-print.mjs')` | Exit 0. |
| `node (Join-Path $env:TEMP 'kinema-8e2a-native-print.mjs')` | Final exit 0. Both native previews opened and canceled at both widths. |
| `git diff --exit-code -- src/lib/biomechanics src/lib/assessment src/lib/pose src/lib/benchmark src/lib/history package.json package-lock.json` | Exit 0. |
| `git diff --check` | Exit 0. |

Chromium 159.0.8154.108 checked 375 × 812 and 1440 × 960. Both viewports used the keyboard to open the sample from Home and Assess, play and scrub it, select the percentage-point chart, and jump to 2,000 ms. The investigation, chart cursor, and active rep followed the same time. Both symptom runs completed the intake, flagged a knee answer, printed the note only after opting in, and cleared the draft by deleting it or navigating away.

Chromium’s print renderer produced a two-page movement report and a one-page symptom handout at both widths. The print styles hid the live workspace and controls. A separate pass opened and canceled both native previews and verified that the app removed each report afterward. The browser check used generated landmarks for the sample and a generated WebM for the local path. The live MediaPipe model ran on the WebM and returned the no-pose result. Inference quality on recordings of people, playback across other formats, and threshold calibration were outside this check.

The mobile run recorded 35 same-origin HTTP requests, and desktop recorded 45. Each local run made five same-origin requests for the app chunks, model, and WASM runtime. The two blob media reads per viewport are separate from the HTTP counts. Neither viewport recorded a third-party request, hydration warning, page error, request failure, horizontal overflow, or symptom data in its URL or browser storage. The sample and symptom flows emitted zero console warnings. The pinned MediaPipe runtime emitted one OpenGL warning per viewport during local analysis.

An earlier suite passed 312 tests and failed three assertions in the new sample checks. A run concurrent with the build passed 312 tests and timed out three. The final suite passed with the build idle. The browser harness needed to read the plot cursor separately from the keyboard control for choosing a chart sample. The native dialog probe also needed to wait for the intake to hydrate.

## Milestone 8D-Prep

`node scripts/tune.mjs --synthetic` runs the knee phase sensitivity comparison with generated landmarks. For local analysis, `node scripts/tune.mjs --manifest $kinemaTuningManifest --splits development,tuning --report knee-window` reads an explicitly labeled development and tuning manifest and writes a report pair under `benchmarks/private/reports/`. Set `$kinemaTuningManifest` to the local annotations file. The comparison changes one in-memory cutoff at a time and compares each case with the shipped 12% baseline.

Run `npm.cmd run build` and `npm.cmd run start -- --hostname 127.0.0.1 --port 3000` in one terminal, then run `npm.cmd run browser:smoke` in another. The script uses installed Chromium, with an optional `--browser` executable override. The [validation guide](VALIDATION.md#8d-prep-tuning-and-browser-checks) lists the report units and browser invocation.

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0 with zero warnings. |
| `npm.cmd run typecheck` | Exit 0. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test -- src/lib/benchmark/tune.test.ts` | Exit 0. 5 passed and 0 failed. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test` | Exit 0. 320 passed and 0 failed across 26 files. |
| `npm.cmd run build` | Exit 0. All four app routes and the icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. View and protocol each matched 11/11 requests. The 9 scored counts matched and all 21 paired reps had exact event timing and IoU 1. |
| `node scripts/tune.mjs --synthetic` | Exit 0. 12 view and quality rows and 30/30 exact count and timing comparisons across five swept requests and six cutoffs. Four primary recordings contributed to the pooled sweep. |
| `node scripts/tune.mjs --manifest $kinemaFixtureManifest --splits tuning` | Four generated manifest probes passed. The tuning-only selection exited 0. Both held-out spellings and an untagged case each exited 1. |
| `node scripts/tune.mjs --manifest unused.json --splits held_out` | Expected exit 1 before opening a manifest. The same refusal applied to `--splits development,held-out` and `--splits held_out --splits development`. |
| `node --check scripts/tune.mjs` and `node --check scripts/browser-smoke.mjs` | Both exited 0. |
| `npm.cmd run start -- --hostname 127.0.0.1 --port 3000` | Production server ready. Ctrl+C shutdown exited 1. |
| `npm.cmd run browser:smoke` | Final exit 0. Eight check groups passed per viewport, with zero failures. |
| `git diff --check` | Exit 0. |
| `git diff --exit-code -- src/app src/components src/lib/biomechanics src/lib/assessment src/lib/pose src/lib/history src/lib/benchmark package-lock.json` | Exit 0 for all tracked pipeline, UI, and lockfile files. |

The hand-calculated trace placed the left knee peak at 16.792% with the 5% cutoff and 9.967% at 12%. The right peak stayed at 15.000% at every cutoff. The left knee crossed the positional review band at 5%, 8%, and 10%. Each cutoff kept the same complete rep and event times.

Chrome 159.0.8154.108 made 55 same-origin requests in each viewport on the final run. Both widths passed the sample playback, chart and evidence seek, keyboard intake, flagged screening, print rendering, native preview cancellation, intake clear, and History reload checks. Both recorded zero console or hydration errors, uncaught exceptions, CSP violations, failed requests, third-party requests, horizontal overflow, or symptom data leaks. Earlier smoke attempts exposed browser focus and selector issues in the harness. The final run used foreground pages, the sample's canonical URL after launch, and the screening radio's label.

Verification used synthetic inputs. Real exports, report-file creation in the private directory, other Chromium builds, live inference, and threshold calibration were outside this run.

## Offline tooling pass A

The local tools scaffold annotations from the locked catalog, import a selected filming batch, and run production browser extraction. Import previews the copy map by default and accepts a filming order for part of a batch. Browser logs support resume and keep a checksum for each pose export. Parity replays those exports and reports matching, different, and missing pairs. Held-out extraction and replay require explicit opt-in and a verified seal. [Local batch commands](BENCHMARK_PROTOCOL.md#6-local-batch-tools)

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0. |
| `npm.cmd run typecheck` | Exit 0. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test` | Exit 0. 329 passed and 0 failed across 27 files. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test -- src/lib/benchmark/tooling.test.ts` | Exit 0. 9 passed and 0 failed on the final targeted run. |
| `npm.cmd run build` | Exit 0. All four app routes and the icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. View and protocol matched 11/11 cases, counts matched 9/9, and all 21 event pairs matched exactly. |
| `node scripts/tune.mjs --synthetic` | Exit 0. Reported 12 view and quality rows and 30/30 count and timing matches. |
| `npm.cmd run start -- --hostname 127.0.0.1 --port 3129` | Production server ready. Ctrl+C shutdown exited 1. |
| `node scripts/batch-extract-smoke.mjs --base-url http://127.0.0.1:3129` | Final exit 0. 1 browser case completed, 1 comparable pair matched, and 0 pairs were missing. Standalone parity and resume passed. |
| `npm.cmd run browser:smoke -- --base-url http://127.0.0.1:3129` | Exit 0. 16 check groups passed and 0 failed across two viewports. |
| `git diff --check` | Exit 0. |

The batch smoke used Chrome 159 and a temporary MP4 generated with WebCodecs. It confirmed real inference, the exact browser snapshot, and the pose download. The first fixture attempts produced no MP4 bytes through MediaRecorder. The first WebCodecs run hit the CDP evaluation timeout while inference was busy. The final smoke used a seekable MP4 and continued polling within the extraction timeout.

The pinned 8.3 app and pipeline, v1 schemas, and dependency lockfile had zero diff. Verification used temporary inputs and synthetic landmarks. Private recordings, MOV decode, held-out performance, and accuracy on human movement remain untested in this pass.

## Offline tooling pass B

The loopback labeler reads catalog and reference metadata and serves the selected raw video. It keeps the requested protocol and condition hidden until the rater reveals them. Clip labels save atomically to the existing manifest, and the private `blindLabeler` case field holds notes, partial marks, and review progress. Manual digitization saves to a separate `kinema.digitize.v1` file. The labeler validates that file before restoring any saved clicks after a restart.

The scorer aligns manual presentation times with the nearest pose sample, reports the time deltas, and calculates landmark and raw geometry errors. The held-out seal check runs before pose-file access. The README describes the 8.3 and 8E.2a app, and the Milestone 9–10 result tables are ready for post-freeze data. [Labeling and scoring commands](BENCHMARK_PROTOCOL.md#7-blind-video-labeling-and-manual-digitization)

| Command | Result |
| --- | --- |
| `npm.cmd run lint` | Exit 0 with zero warnings. |
| `npm.cmd run typecheck` | Exit 0. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test -- src/lib/benchmark/digitize.test.ts src/lib/benchmark/blind-labeler.test.ts` | Exit 0. 7 passed and 0 failed across 2 files. |
| `$env:VITEST_MAX_WORKERS = '2'; npm.cmd run test` | Exit 0. 336 passed and 0 failed across 29 files. |
| `npm.cmd run build` | Final exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. View and protocol matched 11/11 requests, counts matched 9/9, and all 21 event pairs had exact timing and IoU 1. |
| `node scripts/tune.mjs --synthetic` | Exit 0. The report covered 12 view and quality rows and 30/30 count and timing comparisons. |
| `npm.cmd run start -- --hostname 127.0.0.1 --port 3137` | Production server ready for the browser smoke check. |
| `node scripts/blind-labeler-smoke.mjs --base-url http://127.0.0.1:3137` | Final exit 0. Both labeler browser flows and all three manifest compatibility checks passed. |
| `node --check scripts/blind-labeler.mjs`, `node --check scripts/blind-labeler-page.mjs`, and `node --check scripts/digitize-score.mjs` | All exited 0. |
| `git diff --check` | Exit 0. |
| `git diff --exit-code -- AGENTS.md ARCHITECTURE.md src/app src/components src/lib/biomechanics src/lib/assessment src/lib/pose src/lib/video src/lib/history src/lib/investigation src/lib/benchmark/manifest.ts src/lib/benchmark/readPose.ts src/lib/benchmark/exportPose.ts package.json package-lock.json` | Exit 0. Pinned files had zero diff. |

The tests checked loopback binding, byte ranges, path containment, stale and invalid saves, restart recovery, and refusal to open declared pose exports in the labeler. A temporary held-out seal covered a 24-clip squat fallback fixture. The scorer reported 3 aligned keyframes of 12 planned, including one 51 ms offset. It refused the same manifest without the seal.

Chromium used a generated MP4 to check play, pause, one- and five-frame steps, rep marks, undo, and the exact presentation timestamps written to the manifest. It captured a keyframe and saved a landmark clicked at 175% zoom in the original 320 × 240 frame’s coordinates. Both flows recorded zero third-party requests, CSP violations, or uncaught page errors.

The smoke script took the development manifest saved by the labeler and ran the three commands below. All exited 0 with empty stderr. Batch extraction completed its case and matched replay, and the reports omitted the synthetic private note.

```powershell
node scripts/batch-extract.mjs --manifest $fixtureManifest --video-root $fixtureRoot --out-log $fixtureLog --base-url http://127.0.0.1:3137 --parity
node scripts/benchmark.mjs --manifest $fixtureManifest
node scripts/tune.mjs --manifest $fixtureManifest
```

The first build caught test-only TypeScript errors. The first browser check counted Chromium’s embedded control icons as network requests. The harness now checks HTTP and WebSocket requests, and the final run used a running production server.

Verification used temporary fixtures. Real recordings, MOV decoding, variable-rate stepping, and post-freeze accuracy remain untested.

The project-local humanizer review covered all 45 sections across the four updated Markdown files.

## Kinema 8.4 audit pass

The Batch 1 side-view discrepancies came from the last bits of runtime trigonometry. In 8.3, a browser and Node could read the same pose export and report slightly different angles with the same view, repetition events, and evidence times. In 8.4, Chromium and Node matched all 24 available development and tuning exports exactly. The four front arm raises rejected for inconsistent view in 8.3 passed the arms-down check. The oblique squat stayed count-only and both arm conflicts stayed capture-only. The severely cropped tuning squat had no usable standing scale and produced neither a count nor ankle-based findings.

The batch runner now retries recoverable export failures from the completed browser review. The original cropped development attempt recorded the failed download stage and had no published pose. The 8.3 log omitted the underlying CDP and file state. A generated recording verified the production download and replay path. Fault-injection tests covered CDP timeouts, missing start or completion events, cancellation, unfinished files, late finalization, and retry exhaustion.

| Command | Result |
| --- | --- |
| `npm.cmd run test -- src/lib/biomechanics/__tests__/squat.test.ts src/lib/biomechanics/__tests__/armRaise.test.ts src/components/assess/pose-workbench.test.tsx -t "supported leg\|overhead plateau\|movement plane is unconfirmed\|wrist is obscured"` | Against 8.3, 0 passed, 4 failed, and 46 were skipped. Three assertions reproduced the defects directly. The wrist test stopped on an ambiguous selector, and the separate read-only probe showed both paired values exposed. |
| `npm.cmd run test` | Final run passed 360 tests with 0 failures across 29 files. |
| `npm.cmd run lint` and `npm.cmd run typecheck` | Both exited 0. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. View and protocol matched 11/11 requests, counts matched 9/9, and 21/21 event pairs matched exactly. |
| `node scripts/tune.mjs --synthetic` | Exit 0. The 8.4 sweep reported exact count and timing parity. |
| `node --input-type=module -` with an inline, read-only Batch 1 replay probe | Exit 0. Chromium and Node produced 24 exact pairs from digest-verified exports. |
| `npm.cmd run build` | Exit 0. All four app routes and the icon prerendered. |
| `npm.cmd run start -- --hostname 127.0.0.1 --port 3129` | Production server ready. |
| `node scripts/batch-extract-smoke.mjs --base-url http://127.0.0.1:3129` | Exit 0. The 11 synthetic pose requests matched across runtimes. The browser completed 1/1 generated-video cases with 1/1 comparable pairs, 0 missing pairs, and successful standalone replay and resume. |
| `npm.cmd run browser:smoke -- --base-url http://127.0.0.1:3129` | Exit 0. Passed 16 check groups across two viewports. Both recorded zero third-party requests, privacy leaks, hydration warnings, or page errors. |
| `node --check scripts/batch-browser.mjs`, `node --check scripts/batch-extract.mjs`, and `node --check scripts/batch-extract-smoke.mjs` | All exited 0. |
| `git -c core.safecrlf=false diff --check` | Exit 0. |

Verification used existing pose exports and generated video. The original cropped download and movement accuracy against independent references remain unverified. The audit did not access held-out material or modify source annotations.

## Kinema 8.4 audit pass 2

The offline tools now validate catalog splits and known view labels before reading pose exports. A final held-out seal records the clean commit, production deployment, manifest, and video checksums. It can also seal the manual digitization file. Both scorers check the latest browser attempt against the seal and the export. A stale export or failed attempt stays visible as unavailable. Secondary browser attempts use their own exports, and exploratory counterfactual replays are labeled in the report.

The benchmark keeps the pooled count denominators and adds separate rows for expected counts and refusals. Timing reports include signed errors for the start, turning point, and end. The blind labeler clears view expectations when the actual view changes. [Benchmark protocol and CLI recipes](BENCHMARK_PROTOCOL.md#6-local-batch-tools)

| Command | Result |
| --- | --- |
| `npm.cmd run test -- src/lib/benchmark` | Exit 0. 70 passed and 0 failed across 6 files. The baseline run before the changes passed 62 tests. |
| `npm.cmd run test` | Exit 0 on the successful full run. 368 passed and 0 failed across 30 files. |
| `npm.cmd run lint` and `npm.cmd run typecheck` | Both exited 0 after correcting fixture types. |
| `npm.cmd run benchmark -- --synthetic` | Exit 0. View and protocol matched 11/11 requests. Count matched 9/9 and all 21 event pairs matched exactly. |
| `node scripts/tune.mjs --synthetic` | Exit 0. All 30 count and timing comparisons matched across five requests and six cutoffs. |
| `npm.cmd ci --offline --no-audit --no-fund` in a disposable checkout | Exit 0. Installed the pinned build dependencies. |
| `npm.cmd run build -- --kinema-final` in the disposable clean checkout | Exit 0. All four app routes and the shared icon prerendered. |
| `npm.cmd run start -- --hostname 127.0.0.1 --port 3137` | Production server reached ready. |
| `node scripts/batch-extract-smoke.mjs --base-url http://127.0.0.1:3137 --browser "$kinemaBrowser"` | Exit 0. Chromium and Node matched 11/11 synthetic requests. The generated-video run completed one request, matched 1/1 comparable pairs, and passed standalone parity and resume. |
| `node scripts/blind-labeler-smoke.mjs --base-url http://127.0.0.1:3137 --browser "$kinemaBrowser"` | Exit 0. Both browser flows passed, including view reset. Nested extraction and benchmark exited 0. The tuning fixture reported zero eligible comparisons and exited 1 as expected. |
| `node --input-type=module -` with the generated-video final seal fixture | Exit 0. Verified 26 sealed inputs. Extraction completed 1/24 requests. Automatic and standalone parity matched 1/1 comparable pairs and reported 23 missing pairs. Benchmark kept all 23 requests unavailable. Manual scoring aligned 1/12 planned frames. |
| `node --input-type=module -` with an inline catalog alias check | Exit 0. Scaffolding preserved and normalized a `held_out` row in the 24-clip fallback. |
| `node --check` on the 13 modified scripts | All exited 0. |
| `git -c core.safecrlf=false diff --check 9fb5259 -- . ':(exclude)benchmarks/private' ':(exclude)benchmarks/private/**'` | Exit 0. |

`$kinemaBrowser` was set with the command below. The smoke scripts used that executable for their own Chromium sessions and for nested extraction.

```powershell
$kinemaBrowser = node --input-type=module -e "import('./scripts/browser-cdp.mjs').then(async ({findBrowser}) => console.log(await findBrowser()))"
```

The syntax check used the following commands.

```powershell
@('next','benchmark-files','attempt-log','lock-heldout','batch-browser','batch-extract','parity','benchmark','digitize-score','tune','blind-labeler','blind-labeler-page','blind-labeler-smoke') | ForEach-Object {
  node --check "scripts/$_.mjs"
  if ($LASTEXITCODE -ne 0) { throw "Syntax failed for $_" }
}
```

The CLI tests used a disposable 24-clip squat catalog. They rejected wrong or missing splits, contradictory view labels, and altered digitization bytes. They scored a secondary export with its own attempt row and checked that a swapped pose, a missing attempt, and a failed latest attempt with a pose still on disk stayed in the denominators.

The first final browser checks found that hydration could remove the deployment attribute from the page. The runner now verifies the deployment ID on the loaded Next.js scripts before upload and allows up to 60 seconds for cold navigation. In the successful final fixture, 23 requests deliberately had no pose destination. Batch extraction and standalone parity therefore exited 1 after writing their coverage results. Seal creation, seal verification, benchmark scoring, and digitization scoring each exited 0.

During slow local process startup, repeat runs hit timeouts in CLI subprocesses and app tests. A targeted repeat had 65 passes and 5 failures. A concurrent full repeat had 347 passes, 6 failures, and a worker startup error. A retry with `npm.cmd run test -- --maxWorkers=2` had 354 passes and 14 failures. A final repeat of `npm.cmd run test` was stopped after further timeouts and exited 1 without a final count. Both browser smoke scripts and the generated-video final seal fixture passed on the build with the updated navigation wait.

The pinned-file check below exited 0. Verification used generated video, synthetic landmarks, and disposable manifests. Real held-out recordings, MOV decoding, variable-rate stepping, and accuracy against independent human labels were outside this pass.

```powershell
git -c core.safecrlf=false diff --exit-code 9fb5259 -- AGENTS.md ARCHITECTURE.md next.config.ts package.json package-lock.json src/app src/components src/lib/video src/lib/pose src/lib/biomechanics src/lib/assessment src/lib/investigation src/lib/history src/lib/benchmark/readPose.ts src/lib/benchmark/exportPose.ts src/lib/benchmark/digitize-reference.ts
```

## 8D Batch 1 tuning

Kinema 8.5 raises the front-squat knee measurement window from 12% to 15% filtered hip drop. Across seven development and tuning clips, the number of knee readings above the 10% medial-position review band fell from 14 of 50 to 6 of 50. All 25 eligible reps kept both knee readings, and all seven clips kept their exact rep counts and event times. The squat-entry cutoff stays at 12%.

Batch 1 matched 22 of 23 requests expected to return a count (95.7%). All 22 returned counts matched the reference (100%).

Visual review revised `AR_FRONT_DEV_01` from five reference reps to four and `SQ_TUNE_06` from side to front. The squat keeps its five-rep reference, and its side request expects adaptation to `squat-front`. These corrections affect the count and view comparisons, respectively. The original results remain in the earlier private Batch 1 reports. The Audit Pass 2 parser accepted all 25 annotation rows. Both version strings are `8.5`, and the pose and History formats retain their `v1` schemas.
