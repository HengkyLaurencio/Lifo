<div align="center">

<img src="public/icons/icon.svg" alt="" width="88" height="88" />

# Lifo

**Your whole day on one calm screen.**

Tasks, agenda, money, subscriptions and notes in one private dashboard.<br />
It works on the web and installs on your phone.

![Next.js 16](https://img.shields.io/badge/Next.js-16-10292a?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-10292a?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-10292a?logo=typescript&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4-10292a?logo=tailwindcss&logoColor=white)
![PostgreSQL 18](https://img.shields.io/badge/PostgreSQL-18-10292a?logo=postgresql&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-f79a3c)

[Features](#features) · [Getting started](#getting-started) · [Deployment](#deployment) · [Documentation](#documentation)

</div>

![The Today screen in the morning: a mountain landscape with the sun's path as today's timeline, above cards for tasks and money](docs/screenshots/today-day.webp)

## The sky is your timeline

The arc across the mountains is your day from 6:00 AM to 8:00 PM. The sun is now, the dots are your events, and the sky changes from day to dusk to night in your time zone.

| Dusk | Night |
| --- | --- |
| ![Today at dusk](docs/screenshots/today-dusk.webp) | ![Today at night](docs/screenshots/today-night.webp) |

## Features

- **Today.** What needs attention, today's tasks, your balance, the week's goal and what is coming up. Arrange the cards your way, or turn on focus mode.
- **Todo.** Type `Draft intro tomorrow 2pm !3` and the date, time and priority are picked up. Lists, labels, subtasks, repeats and reminders.
- **Agenda.** Week and month views, recurring events, several calendars, a day view to plan tasks by the hour, and Google Calendar both ways.
- **Finance.** Accounts, transactions, budgets, bills and subscriptions, savings goals, debts and reports. Amounts are in Indonesian rupiah (IDR).
- **Notes.** Markdown, checklists, labels, templates, photos and full-text search.
- **Assistant (optional).** Ask about your data or change it in plain English or Indonesian, with your own Gemini API key. Nothing is saved until you tap Confirm.

| Capture anything in one line | Know where the money went |
| --- | --- |
| ![Typing "lunch 25k" previews an expense of IDR 25,000](docs/screenshots/quick-add.webp) | ![Finance overview with balance and spending charts](docs/screenshots/finance.webp) |
| **Plan the week** | **Finish the list** |
| ![Agenda week view](docs/screenshots/agenda.webp) | ![Todo list for today](docs/screenshots/todo.webp) |

### On every new tab

An optional extension for Chromium browsers puts the sky, a clock, search, the weather, today's tasks and a note on your new tab. It can also show today's events and habits, and save any page as a task or note. Tasks and notes sync with Lifo. [How to install it](docs/modules/09-new-tab.md#install).

### Made for your phone

Install it from the browser. You get push reminders with action buttons, app-icon shortcuts, sharing from other apps, and offline capture that syncs when you are back online.

<div align="center">
  <img src="docs/screenshots/phones.webp" alt="Today on a phone in the morning, at dusk and at night" width="820" />
</div>

### Private by design

- Sign in with Google, limited to the emails you allow.
- A 6-digit PIN (or fingerprint or face) every time the app opens. It locks again after a minute in the background. Only a new tab extension you connected yourself shows tasks and notes, and today's events and habits if you allow it, without it.
- PostgreSQL row-level security keeps each user's data separate.
- Export everything as JSON and CSV, or delete your account, at any time.
- No third-party analytics.

### Keyboard shortcuts

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| `N` | New task | `/` | Search |
| `T` | Log transaction | `Ctrl`/`⌘` + `K` | Command palette |
| `E` | New event | `?` | All shortcuts |
| `W` | Write note | | |

## Getting started

You need [Node.js](https://nodejs.org) 22, [pnpm](https://pnpm.io), a [Neon](https://neon.com) PostgreSQL 18 database and a [Google OAuth client](https://console.cloud.google.com/apis/credentials).

**1. Install**

```bash
git clone https://github.com/HengkyLaurencio/Lifo.git
cd Lifo
pnpm install
cp .env.example .env.local
```

**2. Create the app's database role**

Run this as the database owner, in the Neon SQL editor. Create the role with SQL rather than in the Neon console, so that row-level security applies to it.

```sql
CREATE ROLE lifo_app LOGIN PASSWORD 'choose-a-strong-password';
```

**3. Fill in `.env.local`**

| Variable | What it is |
| --- | --- |
| `DATABASE_URL` | Pooled connection string for `lifo_app` |
| `DATABASE_URL_OWNER` | Direct connection string for the owner, used only for migrations |
| `BETTER_AUTH_SECRET` | Random secret of at least 32 characters |
| `BETTER_AUTH_URL` | `http://localhost:3000` in development |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Your OAuth client, with the redirect URIs `http://localhost:3000/api/auth/callback/google` and, for Google Calendar, `http://localhost:3000/api/google/callback` |

Push notifications, scheduled jobs and the send gate are optional in development. [`.env.example`](.env.example) explains every variable.

**4. Create the tables and allow your email**

```bash
pnpm db:migrate
```

```sql
INSERT INTO allowed_emails (email) VALUES ('you@gmail.com'); -- lowercase
```

**5. Start**

```bash
pnpm dev
```

Open <http://localhost:3000>, sign in and choose a PIN. **Try with sample data** on Today fills the app with an example week, and one tap removes it again.

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Development server |
| `pnpm build`, `pnpm start` | Production build, then serve it |
| `pnpm lint`, `pnpm typecheck` | ESLint and TypeScript |
| `pnpm test` | Unit tests |
| `pnpm test:db` | Tests against the database in `.env.test.local` |
| `pnpm e2e` | Playwright tests, desktop and mobile |
| `pnpm db:generate`, `pnpm db:migrate` | Create and apply migrations |
| `pnpm db:studio` | Browse the database |
| `pnpm ext:build`, `pnpm ext:dev` | Build the new tab extension, or rebuild on every change |

> [!WARNING]
> `pnpm test:db` and `pnpm e2e` write test data. They refuse to start until `.env.test.local` has the `DATABASE_URL` of a development branch, with the migrations applied. Never use production.
> `pnpm e2e` starts its own server, so stop `pnpm dev` first.

Before the first `pnpm e2e`, run `pnpm exec playwright install chromium`.

## Project structure

```
src/
├── app/
│   ├── (app)/        Today, Todo, Agenda, Finance, Notes, Assistant, Settings
│   ├── (auth)/       Sign-in, PIN and unlock
│   ├── api/          Auth, jobs, export, images
│   └── tokens.css    Design tokens: themes and the three skies
├── components/       Shared components; shell/ has navigation and quick add
├── db/               Drizzle schema and withUser(), the row-level security entry point
└── lib/              Domain logic, with unit tests next to it
docs/                 Product requirements, module specs and database design
drizzle/              SQL migrations
extension/            New tab extension (Vite)
e2e/                  Playwright tests
```

## Deployment

Lifo is set up for [Vercel](https://vercel.com) with Neon.

1. Import the repository and add the variables from `.env.example`. Set `DATABASE_URL_OWNER` for **Production** only, and `BETTER_AUTH_URL` to your domain.
2. Add `https://your-domain/api/auth/callback/google` and `https://your-domain/api/google/callback` to the OAuth client. Google Calendar also needs [a few steps in Google Cloud](docs/plans/google-calendar.md#google-cloud-setup-done-by-hand-once).
3. Deploy. Every production build applies pending migrations first.
4. For reminders, call `/api/jobs/send` every minute from a scheduler such as [cron-job.org](https://cron-job.org), with the header `Authorization: Bearer <CRON_SECRET>`. The daily jobs in [`vercel.json`](vercel.json) run by themselves.

## Documentation

- [Product requirements](docs/00-PRD.md)
- [Module specs](docs/README.md)
- [Database design](docs/ERD.md)
