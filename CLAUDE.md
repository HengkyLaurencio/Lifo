# Lifo

"All in one" personal dashboard (Today, Todo, Agenda, Finance with Bills & Subscriptions, Notes, Habits, Assistant, Account & Settings). Everything is in English: UI text, routes, code, comments and docs. Formatting: `en-US`; currency: IDR.

## Read before building a feature

- `docs/` — PRD and ERD (source of truth for features and schema). Start at `docs/README.md`.
  - Per-module specs: `docs/modules/`. Database schema: `docs/ERD.md`; schema code in `src/db/schema/`.
- Design tokens: `src/app/tokens.css` ("Horizon": colors for the light/dark themes and the day/dusk/night sky, typography, spacing, radius, shadows; contrast checked in `tokens.test.ts`), mapped to Tailwind in `src/app/globals.css`.
- Components: `src/components/ui/` (shadcn-based, restyled for Lifo) and `src/components/`.

## Settled decisions

- Stack: Next.js + Tailwind + shadcn/ui, PostgreSQL. PWA.
- Google sign-in only. A 6-digit PIN every time the app opens; optional biometrics via a WebAuthn passkey (the PIN stays as a backup).
- Colors and components follow the existing tokens and components; do not add new colors or component variants when the existing ones are enough.
- Themes via `[data-theme="light|dark"]`; the sky via `[data-mood="day|dusk|night"]` (`src/lib/mood.ts`). Text over the sky uses the `--sky-*` tokens, not the theme's.
- Orange is the one accent: fills and underlines, never text.
- Navigation: top nav (≥ 768px), bottom nav on phones (the same on every page). Habits (`/habits`) and the weekly review (`/review`) are not in the top nav; Habits is under More on phones. Finance's sections: a side menu (≥ 768px), a scrolling tab row under the title on phones. No sidebar for the main nav.
