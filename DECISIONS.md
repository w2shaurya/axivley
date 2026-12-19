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
