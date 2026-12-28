# Architecture

The Axivley workbench in `/assess` decodes a local clip, extracts pose samples, and displays the samples and movement measurements alongside the video.

| Location | Responsibility |
|---|---|
| `src/lib/video` | Browser video capture, decoding, and frame timing. |
| `src/lib/pose` | Landmark extraction and pose-specific quality checks. |
| `src/lib/biomechanics` | Pure TypeScript calculations over numeric inputs. |
| `src/lib/assessment` | Deterministic rules over quality checks and movement measures. |
| `src/lib/investigation` | Guided review decisions and evidence selected from a completed analysis. |
| `src/lib/anatomy` | Readonly region content and measurement references for educational video review. |
| `src/lib/symptoms` | Single-region intake state, question order, and links from screening answers to reviewed guidance. |
| `src/lib/sample` | Public synthetic pose source and sample review initialization. |
| `src/lib/history` | Summary serialization, browser storage, and pure session comparisons. |
| `src/lib/benchmark` | Pose export, browser downloads, offline replay, and benchmark metrics. |
| `src/components` | Shared UI and presentation. |
| `src/styles/tokens.css` | Semantic design tokens. |

The UI connects the modules. Biomechanics and assessment code do not depend on browser APIs, rendering, or persistence. Storage and export consume results through explicit interfaces.

## Pose sessions

The browser reads the selected file through a blob URL. A paused video decoder samples the clip on a 30 Hz grid by default. Each sample records its requested clip time in integer milliseconds, and the tracker uses that time for inference. Extraction keeps a separate in-memory list of observed `video.currentTime` readings after each seek and counts equal consecutive finite readings. These diagnostics track the media clock. Consecutive samples can show the same decoded frame even if the clock advances. Each run starts a fresh MediaPipe tracker. The video, frame samples and decoder diagnostics stay in memory until cleared, replaced, or closed.

`kinema.pose.v1` stores 33 landmarks in MediaPipe's anatomical order for each detected sample. Image coordinates use x right and y down, scaled by frame width and height. Image z uses roughly the x scale and decreases toward the camera. World coordinates, when present, are in meters with the hip midpoint as origin. Presence is null when the SDK does not return a value. The skeleton uses the nearest sample and draws only points inside the image and segments whose endpoints are inside it. The pose export retains the recorded coordinates.

Run `npm run setup:mediapipe` to regenerate the ignored assets under `public/mediapipe/`. The development and build scripts run setup automatically. On a package upgrade, update the exact pin, rerun setup, verify the runtime file list, and repeat the browser network check. Model provenance and the pinned checksum are in `DECISIONS.md`.

## Movement review

Browser review and offline replay call `reviewExtraction`. Whole-pose diagnostics come from `evaluatePoseQuality` and remain part of `kinema.pose.v1`. Within `analyzePoseExtraction`, `movementQuality.ts` checks support for the joints the movement uses. The measurement functions and `assessMovementAnalysis` then decide which readings and observations each rep supports.

For squats, `squat.ts` computes measurements and highlights on the intervals from `detectCycles`. It then calls `refineSquatBoundaries` in `cycles.ts` for the times returned to replay and the benchmark. Assessment uses the measured values and their evidence frames. [Squat timing](METHODOLOGY.md#timing-for-complete-squats)

The analysis keeps the intended arm plane and requested view alongside the torso view check. A confirmed opposite view can change the squat protocol. An arm conflict leaves no effective protocol and shows task confirmation or retake guidance. Clearing or replacing the clip and restarting or canceling extraction discard the previous review.

The synthetic front squat supplies generated landmarks to the same review functions. The homepage renders a static preview from the sample session at the knee observation’s evidence time. The workbench loads the fixture on demand for replay. Its SVG draws the nearest pose frame and publishes play and seek times to the same clock used by local replay, charts, and evidence buttons. The workbench marks the source explicitly and starts the sample investigation without reading History. History saving and local capture diagnostics appear only for local clips.

`AnalysisReview` shows the summary and repetition timing. `analysis-view-model.ts` aligns chart rows by clip timestamp and preserves missing samples. The chart uses separate axes for degrees, percentages, and changes from neutral in percentage points. The Recharts panel loads in the browser when there is a trace to plot and waits for a measured width before rendering. Its cursor and the active repetition follow the replay clock. Chart and repetition jumps use the same millisecond seek control as the video timeline and frame buttons. The pose export reads the extraction and quality summary directly.

The Observations & Cues panel presents the assessment status, recording guidance, measured evidence, and withheld measurements. Its educational 2D scope note is visible in all three statuses. Version `8.3` reports per-rep eligibility, recurrence, and extreme sample times. Observation jumps use the existing millisecond seek control, which pauses the replay and updates the overlay and chart cursor. [Assessment rules](ASSESSMENT_RULES.md) describes the thresholds and evidence.

## Guided investigation

Each completed extraction starts an in-memory investigation keyed to the run. The initializer uses tracking quality, measurements, and review observations to select the first step. A knee-offset review also reads existing validated History records and keeps only compatible comparison values. The reducer checks the run, revision, step, and allowed answer before following a branch. A review has at most two consecutive movement prompts. Editing an earlier answer discards the answers that depended on it.

Evidence buttons use the workbench’s existing seek handler. The same comparison decision governs the live investigation, measurement summary, observation cards, repetition breakdown, print report, and History save. Paired values require a complete rep with supported wrists and both review confirmations. The pose export reads the original extraction.

The symptom exit pauses the investigation and hides recording suggestions and movement cues in the standard review. Region selection shows existing educational guidance. The optional note stays in React state with the current review, and the link opens `/symptoms` without passing answers. Replacing or clearing the clip discards the investigation, as does restarting extraction.

## Local session history

In `kinema.history.v1`, `qualityStatus` describes the whole pose. `analysisStatus` and `assessmentStatus` describe the movement review. History saves these outcomes without the per-joint support data. Earlier sessions keep the decisions recorded by their original versions.

After a review completes, Save to History writes one `kinema.history.v1` summary per run to this origin’s `localStorage`. The summary includes the clip basename and dimensions, protocol, result statuses and versions, measurement summaries, rep timings, observation summaries and limitations, and an optional note. A capture-only arm result uses the requested protocol when the view gate blocks analysis. The live review holds the recurrence rows and jump evidence. History saves omit video, object URLs, frame images, and landmark samples. The separate `kinema.pose.v1` export keeps the original extraction request and requested timestamps.

History reads local records after hydration. The storage module validates the collection and each record before displaying it. Reads preserve the stored bytes, and an explicit save or deletion can replace a damaged collection with readable records. Write failures leave the previous collection in place. The History view and summary export label older arm comparisons with unknown confirmation and omit their paired readings. Each delete control asks for confirmation.

Front squat assessment exposes standing references, signed positional peaks, changes at those frames and independent hip excursion times. The review, charts and print report share these events. History reconstructs the events from the saved metrics and complete rep intervals for known 8.5 and 8.6 definitions. The 8.5 knee change can be shown at its matching peak even when the standing alignment itself was never saved.

The comparison module groups sessions by the saved movement and view. Trends use save time on the horizontal axis and preserve missing readings as gaps. The comparison table shows comparison minus baseline when metric ID, unit, and convention match. The fixed anatomical knee offset convention in 8.2 and 8.3 has a separate trend line from 8.1, with differences available only within each definition. Hip offset and elevation from vertical keep their conventions. Torso-relative arm angles appear in sessions that contain them. Earlier arm-raise sessions may use a view Kinema selected automatically, which History notes alongside the readings.

## Anatomy and movement context

`/symptoms` renders the catalog in an interactive front and back SVG map and a synchronized region index. The inspector shows video checks tied to measurements already available in Axivley and guidance on when to seek clinical evaluation. View, filter, and region selection stay in component state.

The intake keeps one draft in React state. Its questions capture optional self-reported details for the selected region. An affirmative screening answer highlights the corresponding guidance from the region catalog. Clearing the draft removes its answers, note, and print state. The map’s educational selection can remain visible. The URL, browser storage, exports, and movement rules receive no intake data.

## Printing

The print buttons build a document from the current review or intake and open native browser print preview. Print styles give the document its own page flow and hide workspace controls. The movement report reads versions and clip timestamps from the live results. It shares the on-screen arm-comparison filter and uses the investigation’s current answers and outcome. A symptom pause prints the pause guidance. A note appears only when the person chooses to include it for that print. The print document is removed when print preview closes or its source is cleared.

## Home and shared navigation

The home protocol matrix, symptom inspector, and Assess selector share the protocol definitions in `src/lib/pose/protocols.ts`. A quick-launch link includes one `movement` value (`squat` or `arm_raise`) and one `view` value (`front` or `side`). `/assess` validates the pair inside the workbench's Suspense boundary and uses it to initialize the selector. A missing, repeated, or invalid value opens Squat — Front. The page heading prerenders, and each extraction captures the selected protocol when it starts. Clearing a clip keeps the selected protocol.

The home page presents the measurements available in each view, recording guidance, and the review workflow. The shared layout provides one main landmark, a keyboard skip target, a pathname-aware navigation bar, and a privacy and scope footer. Each route supplies its own static metadata and uses the shared icon.

## Offline benchmark

`npm run benchmark` reads a local `annotations.v1` manifest or runs committed synthetic cases. The Node entry point validates pose exports and calls the same quality, biomechanics, and assessment code as the browser. Optional reference counts and events drive the accuracy metrics. The benchmark uses no decoder or model runtime. Reports use anonymized clip IDs, and the private input and report directory is ignored by Git. [Validation](VALIDATION.md) describes the inputs and metrics.

`scripts/tune.mjs` replays synthetic cases or explicitly labeled development and tuning exports. Its pure benchmark helper varies the minimum hip drop for the eligible squat phase and checks rep times against the configured baseline, 15% in version `8.6`. A held-out or untagged case stops validation before any pose export opens. [Validation](VALIDATION.md#8d-prep-tuning-and-browser-checks) records the commands and report units.
