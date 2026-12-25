# New tab extension

A browser extension for Chromium browsers (Helium, Chrome, Edge, Brave, Arc) that replaces the new tab page: the Horizon sky, a clock and other widgets, and the user's Todo and Notes from Lifo. Code: `extension/`; API: `src/app/api/newtab/route.ts`.

## Purpose

- See and check off today's tasks, and keep one note at hand, every time a tab opens.
- Save what you are reading as a task or a note, without leaving the page.
- Look like Lifo, open at once, and work without a connection.
- Cost nothing while the page is just left open.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| XT-01 | Connection | Settings → New tab extension → Connect new tab: name the browser, enter the PIN, copy the code (shown once) into the extension. Connections are listed with their last use and can be revoked | P0 |
| XT-02 | Sync | Tasks and notes sync on open, on return to the page, after a change and with the refresh button; never on a timer | P0 |
| XT-03 | Todo widget | Overdue tasks, today's tasks and the ones finished today; check off; one-line add with Lifo's quick add rules (TD-01). Text without a date means today | P0 |
| XT-04 | Note widget | One chosen or new note per widget (at most 10); checklists tick in place; editing saves by itself. Photos show as a link to Lifo | P0 |
| XT-05 | Layout | Nine positions, three sizes, any order; on narrow windows one column. Export and import as a file | P0 |
| XT-06 | Clock, greeting | 12/24-hour, seconds, date; the greeting uses the Lifo name unless another is set | P0 |
| XT-07 | Search, quick links | Google, DuckDuckGo, Bing, Brave or a custom address with `%s`; links open with keys `1`–`9` | P1 |
| XT-08 | Weather | Now and the next 3 days for a chosen city, from Open-Meteo | P1 |
| XT-09 | Quote, message | A proverb a day; the user's own text | P1 |
| XT-11 | Save from any page | Right-click a page, link or selection: Add to Lifo as task (Inbox, no date, link in the notes) or as note (selection as a quote, then the link). A notification confirms it. Page text is never read as quick add | P1 |
| XT-12 | Address bar | `lifo` + Tab, then a task, with the quick add rules (TD-01); without a date it means today | P1 |
| XT-13 | Agenda and Habits widgets | What is on now, what is next and the rest of today; today's habits can be ticked. Only when allowed while connecting; not in the default layout | P1 |
| XT-10 | Photo background | Unsplash photos instead of the sky (planned) | P2 |

## Business rules

- **Access:** the code opens `/api/newtab` only, which knows tasks and notes, plus today's events (title and time) and habits when the user turned that on while connecting (XT-13). The server checks this. Connections made before 1.1 don't have it; connect again to add it. The code is not a session. Lifo stores its SHA-256. It stops working when revoked, after Forgot PIN, when the account is deleted, and when the email leaves the whitelist.
- **No PIN on the new tab:** this is the one exception to AC-02, chosen by the user when connecting, which itself needs the PIN. Shown tasks, notes, events and habits are stored unencrypted in the browser profile.
- **Sparing the database:** `lifo:active` in Redis changes with every use of Lifo. When it and the day are unchanged since the last answer, the API replies without the database, so Neon can stay asleep. Without Redis every sync reads the database.
- **At most every 30 seconds:** opening several tabs in a row asks once. Refresh always asks.
- **Offline:** changes wait in the browser and are sent in order. Client ids make a repeated add harmless. Each waiting change is stored on its own, so tabs and the worker never overwrite each other. After a revoked code, unsent changes stay and go out after connecting again.
- **Permissions:** `contextMenus`, `activeTab` (the page's title, only after choosing the menu item) and `notifications`, besides `storage` and `favicon`. No access to page content.
- **Text from pages** can't make links, images or checklists in a note; the only link is the page's or the clicked one, shown with its real host.
- **Notes:** typing is kept in the browser at once and sent 10 seconds after the last key, or when the page is hidden or closed. If the note was changed in Lifo meanwhile, both texts are kept: Lifo's stays, the new tab's becomes "… (new tab copy)". A note emptied here goes to Trash.
- **Settings** stay in the browser. The export never contains the code, tasks or note texts.
- **Other services:** Open-Meteo gets the city typed in the search and its coordinates. Site icons come from the browser's own cache.

## Install

1. Create `extension/.env.production.local` with `LIFO_URL="https://your-lifo.example.com"`.
2. Run `pnpm ext:build`. The extension is in `extension/dist`.
3. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick `extension/dist`.
4. Open a new tab. If the browser asks, keep the change.
5. In Lifo: Settings → New tab extension → **Connect new tab**. Paste the code in the new tab's settings (the gear).

After an update, run `pnpm ext:build` again and press Reload on the extensions page, and accept the new permissions if asked. Deploy Lifo first: an older Lifo refuses what a newer extension sends. Keep the folder where it is: the browser ties the settings to its path.

For development, `pnpm ext:dev` rebuilds on every change, against `http://localhost:3000`.

## Acceptance criteria

- [ ] The page works with the network off.
- [ ] A task added on the new tab is in Lifo, and the other way around after a refresh or on return.
- [ ] A page left open makes no request at all.
- [ ] A task added offline is saved exactly once.
- [ ] A note edited in both places loses no text.
- [ ] A revoked code gives no data at the next sync.
- [ ] A connection without the permission gets no events or habits, and can't tick a habit.
- [ ] A task saved from a page is in the Inbox without a date.
- [ ] Text keeps AA contrast over all three skies and on the ground.

`e2e/new-tab.spec.ts` checks these in a real browser. Set `EXT_BROWSER` to a browser's path to run it there, for example in Helium.

## Data

Table `extension_tokens` (see the ERD). Reads and writes `tasks`, `task_lists`, `labels` and `notes`; with the permission also reads `events`, `calendars` and `habits`, and writes `habit_checks`.
