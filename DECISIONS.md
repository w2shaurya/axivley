# Decisions

## Day 1 stack

Use Next.js App Router, TypeScript, Tailwind CSS, npm, and Vitest with React Testing Library. The [stack table](PROJECT_CONTEXT.md#pinned-stack) records the exact package versions.

Pin ESLint 9.39.5 because three plugins bundled with the generated Next.js lint config have peer ranges that end at ESLint 9. npm marks this release as unsupported. Vitest uses Vite's built-in TypeScript path resolution.

## Theme

Use one semantic token file for the shell. Components refer to roles such as surface, ink, and caution so the theme can change without touching component markup.

## Anatomy assets

Consider `open-anatomy-3d` after checking its license and download size. Plan a 2D SVG fallback for the anatomy mapper.

## Project-local development skills

Install `humanizer`, `frontend-design`, `vercel-react-best-practices`, and `web-design-guidelines` under `.agents/skills/` for local development. Git ignores these files. Keep general code clarity and commenting rules in `AGENTS.md` instead of adding more skills.

## Day 2 pose runtime

Pin `@mediapipe/tasks-vision` to `0.10.35`. The package supplies the six vision loader and WASM files. The inspected `1.5.0` bundle contains an external logging endpoint, so it was excluded from the local-only workbench. Startup and build setup verify the model and copy the matching runtime into the generated public directory. The browser fetches both assets from the app's origin.

| Model detail | Value |
|---|---|
| File | `pose_landmarker_full.task` |
| Variant | Full, float16, version 1 |
| Size | 9,398,198 bytes |
| SHA-256 | `5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1` |
| Source | [Google's versioned model](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) |
| License | [Apache-2.0, confirmed by the MediaPipe maintainer](https://github.com/google-ai-edge/mediapipe/issues/6306) |

The quality thresholds are provisional tracking checks. Visibility below 0.5 counts as low and an image margin of 2% flags possible cropping. Coverage below 80%, a detection gap of 1,000 ms or more, or no detected pose makes a clip unusable. Coverage below 95%, crop risk of at least 10%, a mean core-landmark visibility below 0.5, or a detection gap of at least 300 ms warrants review. The chosen view records the user's intent.

## Part 3A movement measurements

Keep measurement configuration `3a.1` provisional until Day 8. [Methodology](METHODOLOGY.md) defines the pixel geometry, signs, filtering and rep boundaries. Preserve the raw samples alongside the filtered traces so reviewers can inspect interpolation and smoothing.

Use the selected hip and ankle for side squats. A hidden far leg can otherwise interrupt a rep. Front squats use bilateral midpoints and the baseline left-to-right hip order to preserve anatomical signs in mirrored footage. Omit frontal knee flexion. In side view, withhold signed trunk lean when facing is unclear.

Separate counting from measurement eligibility. A squat with an unsuitable view can retain reliable event times. An arm raise needs a confirmed view because its primary trace depends on the requested movement plane. Low wrist visibility reduces confidence in a visible upper-arm measurement.

Keep partial events for replay. Summarize valid complete reps with medians and report depth variation within the recording. Synthetic fixtures verified these conventions. Calibration against real recordings remains open.

## Day 4 movement assessment

Version `4.1` keeps coaching rules separate from projected measurements. Observations name the metric, evidence and provisional rule. A failed view or tracking check leaves capture guidance, with rep timing available when the analysis can count a mismatched squat reliably. Front arm-raise height and timing comparisons use complete reps with both wrists visible. Shoulder-to-elbow elevation remains available with a confidence note when a wrist is obscured.

All three assessment states identify the feedback as educational and state the medical scope explicitly. The language test requires the exact wording in the scope field and applies the blocked language checks to the rest of the generated assessment.

Keep the Day 3 front squat medial-offset window across the full rep. During Day 8 calibration compare wide-stance standing transitions at the boundaries with the movement phases to see which frames should drive review. [Assessment rules](ASSESSMENT_RULES.md) records the calculation and threshold.
