# AGENTS.md

## Privacy (non-negotiable)

- No user data may ever enter or be stored by the marXiv server. Notes, settings, API keys, reading history, bookmarks, and other personal state live only in the browser, in IndexedDB via `src/lib/storage.ts`. No server endpoint may accept user-stored data.
- For arXiv requests, the server is a stateless proxy. It may receive only public arXiv request parameters (search query, category, pagination, sort order, and paper IDs) and forward them to arXiv. Never log or persist these parameters or associate them with a user.
- No accounts, cookies, analytics, or telemetry.
- If a feature sends user data to a third party (for example, an API key to OpenRouter), the browser must call that service directly, never through the marXiv server.
- Import and export happen only through local files selected or downloaded by the user. Never upload backups.

## Stack and commands

Astro (server-rendered on Netlify), React, and Tailwind CSS v4. Use Bun only: `bun install`, `bun run dev`, `bun run build`, and `bun run preview`. Do not use npm, pnpm, or Yarn.

## Code conventions

- Use strict TypeScript; do not use `any`.
- Prefer React islands for interactivity over raw scripts in Astro. Keep any necessary pre-render browser initialization minimal.
- Use Tailwind utilities and the v4 `@theme` tokens in `src/styles/global.css`.
- Route all arXiv API access through `src/lib/arxiv.ts` and respect arXiv rate limits.

## Browser storage and settings

- IndexedDB is the source of truth. Use `localStorage` only as a synchronous cache for theme and font to avoid a flash of unstyled content.
- Use `useStorage` and `useNotes` in the UI rather than calling IndexedDB directly.
- Keep the quick light/dark toggle in the header, and keep all settings and data management on `/settings`. Update import and export whenever the storage schema changes.

## Design

Keep the interface plain and reading-first. No terminal or cyber styling. Neutral light/dark themes, serif for paper titles and reading text (`font-serif`, `font-reading`), Inter for UI, one red accent.

## Workflow

Track issues on GitHub using `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`.
