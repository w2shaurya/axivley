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
