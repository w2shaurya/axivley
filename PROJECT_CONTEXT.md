# Project context

Kinema is a local-first web app for reviewing exercise movement. The planned workflow analyzes video in the browser, displays a movement trace for each rep, and applies deterministic rules to follow-up assessments. Day 1 provides the shell and development tooling.

## Release sequence

1. Squat assessment.
2. Overhead arm raises.
3. Independent symptom and anatomy mapping.
4. Local history and benchmark export.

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
