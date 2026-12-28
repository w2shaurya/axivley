# Axivley

Axivley reviews 2D movement in videos of bodyweight squats and overhead arm raises. The app uses measurement configuration and assessment rules `8.6`. It includes guided review, symptom intake, printable reports, and a live synthetic sample.

For complete squats, version 8.6 looks for the start of the descent and the return to standing after it confirms the rep. Replay and timing comparisons use those refined times. Measurements and highlights use the original confirmed interval.

The 8.6 timing results come from development work on 12 previously labeled clips. Independent evaluation awaits fresh Batch 2B recordings. [Development results and limits](docs/VALIDATION.md#version-86-development-improvements)

| Route | What you can do |
|---|---|
| `/` | Preview a synthetic front squat, choose a camera angle, or open the interactive example. |
| `/assess` | Open a clip or try the synthetic front squat. Review landmarks and traces, jump to evidence, follow a guided investigation, print a movement report, or export local landmarks as `kinema.pose.v1` JSON. |
| `/symptoms` | Explore the anatomy map, open related video checks, or complete a one-region intake and print the answers. |
| `/history` | Review, compare, export, and delete saved session summaries. |

The four protocols are Squat — Front, Squat — Side, Arm Raise — Front, and Arm Raise — Side. A single camera projects movement onto a flat image. Perspective, tilt, movement out of plane, and hidden joints can change the apparent angles and offsets. Axivley reports when the view or tracking quality prevents a measurement. The review is educational and excludes medical diagnoses.

Video decoding, MediaPipe pose extraction, and movement analysis run in the browser. The app serves its runtime and model assets from the same origin, makes zero third-party requests during use, and collects no telemetry.

Symptom intake stays in memory until you clear it or leave the page. Both report types open the browser’s native print dialog. You choose whether to include an optional note each time you print. The sample replays three generated reps with synchronized charts and evidence and stays out of personal History.

Save to History is optional. It keeps the summary, clip basename, and any History note you add in this browser’s `localStorage`. The saved summary contains no video, frame images, or landmark samples. Use History to review, export, or delete saved summaries. The separate pose export includes landmark samples.

Axivley was formerly called Kinema. The v8.5 evaluation records use the original name. The app still reads the same saved sessions and export formats.

## Run locally

Install the locked dependencies with `npm ci`. Run `npm run dev` and open the localhost URL Next.js prints. Development and build prepare the MediaPipe assets automatically and serve them from the app. Initial setup can download the pinned model. In PowerShell, use `npm.cmd` if execution policy blocks `npm`.

```sh
npm run lint
npm run typecheck
npm run test
npm run build
npm run start -- -H 127.0.0.1 -p 3129
```

## Offline benchmark

Use the synthetic suite to check the scorer without recordings.

```sh
npm run benchmark -- --synthetic
node scripts/tune.mjs --synthetic
```

For a recorded benchmark, assign clips to the catalog and use the loopback labeler to mark events and digitize keyframes before opening predictions. Finalize the blind references before sealing held-out inputs. Then run browser extraction, compare landmarks with the manual digitization scorer, and check browser-to-replay parity. Keep recordings, labels, exports, and raw reports in Git-ignored storage. [Benchmark protocol](docs/BENCHMARK_PROTOCOL.md) · [Validation](docs/VALIDATION.md)

## Project references

- [Frozen 8.5 Batch 2 results](docs/evaluation/BATCH_2_RESULTS.md) cover 24 held-out squat clips from the same participant in two sessions separated by a break of about five minutes and a setup reset. The evaluation recorded 39 neutral observations and 14 reviews. See [limitations](docs/evaluation/LIMITATIONS.md) and [error analysis](docs/evaluation/ERROR_ANALYSIS.md) for scope and failure modes.

- [Methodology](docs/METHODOLOGY.md) covers measurement units, coordinate conventions, filtering, and quality checks.
- [Assessment rules](docs/ASSESSMENT_RULES.md) lists the conditions for observations and cues, with provisional thresholds.
- [Architecture](docs/ARCHITECTURE.md) describes the browser pipeline, storage, and exports.
- [Design](docs/DESIGN.md) records the interface style and tokens.
- [Decisions](docs/DECISIONS.md) records why the project uses its current methods and dependencies.
