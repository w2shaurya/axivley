# Axivley

Axivley, formerly Kinema and Axivot, provides educational 2D movement feedback for bodyweight squats and overhead arm raises. It does not diagnose medical conditions.

Choose a front or side view in `/assess` to review repetitions, measurements and observations. Select an observation to replay the frame that prompted it. Camera angle, movement out of plane and hidden joints affect what the app can measure. Axivley withholds results when the view or tracking quality is insufficient.

## Video and privacy

Your browser decodes your video, estimates pose landmarks with MediaPipe and runs Axivley’s measurement and assessment rules. The app serves the model and runtime from the same origin. It uploads no video and collects no telemetry.

- The front squat example at `/assess?sample=front-squat` uses a permanently face-blurred clip and precomputed v8.6 results. If either asset fails to load or pass integrity checks, the app opens the synthetic example. You can also open it directly at `/assess?sample=front-squat-synthetic`. Both examples are demonstrations outside the validation dataset.
- History saves a summary in browser `localStorage` only when you choose to save it. You can review, export or delete summaries. They exclude video, images and landmarks.
- You can print a movement report or download timestamped landmarks as `kinema.pose.v1` JSON. The pose export includes clip details and tracking quality.

## What the tests showed

**Frozen Kinema v8.5 held-out evaluation.** The [Batch 2 evaluation](docs/evaluation/BATCH_2_RESULTS.md) covered 24 squat clips from one participant across two sessions. Kinema counted **22/24** clips correctly overall. All **22/22** returned counts were exact. The two cropped clips received capture guidance and counted as misses. A post-hoc baseline that always guessed three reps also matched **22/24** clips. Twenty-two clips contained three reps.

**Axivley v8.6 development.** The team reused 12 timed Batch 2 clips with 36 labeled reps to select the timing method. These results do not independently validate v8.6. The [development comparison](docs/VALIDATION.md#version-86-development-improvements) used the same manual labels for both runs.

| Squat timing measure | Frozen v8.5 | v8.6 development |
| --- | ---: | ---: |
| Start mean absolute error (MAE) | 549.0 ms | 185.1 ms |
| Mean temporal intersection over union (IoU) | 0.6645 | 0.8871 |

**Automated software tests.** Unit and integration tests check calculations, rules and interface behavior. Browser checks cover navigation, replay and privacy. Independent evaluation of movement accuracy requires fresh recordings and blind labels.

## Run locally

Install the locked dependencies and start the development server. Open the address that Next.js prints. Development and production builds prepare the MediaPipe assets and download the pinned model if needed.

```sh
npm ci
npm run dev
```

Run the software checks and start a local production server.

```sh
npm run typecheck
npm run lint
npm test -- --maxWorkers=1
npm run build
npm run start -- -H 127.0.0.1 -p 3129
```

With the server running, use a second terminal for the browser checks. They require an installed Chromium-based browser.

```sh
npm run browser:smoke -- --base-url http://127.0.0.1:3129
node scripts/batch-extract-smoke.mjs --base-url http://127.0.0.1:3129
npm run benchmark -- --synthetic
```

## References and attribution

- [Earlier smartphone squat research](https://github.com/w2shaurya/biomechanical-pose-estimation) used a separate dataset and informed Axivley’s design.
- [Methodology](docs/METHODOLOGY.md) and [assessment rules](docs/ASSESSMENT_RULES.md) explain the measurements, units, quality checks and provisional thresholds.
- [Validation](docs/VALIDATION.md) and the [benchmark protocol](docs/BENCHMARK_PROTOCOL.md) describe the evidence, limits and evaluation procedure.
- [Architecture](docs/ARCHITECTURE.md) covers the browser pipeline, storage and exports.

Axivley uses Next.js, React, TypeScript and Recharts. Google’s MediaPipe Tasks Vision and Pose Landmarker Full model supply the landmark estimates under the [Apache 2.0 license](third_party/mediapipe/LICENSE). See the [MediaPipe notice](third_party/mediapipe/NOTICE) and [package manifest](package.json) for sources and versions. Development included AI assistance.
