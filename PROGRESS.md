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

## Part 3A

The TypeScript engine measures front and side squats and arm raises from Day 2 pose samples. It returns raw and filtered traces, repetition times, review highlights and measurement limitations. [Methodology](METHODOLOGY.md) records the conventions for configuration `3a.1`.

| Command | Result |
|---|---|
| `npm.cmd run test -- src/lib/biomechanics --reporter=verbose` | 53 passed, 0 failed across 6 files on the final targeted run. |
| `npm.cmd run lint` | Passed. |
| `npm.cmd run typecheck` | Passed. |
| `npm.cmd run test` | 78 passed, 0 failed across 9 files. |
| `npm.cmd run build` | Passed. All four app routes prerendered. |

The mirrored front squat fixtures returned 15% medial offset on the right, 0% on the left and 10% displacement toward anatomical left. Both side orientations returned 95° knee flexion and 30° forward lean. Hiding the far knee and ankle preserved all three reps. The bilateral arm fixture recovered a 12° higher left peak 200 ms after the right peak.

Part 3B can connect the traces and event times to Recharts and frame navigation. The workbench still uses the Day 2 interface. Real footage, threshold tuning and comparison against reference annotations remain untested in Part 3A.
