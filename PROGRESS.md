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
