# Architecture

The workbench in `/assess` decodes a local clip, extracts pose samples, and displays the samples and movement measurements alongside the video.

| Location | Responsibility |
|---|---|
| `src/lib/video` | Browser video capture, decoding, and frame timing. |
| `src/lib/pose` | Landmark extraction and pose-specific quality checks. |
| `src/lib/biomechanics` | Pure TypeScript calculations over numeric inputs. |
| `src/lib/assessment` | Deterministic rules over quality checks and movement measures. |
| `src/lib/anatomy` | Readonly region content and measurement references for educational video review. |
| `src/lib/storage` | IndexedDB access and local record deletion. |
| `src/lib/benchmark` | Pose export serialization and browser downloads. |
| `src/components` | Shared UI and presentation. |
| `src/styles/tokens.css` | Semantic design tokens. |

The UI connects the modules. Biomechanics and assessment code do not depend on browser APIs, rendering, or persistence. Storage and export consume results through explicit interfaces.

## Pose sessions

The browser reads the selected file through a blob URL. A paused video decoder samples the clip on a 30 FPS grid by default. Each sample records its requested time on the clip timeline in integer milliseconds. This is a sampling grid, so consecutive samples can refer to the same source frame. Each run starts a fresh MediaPipe tracker. Session state stays in memory until cleared, replaced, or closed.

`kinema.pose.v1` stores 33 landmarks in MediaPipe's anatomical order for each detected sample. Image coordinates use x right and y down, scaled by frame width and height. Image z uses roughly the x scale and decreases toward the camera. World coordinates, when present, are in meters with the hip midpoint as origin. Presence is null when the SDK does not return a value. The skeleton is drawn from the recorded image coordinates for the nearest sample.

Run `npm run setup:mediapipe` to regenerate the ignored assets under `public/mediapipe/`. The development and build scripts run setup automatically. On a package upgrade, update the exact pin, rerun setup, verify the runtime file list, and repeat the browser network check. Model provenance and the pinned checksum are in `DECISIONS.md`.

## Movement review

`PoseWorkbench` evaluates tracking quality and calls `analyzePoseExtraction` when the current extraction completes. It passes those two results to the pure `assessMovementAnalysis` rules and stores the assessment with the clip and the protocol selected at extraction start. Clearing or replacing the clip and restarting or canceling extraction discard the previous review.

`AnalysisReview` shows the summary and repetition timing. `analysis-view-model.ts` aligns chart rows by clip timestamp, keeps missing samples, and groups traces by unit. The Recharts panel loads in the browser when there is a trace to plot and waits for a measured width before rendering. Its cursor and the active repetition follow the replay clock. Chart and repetition jumps use the same millisecond seek control as the video timeline and frame buttons. The pose export reads the extraction and quality summary directly.

The Observations & Cues panel presents the assessment status, recording guidance, measured evidence, and withheld measurements. Its educational 2D scope note is visible in all three statuses. Observation jumps use the existing millisecond seek control, which pauses the replay and updates the overlay and chart cursor. [Assessment rules](ASSESSMENT_RULES.md) records version `4.1`, the calculation and cue for each rule, and the Day 8 check for front squat standing transitions at repetition boundaries.

## Anatomy and movement context

`/symptoms` renders the catalog in an interactive front and back SVG map and a synchronized region index. The inspector shows video checks tied to measurements already available in Kinema and guidance on when to seek clinical evaluation. View, filter, and region selection stay in component state.

The catalog and the assessment selector share the protocol definitions in `src/lib/pose/protocols.ts`. An inspector link includes one `movement` value (`squat` or `arm_raise`) and one `view` value (`front` or `side`). `/assess` validates the pair inside the workbench's Suspense boundary and uses it to initialize the selector. A missing, repeated, or invalid value opens Squat — Front. The page heading prerenders, and each extraction captures the selected protocol when it starts. Clearing a clip keeps the selected protocol.
