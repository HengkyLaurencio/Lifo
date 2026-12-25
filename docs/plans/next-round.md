# Implementation plan: next round

Clearer money, a backup that can be restored, and saving from the browser. Status: built on branch `feat/next-round`, Dec 25, 2026; not deployed yet.

**Built in one session, by one lead and four agents working at the same time.** The first half of this file says how the work is split; the second half specifies each feature.

The money and backup parts build proposals N1, N2, N4, N5 and N6 of the [app review](app-review.md#3-proposed-new-features). N3, the weekly review, is already live.

## Scope

| Area | What | IDs | Size | Built by |
| --- | --- | --- | --- | --- |
| A | Safe to spend, 30-day cash flow | FN-27, FN-29 | M | Agent A |
| B | Balance check, statement import that remembers | FN-28, FN-12 | M | Agent B |
| C | Restore a backup, backup reminder | AC-29, AC-30 | L | Agent C |
| D | Extension: save from any page, `lifo` in the address bar, events and habits | XT-11, XT-12, XT-13 | L | Agent D |
| E | Assistant: Paid/Skip and full task edits | AI-03 | S | Lead |

**Not planned:** drafts from phone notifications and a Telegram bot (dropped by the user, Dec 25, 2026), a native app, a home-screen widget, more Spaces, bank APIs, balances on the new tab.

## Decisions

Answered by the user on Dec 25, 2026. Settled: the session doesn't ask again.

| # | Question | Answer |
| --- | --- | --- |
| D1 | What is a balance adjustment? | An ordinary expense or income in "Other", with the note "Balance adjustment". The missing money was usually spent and not logged, so it belongs in the report. It can be edited, recategorized and deleted like any transaction |
| D2 | Does money saved toward goals count as safe to spend? | No, it is subtracted |
| D3 | Until when must the money last? | The next recurring income after today, at most 31 days ahead. Without one: the end of the month |
| D4 | Where does a task saved from a web page go? | The Inbox, without a date. It doesn't show on the new tab, which lists only today's and overdue tasks; the confirmation says "Saved to Inbox" |

---

## The session

```
1. Foundation (lead)  ->  2. Agents A, B, C, D + area E (lead)  ->  3. Bring together (lead)  ->  4. Hand over
       alone                        at the same time                        alone                    user
```

### Before starting

- The database is ready: `.env.local` is the development database (confirmed by the user), and `.env.test.local` names the same one. Migrations, `pnpm test:db` and `pnpm e2e` may use it without asking. Nothing to set up.
- `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm test:db` pass on `main`. Anything already failing is written down first, so it isn't blamed on this work.

### 1. Foundation (lead, alone)

Everything two areas would otherwise both touch, finished and committed before any agent starts.

1. Branch `feat/next-round` from `main`.
2. **One migration for all areas**, made with `pnpm db:generate`:

   | Column | For |
   | --- | --- |
   | `wallets.statement_format` (jsonb, null) | B |
   | `user_settings.last_export_at` (timestamp, null) | C |
   | `extension_tokens.shows_agenda` (boolean, not null, default false) | D |

   Plus `backup` in `NOTIFY_TYPES` and its column default. Every column is new and optional, so the deployed version keeps working.
3. Run it once with `pnpm db:migrate`, which reads `.env.local`. That covers the tests too. Production is migrated by the deploy, never by hand.
4. Let one database test file run alone. `vitest.config.mts` loads the test database only when an argument is exactly `db.test`, and that argument runs all of them. Accept a path that ends in `.db.test.ts` too, but not the `--exclude` pattern of `pnpm test`, which must keep working without a database.
5. `pnpm typecheck` and `pnpm test` pass. Commit.

### 2. Four agents at the same time

Start all four in one message, as background agents in this same folder. No worktrees: each would need its own install and environment files, and since no two agents share a file there is nothing to merge.

**File ownership.** An agent changes only its own files and may read everything.

| Agent | Changes only |
| --- | --- |
| A | `src/lib/cash-flow.ts`, `src/lib/cash-flow-db.ts` and tests (new); `src/app/(app)/page.tsx`, `today-client.tsx`; `finance/page.tsx`, `finance/parts.tsx`; `e2e/cash-flow.spec.ts` (new) |
| B | `finance/actions.ts`, `finance/wallets.tsx`, `finance/import-statement.tsx`, `finance/transactions/page.tsx`, `finance/debts/actions.ts`; `src/lib/finance-db.ts`, `finance.db.test.ts`, `statement.ts`, `statement.test.ts`; `e2e/balance-import.spec.ts` (new) |
| C | `src/app/api/restore/` (new), `src/app/api/export/route.ts`; `src/lib/restore.ts`, `src/lib/unzip.ts` and tests (new); `jobs.ts`, `jobs.db.test.ts`, `notify.ts`, `notify.test.ts`, `notify-db.ts`; `settings/data-settings.tsx`, `settings/notification-settings.tsx`; `e2e/restore.spec.ts` (new) |
| D | `extension/**`; `src/app/api/newtab/**`; `src/lib/newtab.ts`, `newtab-db.ts`, `newtab.test.ts`, `todo-db.ts`, `todo.db.test.ts`; `settings/new-tab-settings.tsx`, `settings/actions.ts`; `e2e/new-tab.spec.ts` |
| Lead | `src/lib/ai/**` (area E); `src/db/**`, `drizzle/**`, `settings/page.tsx`, `docs/**`, `package.json`, and anything not listed |

Short paths are under `src/app/(app)/` for `finance/` and `settings/`, and `src/lib/` for bare file names.

**Every agent gets this brief**, with its area filled in:

> Build area X of `docs/plans/next-round.md`. Read `CLAUDE.md`, your section and the module docs it names first.
> - Change only the files listed for you. If you need another file changed, don't: put the exact change in your report.
> - Other agents are working in this folder. Ignore errors in files that aren't yours, and never revert or reformat them.
> - Reuse the existing helpers, components and tokens. No new dependency, color or migration.
> - Write the tests in your section. Run only your own: `pnpm vitest run <files>`. Write the E2E file but don't run it.
> - No commit, branch switch, dev server, build or full test run. Those belong to the lead.
> - Report: files changed, tests run with their result, changes needed elsewhere, anything skipped or unsure, and the lines for the docs.

**Meanwhile the lead** builds area E, then reads each report and diff as it arrives. An agent with an open point is continued, not replaced, because it still has its context.

### 3. Bring together (lead, alone)

1. Wait for all four. Apply the changes they asked for in files outside their lists.
2. `git status`: every changed file belongs to an area.
3. Read the full diff. Look hardest at the three places where a mistake exposes or breaks data: ownership checks in Restore, `shows_agenda` in the new tab API, and the locked balance calculation.
4. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:db`, `pnpm build`, `pnpm ext:build`.
5. `pnpm e2e`. It uses one worker and port 3000, which is why only the lead runs it. Run the four area files first, then everything. `new-tab.spec.ts` needs `EXT_BROWSER` set to Helium.
6. Look at Today, Finance, Settings and the new tab in the browser: light and dark, desktop and phone width.
7. Update the docs (table at the end). One commit per area.

A failure goes back to the agent that built that area when it is more than a small fix. Fixes to different areas can run at the same time, under the same file rules.

**If the session runs short:** areas don't depend on each other. Leave out an unfinished one by not committing its files, and say so. Drop C first (largest, and the one that must not be rushed), then XT-13. An unused column does no harm.

### 4. Hand over (user)

Not part of the session, because each needs the user:

- **Merge and deploy**, only after the user says so. Lifo goes first, then the new extension build.
- **Extension by hand** in Helium: the right-click menu, `lifo` + Tab, and connecting again with events and habits on.
- **Restore by hand:** a real export, restored into the development database from `.env.local`.
- **Google Calendar with a real account**, at any time; nothing above waits for it. See [the checklist](#google-calendar-checklist-ag-11).

### Done when

- [ ] All commands of step 3 pass, or a failure that was there before is named
- [ ] Every test listed below exists
- [ ] An old extension still works against the new API
- [ ] A page left open on the new tab still makes no request
- [ ] Docs match what was built

---

# Specifications

## Area A: safe to spend and cash flow

### Shared: `src/lib/cash-flow.ts` (pure)

`upcoming(items, charges, from, to)` returns dated money movements for active recurring items:

- Every pending charge, with the charge's own amount. An overdue one counts on `from`.
- Every billing date from `nextBillingDate` up to `to`, stepped with `nextBillingDate()`.
- A date that already has a charge counts once, whether pending, paid or skipped.

Both features use it, so they can never disagree about which bills are ahead. The Today query now reads only the oldest pending charge per bill (`min(dueDate)`); it needs all of them. The queries both pages share go in `cash-flow-db.ts`.

### Safe to spend (FN-27)

```
  balances of active accounts, credit cards left out
− bills up to the horizon (D3), overdue ones included
− what is owed on credit cards
− debts "I owe" due up to the horizon
− money saved toward active goals kept in those accounts (D2)
= safe to spend
```

- Recurring transfers are left out: moving money doesn't spend it, and card debt is already subtracted.
- Expected income is not added. It only sets the horizon.
- Below zero, the row reads "Short by IDR …" instead of a negative amount.

**Steps**

1. `safeToSpend()` in `cash-flow.ts` returns the total, the horizon and each part.
2. Today: one row in `MoneyCard` (`today-client.tsx`) under the balance: "Safe to spend until Dec 31". It hides with the card's eye and with "Hide balance" (AC-17).
3. Tapping it opens a dialog with the parts, each linking to its Finance section.
4. The same row on the Finance overview.

### Cash flow (FN-29)

1. `cashFlow()` in `cash-flow.ts`: the balance per day for the next 30 days, and the lowest day.
   - Starts at the balances of active accounts without credit cards.
   - Adds income, and subtracts bills paid from those accounts and debts due. Debts owed to the user are left out: they may not arrive.
   - A bill charged to a credit card is not subtracted. The card's current debt leaves on its `dueDay`; a card without one is named under the chart as not included.
   - A transfer between two of these accounts changes nothing.
2. A "Next 30 days" card on the Finance overview: a step line in the existing tokens, the lowest point marked, and "Lowest: IDR 320,000 on Jan 24".
3. A list of the movements below it. It is also the chart's text version for screen readers.
4. A lowest point below zero uses `--negative` and says so in words.

It shows only what is planned, not daily spending. The card says "Before everyday spending".

### Tests

- **Unit:** the 31st in short months; weekly and yearly items; overdue plus next charge; a paid charge not counted again; no income; income tomorrow; paused items; a card without a due day; goals in an archived account.
- **Database:** several unpaid charges of one bill all count; another user's bills never do.
- **E2E:** the row and its dialog on Today; Hide balance masks both; the lowest day on Finance.

---

## Area B: balance check and import

### Balance check (FN-28)

1. **Action** `adjustBalance(walletId, realBalance, id)` in `finance/actions.ts`:
   - Lock the wallet row and compute the balance inside the transaction, never from the client.
   - Difference 0: nothing is saved, answer "Already right".
   - Otherwise save one transaction for the difference, dated today, through `withBudgetAlert()`. The client-made `id` makes a repeated tap harmless.
   - Category "Other" of the right kind. Create it when missing, by generalizing `debtCategory()` in `debts/actions.ts`.
2. **UI** in the account detail (`wallets.tsx`): a "Check balance" button, one amount field, and a live line "IDR 45,000 less than Lifo has". Save shows an Undo toast.
3. For a credit card the field asks "How much do you owe?" and the sign is turned around.

The opening balance never changes, so earlier months of the net worth trend stay as they were.

**Tests:** adjust up, down and by zero; a card; the same id twice; another user's account refused; the budget alert fires. E2E: check a balance, see the total change, Undo.

### Statement import that remembers (FN-12)

**Data:** `wallets.statement_format` holds the header names of the date, amount, description and type columns, the date format, and `positiveIsSpending`. `statementHints()` returns it with the hints. Header names rather than positions, so a moved column still works.

**Steps**

1. Pick the account first; today it comes after the columns. If its saved headers are all in the file, use them and show "Same columns as last time · Change". Otherwise guess as now.
2. A successful import saves the format on the account, in the same transaction.
3. `guessCategory(description, type, payees, history)` in `statement.ts`, pure, in this order:
   1. A payee whose whole name appears in the description, longest first: its default category, and the row gets that payee.
   2. The most recent transaction with the same description once digits and extra spaces are removed.
   3. The category chosen in the dialog, as now.
4. `statementHints(walletId)`: a server read of the last 12 months' descriptions with their categories, so the preview can guess on the device.
5. The preview shows the category of each row, first 50 rows, each with a select. Changing one also changes rows with the same cleaned description.
6. `importStatement()` takes an optional `categoryId` and `payeeId` per row. Each distinct one is checked for ownership and kind, because foreign keys ignore row-level security.

Duplicate detection stays as it is: category and payee are not part of the key.

**Tests:** headers in another order; a missing header falls back; whole-word payee match ("Gojek" yes, "Go" in "Good" no); income never gets an expense category; another user's category refused; the same file twice adds nothing.

---

## Area C: a backup you can use

### Restore (AC-29)

Settings → Data → **Restore from a backup**. It adds what is missing and never changes or deletes anything.

**Flow:** pick the ZIP → PIN → preview ("412 transactions, 38 notes; 1,204 already here") → Restore.

**How it is sent.** Vercel accepts [4.5 MB per request](https://vercel.com/docs/functions/limitations), so photos can't travel with the data:

1. The browser reads the ZIP itself (`DecompressionStream("deflate-raw")`; `zipStream()` writes only stored and deflated entries) and takes `data.json`.
2. `POST /api/restore` with `data.json` gzipped and `dryRun` true or false. The server limits both the compressed and the unpacked size.
3. All rows go in within one transaction: everything or nothing.
4. Then one request per photo. A lost connection means running it again; what is there is skipped.

**Rules**

| Case | Handling |
| --- | --- |
| `user_id` in the file | Ignored; always the signed-in user |
| Same id already here | Skipped |
| Inbox, default calendar | Mapped to the existing one |
| Category, label or payee with the same name | Mapped to the existing one, so a new account's defaults don't double |
| A reference to a row that is not the user's | Optional: cleared. Required: the row is skipped and counted. Checked by reading ids under row-level security |
| Google calendars and their events | Left out; connecting Google brings them back |
| Settings, notifications, usage events, Assistant log | Left out |
| File from a newer Lifo, or not a Lifo export | Refused before anything is written |

**Steps**

1. Add `version: 1` to `data.json` in `/api/export`. Files without it are read as version 1.
2. `src/lib/unzip.ts` reads the ZIP in the browser. `src/lib/restore.ts`: one zod schema per table and the insert order. Accounts, categories and payees come first, then goals and debts, then transactions, then splits and charges. Tasks before subtasks and labels; a task and its event point at each other, so that link is set last.
3. The route, with `checkPin()` as in the export.
4. Rebuild all reminders with the existing `rescheduleReminders()`, then `markActive()`.
5. The dialog, next to `ExportData` in `data-settings.tsx`.

**Limit:** ids are kept, so a backup can't be copied into a second account in the same database while the first still has the rows. Those rows are reported as skipped.

A test like `export-tables.test.ts` checks that every exported table is either restored or listed as left out, with the reason.

### Backup reminder (AC-30)

- `user_settings.last_export_at` is set when an export starts.
- The daily job (`runBills`) adds one notification when the last export, or the account's start, is over 30 days ago; at most one every 30 days. It opens Settings → Data.
- The type `backup` gets its own switch and its own target in `notificationHref()`.

### Tests

- **Database:** export, erase, restore, and compare every table; restore twice adds nothing; a file with another user's ids changes nothing of theirs; a broken row rolls everything back; a paid bill stays paid.
- **Unit:** the ZIP reader against `zipStream()` output; a cut-off file; a file that unpacks too large.
- **By hand:** a real production export into the dev database.

---

## Area D: the extension

One agent builds both parts, because they share the queue, the API contract and the manifest. Start with "Save from any page".

### Save from any page (XT-11, XT-12)

- **XT-11** Right-click on selected text, a link or the page: **Add to Lifo as task** or **Add to Lifo as note**.
- **XT-12** `lifo` + Tab in the address bar, then `buy milk tomorrow` + Enter. Same quick add rules as the Todo widget.

| | Task | Note |
| --- | --- | --- |
| Title | Selected text, else the page title | Page title |
| Body | The link | Selected text as a quote, then the link |
| Date | None; goes to the Inbox | – |

Page text is **never** read by the quick add parser: a page that says "tomorrow" or "#1" must not set a date or make a label.

**Steps**

1. **Manifest** (`extension/vite.config.mts`): permissions `contextMenus`, `activeTab` and `notifications`; `omnibox.keyword`; a module service worker. No access to page content is requested: `activeTab` gives the page title only [after the user picks the menu item](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab).
2. **Build:** a second entry, `background.ts`, with the fixed name `background.js`.
3. **API:** a new op `save-task` in `src/lib/newtab.ts`: `{ id, title, notes, noteIds }`. `addPlainTask()` in `todo-db.ts` saves it in the Inbox without parsing. Notes reuse `save-note` with `base: null`, so they need no server change.
4. **Queue:** `save-task` joins `Change` in `queue.ts`. `applyQueue()` treats every unknown op as a note today, so it needs its own branch.
5. **Worker:** listeners at the top level. Each event calls `loadStore()` first, because a sleeping worker misses the broadcasts of open tabs and would write back an old queue. Then it queues and sends through `sync.ts`.
6. **Messages:** `sync.ts` calls `toast()`, which needs a page. Pass the message function in: a toast on the page, a system notification in the worker ("Saved to Inbox" for a task, "Saved to Notes" for a note, "Saved, will be sent later", or "Connect Lifo first").
7. Only `http` and `https` links are kept. Titles are cut to 500 characters.

Offline works as for the widgets: the change waits, and the client id makes a repeated send harmless. Deploy Lifo before the new extension build; the old extension keeps working.

**Tests**

- **Unit:** what is built from a selection, a link and a page; `applyQueue()` with `save-task`; two changes queued from the worker and a tab both survive.
- **Database:** the op twice saves once; "tomorrow #work" stays plain text.
- **E2E:** Playwright can't open the browser's own menu, so trigger the handler in the service worker. Try the real menu and the address bar by hand in Helium.

### Next events and habits (XT-13)

The connection code opens Todo and Notes only, and that is what the user agreed to with the PIN. More data needs a new yes.

1. **Data:** `extension_tokens.shows_agenda`, false for every existing connection. `readCode()` returns it.
2. **Connect dialog:** a switch "Also show today's events and habits, without a PIN", off by default. Existing connections stay as they are; connect again to add it.
3. **API:** `sync` gets an optional `agenda: true`. When the connection allows it, `snapshot()` adds today's occurrences (`occurrencesBetween()`: title, time, all-day; no location or notes) and today's habits (`habitsWithDays()`, `scheduledOn()`). Otherwise it answers normally and leaves them out.
4. A new op `set-habit` (`id`, `day`, `done`) through `setDone()` in `habits-db.ts`, refused when the connection doesn't allow it.
5. **Widgets:** "Agenda" (now and next, then the rest of the day) and "Habits". Added by hand, not part of the default layout. Without permission they say how to connect again.
6. Adding one of them forces a sync; otherwise "nothing changed" would leave it empty.
7. The current event is worked out from the saved answer with `useNow("minute")`. No extra requests: a page left open still asks for nothing.

Money stays off the new tab.

**Tests:** without permission no data, for reading and for ticking; an old connection keeps working; an old extension gets the answer it knows; an event past midnight; a habit ticked offline twice; an idle page makes no request.

---

## Area E: Assistant (AI-03)

Both tools go in `src/lib/ai/tools.ts` and follow the existing propose → Confirm → Undo pattern.

1. **`resolve_bill`**: recurring id, due date, paid or skipped. The date must be one that `list_recurring` returns (`unpaid` or `nextDate`), and `canConfirm()` must allow it.
   - `execute` calls `resolveCharge()` and stores the returned `chargeId`; `undo` calls `undoCharge()`.
   - The card shows name, amount, account and date.
2. **`update_task`**: title, notes, date, time, priority, list, labels, reminder. Only what is passed changes.
   - `taskForm()` gives the current form, `updateTask()` saves it, and Undo writes the old form back.
   - If the task changed after the card was made, Confirm changes nothing and says so, as for the other edits.

**Tests** (`tools.db.test.ts`): pay and undo; skip and undo; a date that isn't open is refused; a task edit keeps the untouched fields; a stale card changes nothing.

**Still left out:** streaming replies, edits of goals and debts, managing lists and labels.

---

## Google Calendar checklist (AG-11)

For the user, by hand. No code unless something fails. Do the setup in [google-calendar.md](google-calendar.md#google-cloud-setup-done-by-hand-once), then use a separate test calendar and check:

1. Connect, pick calendars, and see their events in Agenda.
2. Add, change and delete an event in Lifo, and see it in Google. Then the other way around.
3. Delete an event in Lifo, then Undo.
4. Change the same event in both places before a sync.
5. Change a repeating event with "This and following".
6. Block time for a task in a Google calendar, then delete the task.
7. Disconnect and connect again: no duplicates.

Each failure becomes a failing test first, then a fix.

---

## Risks

| Risk | Handling |
| --- | --- |
| Two agents change the same file | The ownership table; the lead checks `git status` before anything is committed |
| One agent's half-finished edit breaks another's test run | Agents run only their own test files; full runs wait for step 3 |
| An agent reports success that isn't there | The lead reads the diff and runs every check again |
| Safe to spend looks more exact than it is | The dialog shows every part and says "before everyday spending". It depends on correct balances, which is why Balance check ships with it |
| A crafted backup reaches another user's data | `user_id` is never read from the file; every reference is checked under row-level security |
| The extension's new permissions disable it until accepted | Say so in the release note. Unpacked builds only need Reload |
| Neon wakes up more often | The extension adds no timers and keeps the "nothing changed" answer |

## Docs to update when built

| Area | Files |
| --- | --- |
| A, B | `04-finance.md`, `01-today.md` (Money card), `ERD.md` |
| C | `07-account-settings.md`, `ERD.md` |
| D | `09-new-tab.md` (features, access rule), `ERD.md`, the PRD's security row, `/privacy` |
| E | `08-assistant.md` ("Not built yet") |
| All | A line in the PRD change log; this file's status |
