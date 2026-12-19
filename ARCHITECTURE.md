# Architecture

The workbench in `/assess` decodes a local clip, extracts pose samples, and displays the samples and movement measurements alongside the video.

| Location | Responsibility |
|---|---|
| `src/lib/video` | Browser video capture, decoding, and frame timing. |
| `src/lib/pose` | Landmark extraction and pose-specific quality checks. |
| `src/lib/biomechanics` | Pure TypeScript calculations over numeric inputs. |
| `src/lib/assessment` | Deterministic rules over quality checks and movement measures. |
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

`PoseWorkbench` evaluates tracking quality and calls `analyzePoseExtraction` when the current extraction completes. The result stays with the clip and the protocol selected at extraction start. Clearing or replacing the clip also clears the result.

`AnalysisReview` shows the summary and repetition timing. `analysis-view-model.ts` aligns chart rows by clip timestamp, keeps missing samples, and groups traces by unit. The Recharts panel loads in the browser when there is a trace to plot and waits for a measured width before rendering. Its cursor and the active repetition follow the replay clock. Chart and repetition jumps use the same millisecond seek control as the video timeline and frame buttons. The pose export reads the extraction and quality summary directly.
