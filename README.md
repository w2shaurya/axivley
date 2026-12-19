# Kinema

Kinema reviews 2D movement in videos of bodyweight squats and overhead arm raises. It runs pose extraction and movement analysis in your browser. Videos stay on your device, and Kinema collects no usage data.

| Route | What you can do |
|---|---|
| `/` | Choose a recording protocol and check your camera setup. |
| `/assess` | Open a local clip, review pose landmarks and movement traces, jump to reps and cues, and download a `kinema.pose.v1` JSON export. |
| `/symptoms` | Explore a front and back anatomy map and open video checks by body region. |
| `/history` | Review, compare, export, and delete saved session summaries. |

The four protocols are Squat — Front, Squat — Side, Arm Raise — Front, and Arm Raise — Side. Each view has its own measurements and limits. Kinema reports when it is unable to assess the requested view or the tracking quality is insufficient. Feedback describes visible motion in the image plane for education. It is not a medical diagnosis.

Save to History is optional. It keeps the summary, clip basename, and any note you add in this browser’s `localStorage`. The saved summary contains no video, frame images, or landmark samples. The separate pose export includes landmark samples.

## Run locally

Install the locked dependencies with `npm ci`. Run `npm run dev` and open the localhost URL Next.js prints. Development and build prepare the MediaPipe assets automatically and serve them from the app. Initial setup can download the pinned model. In PowerShell, use `npm.cmd` if execution policy blocks `npm`.

```sh
npm run lint
npm run typecheck
npm run test
npm run build
npm run start -- -H 127.0.0.1 -p 3129
```

## Project references

- [Methodology](METHODOLOGY.md) covers measurement units, coordinate conventions, filtering, and quality checks.
- [Assessment rules](ASSESSMENT_RULES.md) lists the conditions for observations and cues, with provisional thresholds.
- [Architecture](ARCHITECTURE.md) describes the browser pipeline, storage, and exports.
- [Design](DESIGN.md) records the interface style and tokens.
- [Decisions](DECISIONS.md) records why the project uses its current methods and dependencies.
- [Progress](PROGRESS.md) records verification results and the next milestone.
