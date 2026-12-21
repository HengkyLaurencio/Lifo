# Implementation plan: Lifo New Tab

A browser extension that replaces the new tab page: Tabliss-style floating widgets over the Horizon sky, with Todo and Notes synced to Lifo. Status: phases 1 to 4 built, phase 5 up to the release, Dec 21, 2026. Current behavior: [modules/09-new-tab.md](../modules/09-new-tab.md).

## Decisions

| Topic | Decision |
| --- | --- |
| Code | New code in `extension/` of this repo. Tabliss is GPL-3.0: it is a reference for behavior, no code is copied |
| Browsers | Chromium only (Helium first, Chrome, Edge, Brave, Arc), one Manifest V3 build, installed with "Load unpacked" |
| Access | No PIN on the new tab. A connection code, created once in Settings with the PIN, opens Todo and Notes only |
| Data | The Lifo database is the source of truth; the extension keeps a copy and a queue |
| When it syncs | On open, on return to the page, on a change, on manual refresh. No timers, no realtime |
| Note conflicts | Both versions are kept: the new tab's version becomes a copy |
| Settings | Per browser, with export/import |
| Look | Floating text, Horizon sky by default. Unsplash comes after v1 |

**Widgets in v1:** clock, greeting, Todo, Notes, search, quick links, weather, quote, message.

**Not in v1:** GitHub calendar, work hours, joke, IP info, literature clock, NBA, custom CSS, solid color/gradient/upload backgrounds, settings sync, Firefox. Custom JS is not possible: Manifest V3 forbids running typed-in code.

## How it fits together

```
extension/ (static page in the browser)
  chrome.storage.local: settings, connection code, last snapshot, queue
        |
        |  POST /api/newtab   Authorization: Bearer <code>
        v
Lifo route handler --> Redis: did anything change? --no--> "unchanged" (Neon stays asleep)
        |yes
        v
shared functions in src/lib/*-db.ts --> withUser() --> Neon
        ^
web Lifo server actions
```

Technology: React 19, TypeScript, Tailwind 4 (as in Lifo), Vite for the build.

New dev dependencies: `vite`, `@tailwindcss/vite`, `@types/chrome`, `@fontsource-variable/figtree`. The font is bundled because `next/font` only exists inside Next.

## API contract

One route, `src/app/api/newtab/route.ts`, `POST` only. The JSON body is a zod discriminated union on `op`.

| `op` | Fields | Does |
| --- | --- | --- |
| `sync` | `version`, `day`, `timezone` (from the last snapshot), `noteIds` (max 10), `force?` | Returns `{ unchanged: true }` or a snapshot |
| `add-task` | `id`, `at`, `text` | The same parser and rules as quick add in Lifo |
| `set-done` | `id`, `done` | `markTaskDone()`, including recurring tasks |
| `save-note` | `id`, `base`, `title`, `body`, `copyId`, `sent?` (earlier texts whose answer never arrived) | Saves, or keeps both on a conflict |
| `list-notes` | none | `{ id, title }` of the latest 200 notes, for the note picker |
| `disconnect` | none | Deletes this connection |

Every write also takes `noteIds` and answers with a fresh snapshot, so it needs no second call.

```ts
type Snapshot = {
  version: string | null   // the Redis marker; null = no Redis, always read the database
  day: string              // today in the account's time zone, "2026-12-21"
  timezone: string
  name: string             // nickname or first name, for the greeting
  tasks: { id: string; title: string; dueDate: string | null; dueTime: string | null; priority: number; done: boolean }[]
  notes: { id: string; title: string | null; body: string; updatedAt: string }[]  // a requested note that is missing was deleted
}
```

`tasks` holds top-level tasks that are overdue, due today or checked off today, at most 100, archived lists left out (the same rule as Today).

| Status | Meaning | The extension |
| --- | --- | --- |
| 200 | Done | Replaces its copy |
| 400 | Invalid input | Drops the queued item and shows the reason |
| 401 | Code unknown or revoked | Deletes the code and the snapshot, keeps unsent changes, asks to connect again |
| Network error, 5xx | Not saved | Keeps the queue, tries again on the next open |

### Rules that must hold

1. **Neon sleeps while nothing changed.** `lifo:active` in Redis is already updated after every Lifo page and action. `sync` answers `unchanged` when the stored marker equals `version` and `day` is still today in `timezone`. The extension sends `force` after connecting and after choosing another note. This check runs before the code is looked up; the answer holds no user data.
2. **Marker first, data second.** Read the marker, then the database. A write commits, sets a new marker, then reads. The other order can miss a change for good.
3. **A revoked code stops at the next sync.** Revoking runs through `requireUnlocked()`, which moves the marker, so the next sync reaches the database and gets 401. Forgot PIN and account deletion happen in an auth hook, so they call `markActive()` themselves.
4. **Replays are safe.** `add-task` uses the client `id` with `onConflictDoNothing()`. `save-note` succeeds without a second write when the server already has the same text, and `copyId` prevents a second copy.
5. **Only Todo and Notes.** The code is not a session. No other route accepts it.

### Note conflicts

`save-note` locks the row (`for update`) and compares `updated_at` with `base`, in milliseconds.

| Server state | Result |
| --- | --- |
| Same as `base` | Saved |
| Changed, but it holds one of the `sent` texts | Saved: that was this same edit |
| Changed, but the text equals what is sent | Success, nothing written |
| Changed, different text | The server note stays; the sent text becomes a new note, "{title} (new tab copy)" |
| Deleted | The sent text becomes a new note, so nothing is lost |

An emptied note goes to Trash, as in the web app.

## Phase 1: connection and API (Lifo)

**Goal:** a code created in Settings can read and write tasks and notes, and nothing else.

1. **Schema.** `extensionTokens` in `src/db/schema/auth.ts`: `id`, `userId` (cascade), `name`, `tokenHash` (unique), `lastUsedAt`, `createdAt`. No row-level security, like `sessions`: it is read before the user is known. Run `pnpm db:generate`; the change only adds a table.
2. **Redis marker.** In `src/lib/send-gate.ts`, `markActive()` returns the value it wrote and a new `readActive()` reads it. Both return null without Redis or on an error.
3. **Shared functions.** Move the database part of `quickAddTask` to `addQuickTask()` in `src/lib/todo-db.ts`, and that of `saveNote` to a new `src/lib/notes-db.ts`. The server actions keep `requireUnlocked()` and `refresh()`. Behavior in the web app and the Assistant does not change.
4. **Codes.** `src/lib/newtab.ts`: create (32 random bytes, prefix `lifo_nt_`; only the SHA-256 is stored), look up, revoke, build a snapshot. The lookup also requires that the account is not deleted, has a PIN and is still in `allowed_emails`. `lastUsedAt` is written at most once a day.
5. **Route.** `src/app/api/newtab/route.ts` as in the contract. No CORS headers: the extension has host permission, other sites stay blocked. Responses are `Cache-Control: no-store`.
6. **Settings.** A "New tab extension" card: name the browser ("Helium"), enter the PIN (`PinInput` and `checkPin()`, as in Export), copy the code shown once. Below it, the connections with name, last used and Revoke.
7. **Revoking.** In the session hook of `src/lib/auth.ts`, Forgot PIN and account deletion delete the user's codes and call `markActive()`.
8. **Export.** Codes stay out of the data export, like the other auth secrets.

**Tests** (`src/app/api/newtab/route.db.test.ts`, `src/lib/newtab.test.ts`): no, wrong and revoked code; another user's task and note; every row of the conflict table; replayed add and save; done on a recurring task; `unchanged` never touches the database; a new day does. The existing tests stay green.

**Done when** `curl` with a code can sync, add and check off a task locally, and revoking gives 401.

## Phase 2: extension base

**Goal:** a new tab in Helium shows the Horizon sky, the clock and the greeting, with working settings.

1. **Check Helium first.** Load a one-page extension that overrides the new tab. If Helium blocks it, stop and decide before building on it.
2. **Build.** `extension/vite.config.mts`, `index.html`, `src/`. The config writes `manifest.json` from `LIFO_URL`: `chrome_url_overrides.newtab`, permissions `storage` and `favicon`, host permission for `LIFO_URL` only. Scripts: `ext:dev`, `ext:build`.
3. **Repo settings.** Ignore `extension/dist` in Git and ESLint; add `extension/**/*.test.ts` to `vitest.config.mts`. `tsconfig.json` already includes the folder.
4. **Styles.** Import `src/app/globals.css` and set `--font-figtree` to the bundled font; add `@source` for the shared components used.
5. **Sky.** Move `Ridges` and the sky markup from `landscape.tsx` to a file without `next/navigation`; Lifo and the extension both use it. The mood comes from `moodIn()`, set before the first render, because Manifest V3 blocks inline scripts. The mountains sit at the bottom of the window.
6. **Widget frame.** Nine positions (top/middle/bottom × left/center/right), several widgets each, ordered. Settings per widget: position, size, and its own options. Phone-width windows stack in one column.
7. **Readable text.** Widgets over the sky use `--sky-ink`; the bottom row sits on the dark ground and uses white (`onGround`). A long list scrolls inside its widget instead of running into the ridges.
8. **Settings panel.** A gear button opens a side panel: add, remove, reorder and configure widgets; connect to Lifo; export/import. The export holds settings only, never the code, tasks or notes. An import is validated with zod before it replaces anything.
9. **Clock and greeting.** 12/24-hour, seconds and date options; `greeting()` from `src/lib/format.ts`. They tick locally.

**Tests:** settings validation and migration, export without secrets; Playwright with the built extension in Chromium: opens, survives a reload, moves a widget, all three skies.

**Done when** the page works in Helium and Chrome with the network off.

## Phase 3: sync, Todo and Notes

**Goal:** a change on either side reaches the other, online or after being offline.

1. **Sync client** (`extension/src/sync.ts`). Shows the stored snapshot, then syncs on open and on `visibilitychange` to visible, at most once every 30 seconds. The refresh button sends `force`. `navigator.locks` lets one tab sync at a time; `chrome.storage.onChanged` updates the other tabs.
2. **Queue.** Changes are stored first, then sent in order. A failed send stays queued and the widget shows "Saved offline". Pending changes are applied on top of each new snapshot, so an answer never undoes what was just typed.
3. **Connect.** Paste the code; the first `sync` confirms it.
4. **Todo widget.** Overdue and today's tasks, checkbox, one-line add with a hint ("pay bill tomorrow 2pm #work"), link to Lifo. A task added for another day confirms with its date instead of disappearing silently.
5. **Notes widget.** Pick a note or create one, one note per widget, several widgets allowed. Reading uses the shared `Markdown` component with working checklists; clicking edits the text. Photos need a Lifo session, so they show as a "Photo in Lifo" link.
6. **Saving notes.** Every keystroke goes to local storage. It is sent 10 seconds after the last one, or when the page is hidden or closed (`fetch` with `keepalive`; above its 64 KB limit it waits for the next new tab).

**Tests:** queue order, replay, rejected item, merging pending changes; Playwright against the dev server: add on the new tab → visible in Lifo, change in Lifo → visible after returning, offline add → sent once, note conflict → both notes exist, revoke → asks to connect. One test leaves the page open and idle and expects zero requests to Lifo.

**Done when** all of the above pass and a real note survives editing in two places.

## Phase 4: the other widgets

| Widget | How | Outside service |
| --- | --- | --- |
| Search | Google, DuckDuckGo, Bing, Brave or a custom URL with `%s` | The chosen engine, on submit |
| Quick links | Name, URL, icon from the browser's own favicon cache; keys `1`–`9` when no field has focus | None |
| Weather | Open-Meteo: search a city, °C/°F, now plus 3 days. Fetched on open when older than 30 minutes; the last result shows offline | Open-Meteo gets the coordinates |
| Quote | A bundled list, one a day | None |
| Message | Free text | None |

Only `http:` and `https:` links are accepted, in quick links and in the custom search URL.

**Tests:** URL validation, search URL building, weather parsing and cache age, the quote of the day.

**Done when** each widget works, and a failing service leaves the rest of the page intact.

## Phase 5: release v1

1. Accessibility: keyboard only, screen reader names, reduced motion, 44px targets, AA contrast on all three skies.
2. Docs: `docs/modules/09-new-tab.md`, `extension_tokens` in `docs/ERD.md`, the PRD module map and its Security row (the new tab is the one exception to the PIN), a change log line, install steps in `README.md`.
3. Deploy Lifo first. `vercel-build` runs the migration.
4. Build with the production `LIFO_URL`, load it in each browser, connect each one with its own code.
5. Use it for a few days, then check in the Neon console that compute still scales to zero.

**Rollback:** remove the extension and revoke its code. The new table can stay unused; Lifo does not depend on it.

## Later: Unsplash backgrounds

Topic, one photo a day, photographer credit, a dimming overlay for contrast, Horizon as the fallback. Needs a free Unsplash access key, entered in the settings panel and left out of exports. Check Unsplash's API guidelines when building it.

## Order and pull requests

One branch and pull request per phase, in order. Phase 1 can go to production alone because nothing in the web app depends on it. Before each merge: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:db`, `pnpm e2e`, and `pnpm ext:build` from phase 2.

## Needed from the owner

| When | What |
| --- | --- |
| Phase 1 | Confirm `KV_REST_API_URL` and `KV_REST_API_TOKEN` are set in Vercel; without them every sync wakes Neon |
| Phase 2 | The production URL of Lifo |
| Phase 5 | Load the extension in each browser and, if wanted, set the browser to open the new tab page on startup |

## Known limits

- **Privacy:** visible tasks and notes are stored unencrypted in the browser profile. Anyone using that profile can read them, and the code gives access to Todo and Notes until it is revoked.
- **Standby:** a change made on the phone shows only after returning to the page or pressing refresh.
- **Wake-ups:** the marker moves on any Lifo use, so some syncs read the database although Todo and Notes did not change.
- **Keyboard:** the browser puts the cursor in the address bar on a new tab; number keys work after clicking the page.
- **Updates:** a new version needs `pnpm ext:build` and Reload on the extensions page. Keep the folder in place: Chromium ties the stored settings to its path.
