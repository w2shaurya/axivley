# Architecture

The workbench in `/assess` decodes a local clip, extracts pose samples, and displays the samples and movement measurements alongside the video.

| Location | Responsibility |
|---|---|
| `src/lib/video` | Browser video capture, decoding, and frame timing. |
| `src/lib/pose` | Landmark extraction and pose-specific quality checks. |
| `src/lib/biomechanics` | Pure TypeScript calculations over numeric inputs. |
| `src/lib/assessment` | Deterministic rules over quality checks and movement measures. |
| `src/lib/anatomy` | Readonly region content and measurement references for educational video review. |
| `src/lib/history` | Summary serialization, browser storage, and pure session comparisons. |
| `src/lib/benchmark` | Pose export, browser downloads, offline replay, and benchmark metrics. |
| `src/components` | Shared UI and presentation. |
| `src/styles/tokens.css` | Semantic design tokens. |

The UI connects the modules. Biomechanics and assessment code do not depend on browser APIs, rendering, or persistence. Storage and export consume results through explicit interfaces.

## Pose sessions

The browser reads the selected file through a blob URL. A paused video decoder samples the clip on a 30 FPS grid by default. Each sample records its requested time on the clip timeline in integer milliseconds. This is a sampling grid, so consecutive samples can refer to the same source frame. Each run starts a fresh MediaPipe tracker. The video and frame samples stay in memory until cleared, replaced, or closed.

`kinema.pose.v1` stores 33 landmarks in MediaPipe's anatomical order for each detected sample. Image coordinates use x right and y down, scaled by frame width and height. Image z uses roughly the x scale and decreases toward the camera. World coordinates, when present, are in meters with the hip midpoint as origin. Presence is null when the SDK does not return a value. The skeleton is drawn from the recorded image coordinates for the nearest sample.

Run `npm run setup:mediapipe` to regenerate the ignored assets under `public/mediapipe/`. The development and build scripts run setup automatically. On a package upgrade, update the exact pin, rerun setup, verify the runtime file list, and repeat the browser network check. Model provenance and the pinned checksum are in `DECISIONS.md`.

## Movement review

`PoseWorkbench` evaluates tracking quality and calls `analyzePoseExtraction` when extraction completes. It passes those two results to the pure `assessMovementAnalysis` rules. Biomechanics keeps the requested view and identifies the effective view when torso geometry confirms front or side. The workbench labels the analyzed protocol and shows a notice when the views differ. Clearing or replacing the clip and restarting or canceling extraction discard the previous review.

`AnalysisReview` shows the summary and repetition timing. `analysis-view-model.ts` aligns chart rows by clip timestamp and preserves missing samples. The chart uses separate axes for degrees, percentages, and changes from neutral in percentage points. The Recharts panel loads in the browser when there is a trace to plot and waits for a measured width before rendering. Its cursor and the active repetition follow the replay clock. Chart and repetition jumps use the same millisecond seek control as the video timeline and frame buttons. The pose export reads the extraction and quality summary directly.

The Observations & Cues panel presents the assessment status, recording guidance, measured evidence, and withheld measurements. Its educational 2D scope note is visible in all three statuses. Observation jumps use the existing millisecond seek control, which pauses the replay and updates the overlay and chart cursor. Version `8.2` uses the eligible squat phase for knee position review and displays neutral-relative changes in the measurement summary. [Assessment rules](ASSESSMENT_RULES.md) describes the thresholds and evidence.

## Local session history

After a review completes, Save to History writes one `kinema.history.v1` summary per run to this origin’s `localStorage`. The summary includes the clip basename and dimensions, the effective protocol, result statuses and versions, measurement summaries, rep timings, observations and limitations, and an optional note. A clip with no confirmed view uses the requested protocol for its capture-only record. Video, object URLs, frame images and landmark samples stay out of the record and the History JSON export. The separate timestamped pose export keeps the original extraction request in `kinema.pose.v1`.

History reads local records after hydration. The storage module validates the collection and each record before displaying it. Reads preserve the stored bytes, and an explicit save or deletion can replace a damaged collection with readable records. Write failures leave the previous collection in place. Export History JSON downloads all readable sessions. Each delete control asks for confirmation.

The comparison module groups sessions by the saved movement and view. Trends use save time on the horizontal axis and preserve missing readings as gaps. The comparison table shows comparison minus baseline when metric ID, unit, and convention match. In 8.2 the knee offset convention records fixed anatomical direction, so 8.1 and 8.2 knee offsets have distinct trend lines and no cross-version difference. The hip offset convention still matches. New metrics appear where saved records contain them. Side and version differences, partial analysis, limited assessment, and capture-only results appear alongside the readings.

## Anatomy and movement context

`/symptoms` renders the catalog in an interactive front and back SVG map and a synchronized region index. The inspector shows video checks tied to measurements already available in Kinema and guidance on when to seek clinical evaluation. View, filter, and region selection stay in component state.

## Home and shared navigation

The home protocol matrix, symptom inspector, and Assess selector share the protocol definitions in `src/lib/pose/protocols.ts`. A quick-launch link includes one `movement` value (`squat` or `arm_raise`) and one `view` value (`front` or `side`). `/assess` validates the pair inside the workbench's Suspense boundary and uses it to initialize the selector. A missing, repeated, or invalid value opens Squat — Front. The page heading prerenders, and each extraction captures the selected protocol when it starts. Clearing a clip keeps the selected protocol.

The home page presents the measurements available in each view, recording guidance, and the review workflow. The shared layout provides one main landmark, a keyboard skip target, a pathname-aware navigation bar, and a privacy and scope footer. Each route supplies its own static metadata and uses the shared icon.

## Offline benchmark

`npm run benchmark` reads a local `annotations.v1` manifest or runs committed synthetic cases. The Node entry point validates pose exports and calls the same quality, biomechanics, and assessment code as the browser. Optional reference counts and events drive the accuracy metrics. The benchmark uses no decoder or model runtime. Reports use anonymized clip IDs, and the private input and report directory is ignored by Git. [Validation](VALIDATION.md) describes the inputs and metrics.
