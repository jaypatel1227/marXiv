# AGENTS.md

This document provides context and guidelines for AI agents and developers working on this codebase.

## 📌 Project Overview
This is a modern arXiv browser built with **Astro**, **React**, and **Tailwind CSS**. It is designed to be fast, responsive, and provide a clean reading experience for research papers.

**Key Technologies:**
- **Framework:** [Astro](https://astro.build) (Server-Side Rendering)
- **UI Components:** [React](https://react.dev)
- **Styling:** [Tailwind CSS v4](https://tailwindcss.com)
- **Package Manager:** [Bun](https://bun.sh)
- **Deployment:** Netlify Adapter

## 📂 Architecture

### Directory Structure
- `src/components/`: React UI components.
  - `ui/`: Reusable primitive components.
  - `AdvancedSettings.tsx`: Full-page advanced configuration.
  - `CategoryBrowser.tsx`: Browser for arXiv categories.
  - `InfinitePaperList.tsx`: Infinite scroll list for papers.
  - `MarkdownRenderer.tsx`: Renders markdown/LaTeX content.
  - `PaperCard.tsx`: Displays individual paper details.
  - `SearchBar.tsx`: Search interface.
  - `ThemeSettings.tsx`: Light/dark toggle in the header.
- `src/layouts/`: Astro layouts (e.g., `Layout.astro`).
- `src/pages/`: Astro file-based routing.
  - `api/`: API endpoints.
  - `paper/`: Paper detail pages.
  - `settings.astro`: Advanced settings page.
- `src/lib/`: Business logic and utilities.
  - `arxiv.ts`: Handles fetching data from the arXiv API.
  - `categories.ts`: Definitions for paper categories.
  - `storage.ts`: IndexedDB wrapper for settings persistence.
  - `utils.ts`: General helper functions.

## 🚀 Best Practices & Guidelines

### 1. Package Management
- **Strictly use Bun.**
- Do **not** use `npm`, `pnpm`, or `yarn`.
- Install dependencies: `bun install`
- Run scripts: `bun run dev`, `bun run build`

### 2. Astro & React Interop
- **Avoid Raw Script Tags:** Do not use `<script>` tags directly in Astro components (`.astro` files) for interactivity if possible.
  - ❌ **Avoid:** `<script> document.querySelector(...) </script>`
  - ✅ **Preferred:** Encapsulate interactive logic in **React components** or use Astro islands (`client:*` directives).
  - If a script tag is absolutely necessary for global initialization (e.g., theme toggle to prevent flash of unstyled content), ensure it is minimal and robust.

### 3. TypeScript
- Maintain strict type safety.
- Define interfaces for data models (e.g., Paper, Category) in `src/lib/`.
- Avoid `any` types.

### 4. Styling (Tailwind CSS)
- Use utility classes for styling.
- Utilize the Tailwind v4 configuration in `src/styles/global.css` (using `@theme`).
- Keep styles consistent with the existing design system: neutral light/dark themes, serif for paper titles and reading text (`font-serif`, `font-reading`), Inter for UI, one red accent. Avoid decorative effects (glows, grids, uppercase mono labels).

### 5. Settings & Configuration
- **Quick Settings:** The `ThemeSettings` component (header toggle) is for the most frequent adjustment: light/dark theme.
- **Advanced Settings:** The `/settings` page (`AdvancedSettings` component) is the home for comprehensive configuration.
  - It should include all available settings, including those in the quick popup.
  - It is the exclusive location for data management tasks (Export/Import of IndexedDB data).
  - Any future complex configurations (e.g., API keys, advanced filtering defaults) should be added here.
  - **Important:** When modifying the storage schema (e.g., adding new settings), ensure that the export/import workflow in `src/lib/storage.ts` is updated to include these new fields.

### 6. Fetching Data
- Use `src/lib/arxiv.ts` for all arXiv API interactions.
- Respect API rate limits.

### 6. Client-Side Storage
- **Primary Source of Truth:** Use **IndexedDB** (via `idb` library) for all user data (settings, notes, lists).
- **Architecture:**
  - Single `settings` object store containing key-value pairs.
  - Strictly typed via `SettingsSchema` in `src/lib/storage.ts`.
- **FOUC Prevention:**
  - `localStorage` is used **only** as a synchronous cache for `theme` and `font` settings to prevent Flash of Unstyled Content.
  - The `useStorage` hook (`src/hooks/use-storage.ts`) manages synchronization: it initializes state from `localStorage` (fast path) and then reconciles with IndexedDB (authoritative path).
- **Access Pattern:** Use the `useStorage` hook for React components. Avoid direct DB calls in UI components.

## Agent skills

### Issue tracker

GitHub issues. See `docs/agents/issue-tracker.md`.

### Triage labels

needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

single-context layout. See `docs/agents/domain.md`.

## 🛠️ Development

To start the development server:
```bash
bun run dev
```

To build for production:
```bash
bun run build
```
