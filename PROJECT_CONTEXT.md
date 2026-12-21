# Project context

Kinema reviews squats and arm raises from front and side views. Assess decodes a local clip and runs MediaPipe in the browser. The 8.3 analysis measures projected movement, checks camera orientation and tracking quality, and retains rep timing when an uncertain squat view still supports counting. The 8.3 assessment rules use the available measurements to show evidence and educational cues. An arm view conflict leaves the requested task in place and asks for confirmation or a retake.

## Review and replay

The video overlay, charts, repetition breakdown, and evidence buttons share the replay clock. Guided investigation uses the current evidence and the user's answers to choose a review or suggest a recording setup. Home and Assess can open a generated three-rep front squat that uses the same analysis and rules.

## Symptoms, printing, and storage

The symptom map pairs body regions with movement checks and reviewed guidance. Its optional intake keeps one region's draft in memory until the user clears it, changes region, or leaves. Movement and symptom reports open the browser's print preview. The user can choose to include a note for one print.

Save to History writes an opt-in `kinema.history.v1` summary to this browser. History groups sessions by saved protocol and compares compatible measurements. Users can review, export, and delete those summaries. Local video stays in the browser, and Kinema collects no telemetry. The separate `kinema.pose.v1` export supplies timestamped landmarks to the offline benchmark. [Architecture](ARCHITECTURE.md) · [Methodology](METHODOLOGY.md) · [Assessment rules](ASSESSMENT_RULES.md) · [Benchmark protocol](BENCHMARK_PROTOCOL.md)

## Pinned stack

| Package | Version |
|---|---|
| Next.js | `16.5.3` |
| React and React DOM | `19.3.1` |
| TypeScript | `5.9.3` |
| Tailwind CSS | `4.3.3` |
| ESLint | `9.39.5` |
| Vitest | `5.1.2` |
| Vite | `8.4.4` |
| React Testing Library | `16.3.3` |
| jsdom | `31.3.0` |

The remaining direct pins are in `package.json`. The lockfile records the resolved dependency tree.
