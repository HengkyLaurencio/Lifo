# Lifo

"All in one" personal dashboard (Today, Todo, Agenda, Finance with Bills & Subscriptions, Notes, Assistant, Account & Settings). Everything is in English: UI text, routes, code, comments and docs. Formatting: `en-US`; currency: IDR.

## Read before building a feature

- `docs/` — PRD and ERD (source of truth for features and schema). Start at `docs/README.md`.
  - Per-module specs: `docs/modules/`. Database schema: `docs/ERD.md`; schema code in `src/db/schema/`.
- Design tokens: `src/app/tokens.css` (colors for light/dark themes, typography, spacing, radius, shadows), mapped to Tailwind in `src/app/globals.css`.
- Components: `src/components/ui/` (shadcn-based, restyled for Lifo) and `src/components/`.

## Settled decisions

- Stack: Next.js + Tailwind + shadcn/ui, PostgreSQL. PWA.
- Google sign-in only. A 6-digit PIN every time the app opens; optional biometrics via a WebAuthn passkey (the PIN stays as a backup).
- Colors and components follow the existing tokens and components; do not add new colors or component variants when the existing ones are enough.
- Themes via `[data-theme="light|dark"]`.
