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
