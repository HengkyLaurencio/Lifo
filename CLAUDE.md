# Lifo

"All in one" personal dashboard (Today, Todo, Agenda, Finance, Subscriptions, Notes, Account & Settings). Everything is in English: UI text, routes, code, comments and docs. Formatting: `en-US`; currency: IDR.

## Read before building a feature

- `docs/` — PRD and ERD (source of truth for features and schema). Start at `docs/README.md`.
  - Per-module specs: `docs/modules/`. Database schema (24 tables): `docs/ERD.md`; schema code in `src/db/schema/`.
- `design-system/` — the Lifo design system. Start at `design-system/README.md`.
  - `tokens.json`: colors (light/dark themes), typography, spacing, radius, shadows.
  - `components/bundle.css` and `components/<Name>/` (README + preview.html) for each component.
  - Layout reference mockups: `components/DashboardDesktop`, `components/DashboardMobile`, `components/Themes`.

## Settled decisions

- Stack: Next.js + Tailwind + shadcn/ui, PostgreSQL. PWA.
- Google sign-in only. A 6-digit PIN every time the app opens; optional biometrics via a WebAuthn passkey (the PIN stays as a backup).
- Colors and components follow the design system; do not add new colors or component variants when the existing ones are enough.
- Themes via `[data-theme="light|dark"]`.
