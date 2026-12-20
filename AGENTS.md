<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Working on Kinema

- Keep video capture and decoding, pose extraction, pure TypeScript biomechanics math, deterministic assessment rules, UI presentation, opt-in session history in `localStorage`, and benchmark export in separate modules. See `ARCHITECTURE.md` for the boundaries.
- Keep video in the browser and collect zero telemetry. Make storage explicit and give users controls to review and delete what they have saved.
- Describe movement with explicit units and conventions. Return “unable to assess” when the view or landmarks fail quality checks. Exclude diagnoses, injury-risk scores, and overall health scores.
- Apply the project-local `blader/humanizer` skill to documentation and UI copy. Use only supplied or verified facts. Keep identifying details, local paths, secrets, and private participant data out of public files.
- Report the exact commands run, their outcomes, pass and fail counts, and any areas left untested.

### Code Clarity & Comments

- Keep biomechanics math and assessment rule functions to about 40 lines. Prefer early returns to deeply nested conditions.
- Skip comments that repeat the code. Briefly explain why when it is unclear, and add JSDoc to every exported biomechanics function for units, coordinate frames, and sign conventions.
- Reuse existing utilities before adding helpers. Keep biomechanics math and decision rules out of UI components.
- Use explicit discriminated unions instead of collections of boolean props or flags.
