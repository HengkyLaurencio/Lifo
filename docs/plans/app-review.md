# Lifo: full app review and development plan

Reviewed December 23, 2026, on `main` at `4efcd24`. Line numbers refer to that commit.

**Fix progress**: one commit per item, with the item's ID in the commit message. The items that waited for a decision are on branch `feat/review-decisions`.

| Level | Done | Open |
|---|---|---|
| P0 | FIN-01 | |
| P1 | FIN-02, FIN-05, FIN-06, NTF-01, NTF-02, NTF-03, OFF-01, OFF-02, OFF-03, OFF-04, OFF-05, SEC-01, SEC-02, SEC-03, SEC-06, QLT-02, QLT-04, FIN-03, FIN-04, QLT-01, OFF-09 | |
| P2 | FIN-07, FIN-08, FIN-09, FIN-10, FIN-11, FIN-12, FIN-13, FIN-14, FIN-16, NTF-04, NTF-05, NTF-06, NTF-07, OFF-06, OFF-08, SEC-04, SEC-05, TDO-01, TDO-02, TDO-03, TDO-04, AGD-03, AGD-04, AGD-05, AGD-06, NOT-02, SRC-01, AI-1, AI-2, AI-3, AI-4, PRF-01, PRF-02, PRF-03, PRF-04, PRF-05, PRF-07, QLT-03, AGD-01, FIN-15, UX-01 | |
| P3 | FIN-17, NTF-08, OFF-07, SEC-07, TDO-05, AGD-02, NOT-01, SRC-02, AI-5, PRF-06, UX-02, UX-03, UX-04, QLT-05, QLT-06 except the screenshots | QLT-06 screenshots (need a signed-in app) |

**Decided December 23, 2026**

- SEC-03, rest: a push device belongs to its session and goes with it, also when the session is signed out from another device or expires. A device registered before this joins its session the next time Lifo opens there. Migration `0013`.
- FIN-03: a bill's transaction in Trash keeps its link, so restoring it makes the bill paid again. Transactions deleted before migration `0014` have already lost it.
- FIN-04: net worth subtracts what is left of the debts you owe. Money owed to you is shown next to it, not counted. Debts have no start date, so the trend counts one from the day it was added.
- FIN-15: every bill that passes unpaid waits as its own charge, the oldest shown first. The first daily run adds the bills that were held back until now. Resuming a paused bill skips the time it was paused.
- AGD-01: an imported series keeps its own time zone. Migration `0015`; events imported earlier get it with the next daily sync.
- QLT-01: Lifo's own `error_log`, without messages, content or users, shown under Settings, App errors. Migration `0016`. Errors that only happen in the browser are not in it.
- UX-01: the floating button was removed on phones, then brought back on December 24, 2026: quick access to the chat matters more than the amounts it can cover until you scroll.

**Suspected findings that were checked**

- OFF-08, second part: true. A restarted service worker fetched all 8 offline pages again (16 requests instead of 8 in the test).
- Erasing an account that has tasks: not a bug. The database deletes it as it is, checked with a real delete. The change made for it was removed; the test stays.
- Saving twice with Ctrl+Enter: the handler had no guard, so holding the keys could save again. A save in progress now blocks the next one. Not reproduced in a browser.
- PRF-07: the size part is fixed. The Vercel limit itself was not reproduced; the export is now streamed, so it no longer depends on it.

**Performance, before and after**

| Item | Before | After | How |
|---|---|---|---|
| PRF-01, JavaScript per page (gzip) | Today 316 KB, Todo 310 KB, Finance 305 KB, Notes 303 KB | 288 KB, 281 KB, 286 KB, 271 KB | Measured from the build output |
| PRF-02, queries for setup, last week and bills on Today | 11 | 4 | Counted in the code, not timed |
| PRF-03, text loaded for the Notes list, worst case | 200 × 100,000 characters | 200 × 2,000 | Calculated |
| PRF-04, statements to finish 200 tasks | about 1,200 | about 6 | Counted in the code, not timed |
| PRF-05, forms mounted in a list of 300 transactions | 300 | 0, or 1 while open | Counted in the code |
| PRF-07, export with 3,000 transactions and 30 photos | 12.7 MB | 4.7 MB | Measured with generated data |

**Found while running the E2E tests**

- OFF-09 (P1, fixed): closing or leaving the page within about 200 ms of saving lost the entry without a message. Next.js throws from `refresh()` when the browser is gone, and inside a database transaction that cancelled the save. Reproduced with transactions (5 of 11 lost, one server error for each) and events. Actions now use `src/lib/refresh.ts`.

- The bottom nav (fixed): it hides while typing on a phone and came back the moment a button was pressed, so it could take the tap of a button near the bottom of the screen.

The database tests (72) pass. The E2E tests pass against a production build on desktop, on a phone screen, and in Helium for the new tab extension. Against `pnpm dev`, running them in parallel times out while pages compile.

**How to read the evidence**

- **Proven (run)**: reproduced by running the real functions outside the app, or measured from the build.
- **Proven (read)**: the code path was followed from start to end, but not run in the app.
- **Suspected**: likely, but it depends on something that was not checked.

**Priorities**

- **P0**: wrong money or lost data in everyday use.
- **P1**: wrong results, lost data or a privacy gap in a realistic case, or a missing P0/P1 spec item with real impact.
- **P2**: noticeable, but with a workaround or rare.
- **P3**: polish.

**Effort**: S is up to half a day, M is one to two days, L is more. These are rough sizes for one developer.

Paths leave out `src/app/(app)/` where that is clear: `finance/actions.ts` means `src/app/(app)/finance/actions.ts`.

---

## 1. Summary

Lifo is in good shape. The architecture is consistent, data access is well protected, and lint, types, 244 unit tests and the production build all pass. The problems are concentrated in four places:

1. **Money input and bill state.** Typing `1.5jt` in the amount field, which its own hint suggests, saves IDR 15. Some undo and edit actions leave bills in the wrong state.
2. **Failure handling.** There is no error page. Most buttons do not catch a failed request, so a dropped connection probably replaces the page with a generic error screen. The offline queue deletes an item when the server answers with an error.
3. **Notifications.** Reminders held by quiet hours are mostly never pushed. Tapping any notification while the app is locked ends on Today, not on the item.
4. **Privacy on a shared device.** Going offline keeps cached pages readable past the one-minute lock. Signing out leaves drafts, the offline queue, the Assistant chat and push registration behind.

### What is already good

- **Data isolation.** Every data table has row-level security with tests, plus explicit ownership checks where foreign keys would bypass it.
- **Sign-in and lock.** PIN attempts are reserved atomically, passkey challenges are single use, and cron and push actions are authenticated safely. Only the hash of a new tab code is stored.
- **Assistant safety.** The Gemini key is encrypted per user. Nothing is written until the user taps Confirm, and confirmed actions can be undone. Text inside notes is treated as data.
- **Calendar import** only accepts Google's host, with time, size and redirect limits.
- **Notes** render as React elements, never as raw HTML. Every keystroke is kept as a local draft.
- **Replays are safe.** Offline items carry client ids, and the new tab extension keeps both versions of a note on a conflict.
- **Dates and money.** Rupiah are whole numbers, time zones handle daylight saving, and a bill on the 31st handles short months.
- **Interface.** Clear empty and loading states, keyboard reordering, labelled controls, reduced motion support, and automated contrast tests for both themes and all three skies.

### Checks run

| Check | Result |
|---|---|
| `pnpm lint`, `pnpm typecheck` | Pass |
| `pnpm test` (unit only) | Pass: 22 files, 244 tests, 5.5 s |
| `pnpm build` | Pass: 38 static pages, app pages partially prerendered |
| `pnpm audit` | 1 moderate, development only (`esbuild` through `drizzle-kit`) |
| JavaScript on every signed-in page | 888–901 KB, 282–287 KB gzip, 13–14 files |
| JavaScript on the sign-in and unlock pages | 581 KB and 596 KB, 181 KB and 186 KB gzip |
| CSS | 79 KB, 16 KB gzip |
| Extension, production mode | 548 KB, 173 KB gzip, one file |
| Sign-in page, phone and desktop, light and dark | Looks correct, no console errors |
| `pnpm test:db`, `pnpm e2e` | Not run during the review; run since, see Fix progress |

---

## 2. Findings

### 2.1 Money and Finance

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| FIN-01 | The amount field drops decimals and Indonesian units while typing. Typed one key at a time, `1.5jt` becomes 15, `10rb` becomes 10, `12.5k` becomes 125,000. Pasting works. | Proven (run). `finance/finance-client.tsx:120-129`, `src/lib/finance.ts:35-39`, `src/lib/finance.ts:77`. Hint: `finance/finance-client.tsx:155` | Wrong amounts saved, off by up to 100,000×. Affects every form using this field. | Keep the raw text while it is still an unfinished number or unit. Group digits only for plain whole numbers. Test key by key. | P0 | S |
| FIN-02 | Editing any field of a bill resets its billing day to the current due date. A bill on the 31st edited while due on Feb 28 stays on the 28th. | Proven (run: next is Mar 28, not Mar 31). `finance/subscriptions/actions.ts:65` | Later bills and reminders land on the wrong day. | Change the billing day only when the user changes the date. | P1 | S |
| FIN-03 | Deleting a bill's transaction sets the bill back to unpaid. Undo or Restore brings the transaction back but not the link. | Proven (read). `drizzle/0001_grants_and_triggers.sql:7-22`, `finance/actions.ts:166-180` | The bill looks unpaid, and paying it again records it twice. | Relink the charge on restore. This needs a way to remember the link, possibly a migration. | P1 | M |
| FIN-04 | Net worth ignores open debts, in the total and in the trend. FN-21 says "minus open debts". | Proven (read). `finance/accounts/page.tsx:44-45`, `finance/accounts/page.tsx:70`, `src/lib/finance-db.ts:98-111` | Net worth is too high or too low. | Include remaining debts. Decide how money owed to you counts (see questions). | P1 | M |
| FIN-05 | Debts show the original amount, not what is left, on Today and in reminders. | Proven (read). `src/app/(app)/page.tsx:220`, `src/app/(app)/page.tsx:269`, `src/lib/jobs.ts:297` | After a partial repayment, Lifo asks for too much. | Share one "remaining" query between Debts, Today and the job. | P1 | S |
| FIN-06 | Moving a bill's next date leaves the old pending charge. | Proven (read). `finance/subscriptions/actions.ts:71-76` | A date no longer in the schedule can stay on Today. | Delete pending charges that no longer match when the date changes. | P1 | S |
| FIN-07 | A goal's progress only counts transfers for its current account. Changing the account drops earlier savings from the total. | Proven (read). `src/lib/finance-db.ts:226-229`, `finance/goals/actions.ts:32` | Progress can fall to 0 after an edit. | Block changing the account once there are contributions, with an explanation. | P2 | S |
| FIN-08 | A settled debt does not reopen when its repayment is deleted or edited. Changing the amount does not recheck it either. | Proven (read). `finance/debts/actions.ts:105-108` | A debt shows as paid when it is not. | Recalculate settlement whenever a linked transaction or the amount changes. | P2 | M |
| FIN-09 | Statement import treats identical rows inside one file as duplicates. | Proven (read). `finance/actions.ts:389-395` | Two equal purchases on one day become one. | Count how many equal rows already exist, and add the difference. | P2 | S |
| FIN-10 | Deleting a category used only by a bill or by a split part fails. The database refuses it and the code has no message for it. | Proven (read). `finance/actions.ts:284-291`, `drizzle/0000_init.sql:413`, `drizzle/0004_daily_captain_britain.sql:90` | A server error instead of "This category is in use". | Check bills and splits too. | P2 | S |
| FIN-11 | Budget alerts are missed for bill payments, statement import, debt repayments and bulk category changes. For splits only the first part counts. | Proven (read). `finance/actions.ts:120-122`, `finance/debts/actions.ts:91`, `finance/actions.ts:396-400` | Going over budget without an alert. | One shared check for every write that adds spending. | P2 | M |
| FIN-12 | The category filter misses split parts, and the CSV lists a split under its first category and has no payee. | Proven (read). `finance/transactions/page.tsx:53`, `src/app/api/finance/report/route.ts:20-28` | Lists do not add up to the report. | Use the split-aware query that the report already uses. | P2 | S |
| FIN-13 | Missing against the spec: FN-18 statement balance, FN-05 payee filter, FN-25 bulk change of account and date, and SB-02 kind filter. | Proven (read). `docs/modules/04-finance.md:48`, `docs/modules/04-finance.md:61`, `docs/modules/04-finance.md:68`, `finance/accounts/page.tsx:88-116` | Incomplete features. | Build statement balance and payee filter first. | P2 | M |
| FIN-14 | Goals, debts and accounts open straight into a form. CX-07 (P0) asks for a read-only detail first, and CX-09 for linked items. | Proven (read). `docs/00-PRD.md:101`, `docs/00-PRD.md:103` | Accidental edits, and no place to see an item's history. | Reuse `DetailView` and `LinkedItems`. | P2 | M |
| FIN-15 | An unpaid bill never moves on, so later cycles get no charge or reminder. | Proven (read). `src/lib/jobs.ts:238-242` | One missed bill hides the next ones. | Create the next charge even when an older one is open. Needs a product decision. | P2 | M |
| FIN-16 | The Finance overview lacks net worth, month in and out, budgets, bills due and goals from the spec. | Proven (read). `finance/page.tsx:40-110` | The overview does not answer "how am I doing?" | Add compact cards that link to each section. | P2 | M |
| FIN-17 | Small items: an invalid `?month=2026-13` throws; "Total balance" includes archived accounts but its text counts active ones; two chart parts can both be called "Other"; the row title ignores the payee; transactions stop at 300. | Proven (read). `finance/budgets/page.tsx:26`, `finance/page.tsx:48-49`, `finance/parts.tsx:39`, `finance/finance-client.tsx:605`, `finance/transactions/page.tsx:179` | Confusing details. | Fix together. | P3 | S |

### 2.2 Notifications and jobs

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| NTF-01 | Reminders held by quiet hours are marked as sent without a push, because they are then over an hour old. Settings promises "Push waits until quiet hours end". | Proven (read). `src/lib/jobs.ts:34`, `src/lib/jobs.ts:113-122`, `settings/notification-settings.tsx:125`. The database test only checks the "sent" mark: `src/lib/jobs.db.test.ts:60-62` | With quiet hours from 10 PM to 6 AM, anything due before about 5 AM never reaches the phone. | Measure age from the end of quiet hours for held items. | P1 | S |
| NTF-02 | After unlocking, the app always opens Today. A tapped notification, a shared item or an app shortcut loses its destination. | Proven (read). `src/app/(auth)/unlock/unlock-form.tsx:21`, `src/lib/session.ts:65`. The app locks after one minute, so this is the usual case. | "Add task" from the icon and push links rarely work the first time. | Carry a checked, same-origin return path through unlock and biometrics. | P1 | S |
| NTF-03 | Card and debt reminders are scheduled for a fixed earlier morning. Items added later get a time in the past and are never pushed. | Proven (read). `src/lib/jobs.ts:284`, `src/lib/jobs.ts:298` | A debt added today and due tomorrow gives no push. | Use the later of the planned time and the next 8:00 AM. | P1 | S |
| NTF-04 | "Skip" on a push acts on the bill's current open date, not the one in the notification. | Proven (read). `src/app/api/notification-action/route.ts:38-41` | An old notification can skip the next bill. | Compare with the notified date and refuse if it differs. | P2 | S |
| NTF-05 | "Mark all read" also marks future scheduled notifications. | Proven (read). `notifications/actions.ts:29` | Those reminders arrive already read, so the bell shows no badge. | Only mark items due up to now. | P2 | S |
| NTF-06 | Notifications open the module page, not the item. Budget, card, debt and summary all show the task icon. | Proven (read). `src/lib/notify.ts:42`, `notifications/notifications-client.tsx:10` | An extra search after each tap. | Link to the item, add icons from the existing set. | P2 | S |
| NTF-07 | Changing the time zone does not move task reminders that are already scheduled. | Proven (read). `settings/actions.ts:36-48` | Reminders at the wrong hour after travel. | Rebuild pending reminders after the change. | P2 | S |
| NTF-08 | Old notifications, AI action logs and links to deleted items are never cleaned up. The browser changing its push address is not handled. | Proven (read). `src/lib/jobs.ts:305-321`, `public/sw.js:116-156` | Slow growth, and push may stop silently. | Extend the daily purge, add the push handler. | P3 | S |

### 2.3 Offline, sync and failure handling

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| OFF-01 | The offline queue deletes an item when the server answers with any error, including a temporary one or an old page after a deploy. | Proven (run: the queue was empty after one simulated 500). `src/lib/offline.ts:56-64` | A task or expense added offline is lost. Only a short toast says so. | Drop an item only when validation refuses it. Keep the rest, and show what is stuck. | P1 | S |
| OFF-02 | Items queued while a sync is running are overwritten. | Proven (run: 0 left, 1 expected). `src/lib/offline.ts:49-64` | Rare silent loss, also with two tabs. | Re-read the queue and remove only the finished item. | P1 | S |
| OFF-03 | Most buttons do not catch a failed request, and the app has no `error.tsx`, `global-error.tsx` or `not-found.tsx`. | Missing files and missing catches: proven (read). `todo/todo-client.tsx:119-129`, `today-client.tsx:170-181`, `src/components/assistant-chat.tsx:80-93`. That the whole page is replaced: suspected, from React's documented behavior. | Ticking a task with no signal probably shows a generic error page. | Add branded error pages and one shared "run this action" helper that shows a toast. | P1 | M |
| OFF-04 | Adding a task from the Today card does not use the offline queue. | Proven (read). `today-client.tsx:272` | It fails offline, while the + button works. | Use `orQueue` as elsewhere. | P1 | S |
| OFF-05 | Two devices editing the same note: the last save wins silently. | Proven (read). `notes/note-editor.tsx:105`, `notes/note-editor.tsx:72-76`. `syncNote` already handles this for the extension: `src/lib/notes-db.ts:20-42` | A paragraph written on the phone can vanish. | Send the version the edit started from, and keep a copy on conflict. | P1 | M |
| OFF-06 | Undo buttons on toasts ignore failures. | Proven (read). `todo/todo-client.tsx:127`, `today-client.tsx:174` | The user believes an undo worked. | Use the shared helper from OFF-03. | P2 | S |
| OFF-07 | If the answer to a quick add is lost, saving again from the form it opens creates a second copy. | Proven (read). `src/components/shell/quick-add.tsx:202-204` | Rare duplicates. | Reuse the same client id. | P3 | S |
| OFF-08 | The service worker never removes old build files. It also forgets when it last refreshed the 8 offline pages. | First part proven (read): `public/sw.js:2`, `public/sw.js:65-76`. Second part suspected: `public/sw.js:10`, `public/sw.js:103` | Storage grows with each deploy, with possible extra page loads. | Remove unused files on activation, store the timestamp in the cache. | P2 | S |

### 2.4 Security and privacy

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| SEC-01 | While offline, the app keeps marking itself as unlocked, however long it was in the background. | Proven (read). `src/components/shell/lock-guard.tsx:19-21`, `public/sw.js:29-32` | Airplane mode makes cached balances and notes readable without the PIN. | Track the last visible moment. Lock locally after one minute away, even offline. | P1 | M |
| SEC-02 | Sign-out clears cached pages only. The offline queue, note and form drafts and the Assistant chat stay in the browser. | Proven (read). `settings/settings-forms.tsx:256-261`, `src/components/assistant-chat.tsx:40-42` | The next account in that browser could see the chat, or sync someone else's drafts as its own. | Clear all `lifo:` storage on sign-out. Warn first if something is not synced. | P1 | S |
| SEC-03 | Sign-out does not remove the push registration. | Proven (read). Only turning push off and deleting the account remove it: `notifications/actions.ts:93`, `src/lib/auth.ts:147` | A signed-out device keeps showing reminders. | Unregister on sign-out. For remote sign-out, tie the device to its session, which needs a migration. | P1 | S |
| SEC-04 | No security headers: no content security policy and no protection against being framed. | Proven (run on the sign-in page). `next.config.ts:3-20` | Less protection if another bug appears. | Add frame, referrer and content-type headers now, the content policy later in report-only mode. | P2 | S |
| SEC-05 | CSV exports do not neutralize cells that start with `=`, `+`, `-` or `@`. | Proven (read). `src/lib/export.ts:70-73` | Text from an imported statement or calendar could run as a formula in a spreadsheet. | Prefix text cells, keep numbers unchanged. | P2 | S |
| SEC-06 | `pnpm test:db` and `pnpm e2e` use whatever database is in `.env.local`. Only the README warns about production. | Proven (read). `vitest.config.mts:5`, `playwright.config.ts:4`, `README.md:143`, `e2e/db.ts:14` | One command can write test users to production. | Require a separate test database address and refuse to start without it. | P1 | S |
| SEC-07 | "Hide balance" masks the Money card only. Amounts in Needs attention, Schedule and Coming up stay visible. | Proven (read). `src/app/(app)/page.tsx:386`, `src/app/(app)/page.tsx:268-269` | Less private than expected in public. The spec only promises the total balance. | Mask those too. | P3 | S |

### 2.5 Todo, Agenda and Notes

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| TDO-01 | Editing a monthly task resets its day, like FIN-02. | Proven (run). `src/lib/todo.ts:24`, `todo/todo-client.tsx:256` | A task on the 31st moves to the 28th for good. | Same fix and shared test as FIN-02. | P2 | S |
| TDO-02 | An overdue repeating task gets its next date from the old one. | Proven (run: a daily task 10 days late needs 11 completions). `src/lib/todo.ts:40-50`, `src/lib/todo-db.ts:170` | Catching up after a holiday is tedious. | Move to the first date after today. | P2 | S |
| TDO-03 | Subtasks are not copied to the next occurrence. | Proven (read). `src/lib/todo-db.ts:162-179` | Weekly checklists must be typed again. | Copy them as not done. | P2 | S |
| TDO-04 | Tasks with a time cannot be checked off on Today, only opened. | Proven (read). `src/app/(app)/page.tsx:246-257` | The most urgent tasks take the most taps. | Add a checkbox to task rows in Schedule. | P2 | S |
| TDO-05 | "Move today's tasks to tomorrow" also moves tasks in archived lists. Bulk "No date" keeps the repeat and reminder settings. | Proven (read). `todo/actions.ts:257-269`, `todo/actions.ts:346` | Hidden or odd changes. | Filter archived lists, clear both fields. | P3 | S |
| AGD-01 | A repeating event imported from another time zone can land on the wrong day. A Monday 8:00 PM New York meeting shows on the next Monday morning in Jakarta, not Tuesday. | Proven (run). `src/lib/agenda.ts:83-94` | Wrong meetings, and the first one is missing. | Store the event's own time zone and expand in it. Needs a migration. | P2 | M |
| AGD-02 | An imported series that ends by a UTC time loses its last occurrence for events before 7:00 AM in Jakarta. | Proven (run: 2 of 3 shown). `src/lib/ics.ts:90` | A missing final event. | Convert the end to the user's date. | P3 | S |
| AGD-03 | Synced events can be edited or deleted in Lifo, but the next sync reverts it. "This and following" can leave duplicates. | Proven (read). `agenda/actions.ts:139-145`, `src/lib/ics-sync.ts:61-86` | Changes disappear. | Make synced events read-only, and say so. | P2 | S |
| AGD-04 | Editing an event with a complex repeat rule loses its interval and count. "First Monday of the month" cannot be saved. | Proven (run). `src/lib/agenda.ts:60-73` | "Every two weeks, five times" becomes weekly forever. | Keep the original rule when the repeat fields are untouched. | P2 | S |
| AGD-05 | Deleting an event is permanent, with no Undo. | Proven (read). `agenda/agenda-client.tsx:226` | One wrong confirmation loses a series. | Add Undo, or include events in Trash. The PRD requires Trash only for tasks, transactions and notes. | P2 | M |
| AGD-06 | A repeating event has no "All events" choice, and the month view shows only counts. | Proven (read). `agenda/agenda-client.tsx:450-458` | Changing a whole series means finding its first date. | Add the third choice. Show two or three titles per day on desktop. | P2 | M |
| NOT-01 | `foo_bar_baz` loses its underscores and turns partly italic. | Proven (run). `src/lib/notes.ts:45`, `src/lib/notes.ts:6-11` | File names and codes are shown wrongly. The stored text is fine. | Only treat `_` as formatting at word edges. | P3 | S |
| NOT-02 | Deleting a label removes it everywhere, without confirmation or Undo. | Proven (read). `settings/settings-forms.tsx:406-420` | Hard to reverse. | Confirm with the number of items affected. | P2 | S |
| SRC-01 | Search results open a list, not the item. A repeating event opens at its first date ever. | Proven (read). `src/lib/search.ts:58`, `src/lib/search.ts:66-73`, `src/lib/search.ts:81` | Finding something twice. | Open the detail sheet through the address. | P2 | M |
| SRC-02 | Accounts, goals, debts, categories and amounts cannot be searched. The full page still shows 5 results per group. | Proven (read). `src/lib/search.ts:10` | "All results" is not all results. | Raise the limit on the full page, add the missing groups. | P3 | S |

### 2.6 Assistant

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| AI-1 | An action on several items is not all-or-nothing. If one fails, the earlier ones stay changed, but the message says nothing changed and there is no Undo. | Proven (read). `src/lib/ai/tools.ts:314-317`, `src/lib/ai/tools.ts:330-333`, `assistant/actions.ts:160-171` | Hidden partial changes. | Record what was done and offer Undo for that part, or use one transaction. | P2 | M |
| AI-2 | An empty account or category name silently matches the first one. | Proven (read). `src/lib/ai/tools.ts:45-50` | A wrong suggestion, though the card shows it. | Treat an empty name as "ask the user". | P2 | S |
| AI-3 | It can create and delete but not edit events, transactions, bills or notes. AI-03 (P0) asks for it. | Proven (read). `src/lib/ai/tools.ts:243-561`, `docs/modules/08-assistant.md:17` | "Move my meeting to 3 PM" does not work. | Add event and transaction edits first, with a before and after card. | P2 | M |
| AI-4 | The AI version of "Type anything" (AI-08) exists on the server but nothing calls it. Replies do not stream (AI-01). | Proven (read). `assistant/actions.ts:271`, `docs/modules/08-assistant.md:15`, `docs/modules/08-assistant.md:22` | Two promised features are missing. | Connect AI-08 or remove it. Streaming can wait. | P2 | M |
| AI-5 | Undoing "complete tasks" also reopens tasks that were already done. | Proven (read). `src/lib/ai/tools.ts:310-320` | Small surprise. | Remember only the tasks that changed. | P3 | S |

### 2.7 Performance

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| PRF-01 | Every signed-in page loads about 285 KB of gzipped JavaScript. The + button brings in the full event and transaction forms. The calendar rule library is part of that. | Proven (measured). `src/components/shell/quick-add.tsx:7-13`, `src/lib/agenda.ts:1`. The shared file with these forms is 78 KB gzip. The rule library alone is 13 KB gzip. | Slower first load on a phone. | Load the forms when the sheet opens, and move the small date helpers away from the library. The saving must be measured. | P2 | M |
| PRF-02 | Today runs about 20 database queries one after another, including 5 setup counts even after setup is finished. | Proven (read), not timed. `src/app/(app)/page.tsx:73-163`, `src/lib/today-db.ts:11-26` | Each query adds a round trip to the most used page. | Skip setup counts when hidden, combine the rest. Measure before and after. | P2 | M |
| PRF-03 | Notes, Trash, Search and Agenda load full note texts to show a short excerpt. | Proven (read). `notes/page.tsx:38-61`, `trash/page.tsx:43-48`, `src/lib/search.ts:36-43` | Up to 200 notes of up to 100,000 characters. | Load the first part only, as `noteChoices` already does. | P2 | S |
| PRF-04 | Bulk task actions run one database transaction per task. Reordering runs one update per task. | Proven (read). `todo/actions.ts:327-333`, `todo/actions.ts:281-284` | 200 tasks can take many seconds. | One transaction, one update statement. | P2 | S |
| PRF-05 | The transactions page mounts one hidden form per row, up to 300. The form options query payees twice. | Proven (read). `finance/finance-client.tsx:590-640`, `src/lib/finance-db.ts:175-202` | A heavy page on older phones. | Mount one shared form. | P2 | S |
| PRF-06 | The agenda checks for overlaps after every field change, also while only reading. | Proven (read). `agenda/agenda-client.tsx:185-191` | Extra requests that can delay Save. | Check only when date, time or calendar changes. | P3 | S |
| PRF-07 | The full export is built in memory, uncompressed, with photos stored twice. | Size proven (read): `src/lib/export.ts:15-68`. Failure on Vercel suspected, because of its response size limit. | The export may fail for people with many receipts, and AC-14 is P0. | Store photos once as files, compress and stream. | P2 | M |

### 2.8 Interface and accessibility

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| UX-01 | The floating Assistant button covers content on phones. | Seen in `docs/screenshots/phones.webp`, where it hides "68% of budget". `src/components/shell/assistant-fab.tsx:38` | Amounts are hidden until the user scrolls. | Remove it on phones, since the + sheet already has Ask AI, or hide it while scrolling. | P2 | S |
| UX-02 | Swiping a row does not check for vertical movement. | Proven (read). `src/components/row-actions.tsx:17-24` | A diagonal scroll can reveal row actions. | Ignore mostly vertical swipes. | P3 | S |
| UX-03 | The time zone picker is a plain list of about 400 names. | Proven (read). `settings/settings-forms.tsx:75-110` | Slow to use. | A search field, and a "Use this device's time zone" button. | P3 | S |
| UX-04 | A photo the browser cannot read gives no message in the Assistant. | Proven (read). `src/components/assistant-chat.tsx:212-216`, `src/lib/photo.ts:3` | Nothing seems to happen, for example with some HEIC photos. | Catch it and show a toast. | P3 | S |

### 2.9 Code quality, tests and documents

| ID | Problem | Evidence | Impact | Proposed fix | Pri | Effort |
|---|---|---|---|---|---|---|
| QLT-01 | No error monitoring, which the PRD requires. | Proven (read). `docs/00-PRD.md:86` | Failures in production are invisible. | Choose a way that sends no user content (see questions). | P1 | M |
| QLT-02 | No automated checks on push. There is no `.github/workflows` folder. | Proven | Broken code can reach `main`, and the build runs migrations on deploy. | Run lint, types, unit tests and build on every push. | P1 | S |
| QLT-03 | Test gaps: unlock (required by the PRD), the lock guard, the service worker, sign-out, restoring a paid bill, card and debt reminders, and what is actually pushed after quiet hours. | Proven (read). `docs/00-PRD.md:86`, `src/lib/jobs.db.test.ts:47-120` | The riskiest logic has the least coverage. | Add a test with each fix. | P2 | M |
| QLT-04 | The export leaves out note photos and links between items. | Proven (read). `src/app/api/export/route.ts:36-54` | "All data" is not complete (AC-14, P0). | Add both tables, together with PRF-07. | P1 | S |
| QLT-05 | Unused code: `ModulePlaceholder`, `deletePayee` and `aiParse`. Payees have no management screen. | Proven (search). `src/components/shell/module-placeholder.tsx:6`, `finance/actions.ts:243`, `assistant/actions.ts:271` | A misspelled payee stays forever. | Add payees to the Categories page, delete the placeholder. | P3 | S |
| QLT-06 | Documents are behind: a Finance criterion says it has no main menu entry, the ERD still counts 24 tables, and the screenshots show the old menu. | Proven. `docs/modules/04-finance.md:118`, `docs/ERD.md:11`, `docs/screenshots/finance.webp` | Misleading for future work. | Update once with Phase 1. | P3 | S |

---

## 3. Proposed new features

None of these conflict with the non-goals. They use data Lifo already has.

| # | Feature | Problem it solves | How it works | Why it is worth it |
|---|---|---|---|---|
| N1 | **Safe to spend** | A balance does not show what is already promised to bills. | On the Money card: active balances, minus bills due before the next income, minus card debt. Tap to see the calculation. | Answers the daily question "can I afford this?" No new data. |
| N2 | **Upcoming cash flow** | Several bills can land in the same week before payday. | A 30-day line in Finance from recurring bills, income and transfers, marking the lowest point. | Turns the bill list into an early warning. |
| N3 | **Weekly review** | Overdue tasks, unpaid bills and uncategorized spending pile up. | A short guided page: reschedule tasks, confirm bills, check budgets, look at next week. The weekly summary opens it. | Connects all modules, which is the point of an all-in-one app. |
| N4 | **Balance check** | Recorded balances drift from the real ones. | "My real balance is…" on an account shows the difference, and creates one adjustment after confirmation. | Suits a manual tracker without bank sync, and keeps totals trustworthy. |
| N5 | **Statement import memory** | Every import asks for the same columns and categories. | Remember column choices per account. Suggest a category from the payee's default. | Makes a monthly chore quick. |
| N6 | **Backup reminder and restore** | Export exists, but nothing can be imported back. | A monthly reminder, and a restore that previews its content and only adds missing items. | Real protection for years of personal data. Larger, so last. |

Recommended first: **N1** and **N4**. Both are small, and they depend on the money fixes in Phase 1.

---

## 4. Work plan

Each item gets its own commit on a new branch. Bugs start with a failing test, and performance items record numbers before and after.

### Phase 1: Trust (mostly S)

Correct money, no lost data, no privacy gaps.

1. FIN-01 amount field
2. SEC-06 guard for test databases, so later fixes can be tested safely
3. OFF-01, OFF-02 and OFF-04 offline queue
4. NTF-01, NTF-02 and NTF-03 notifications
5. FIN-02 with TDO-01, FIN-05 and FIN-06
6. SEC-02 and SEC-03 sign-out
7. QLT-02 automatic checks

### Phase 2: Resilience (mostly M)

1. OFF-03 with OFF-06, error pages and failed actions
2. SEC-01 offline lock
3. OFF-05 note conflicts
4. FIN-03 restoring paid bills, and FIN-04 net worth
5. QLT-01 error monitoring
6. QLT-04 with PRF-07 and SEC-05, a complete and safe export
7. SEC-04 security headers

### Phase 3: Speed and daily use

1. PRF-03, PRF-04 and PRF-05, then PRF-02 and PRF-01
2. NTF-04 to NTF-07, TDO-02 to TDO-04, NOT-02 and UX-01
3. AGD-03, AGD-04 and SRC-01
4. FIN-07 to FIN-12

### Phase 4: Complete the spec and add new value

1. FIN-13 to FIN-16, AGD-01, AGD-05 and AGD-06
2. AI-1 to AI-4
3. N1 and N4, then N2, N3 and N5. N6 last.
4. Remaining P3 items and QLT-06

---

## 5. Not checked, and why

| Area | Reason | What would unblock it |
|---|---|---|
| Signed-in pages in a real browser: phone, desktop, themes, keyboard, screen reader | They need an unlocked session, and opening one writes to the database. The code and three existing screenshots were reviewed instead. | The same. |
| Real query times, page response times and Core Web Vitals | They need realistic data or production access. Findings PRF-02 to PRF-05 come from reading only. | A development database with sample data, or Vercel figures. |
| Push on real phones, biometrics, installing the PWA, iOS keyboard behavior | They need real devices. | A short manual test after Phase 1. |
| Real Gemini replies, Google sign-in and a real calendar import | They need personal accounts and keys. | Manual tests. |
| Production settings on Vercel, Neon, Upstash and cron-job.org | They are outside the repository. | Access, or a checklist to go through together. |
| Deleting an account that has tasks and lists | The purge test user has no tasks: `src/lib/jobs.db.test.ts:122-128`. Checked: it works. | Done, the test now has a task. |
| Saving twice with Ctrl+Enter | Guarded now, not reproduced: `finance/finance-client.tsx:365-371`. | A browser test. |

---

## 6. Review checklist

- [x] Documents: PRD, ERD, all module specs, new tab plan, README
- [x] Pages: Today, Todo, Agenda, Finance and its sections, Notes, Assistant, Notifications, Search, Settings, Share, Trash
- [x] Sign-in, PIN, unlock, restore and the request proxy
- [x] Shared components, app shell, design tokens and styles
- [x] All server actions
- [x] All API routes
- [x] Database schema and access rules; migrations, with `0000` checked for keys and indexes
- [x] Scheduled jobs: bills, send, purge
- [x] Service worker, offline page and offline queue
- [x] New tab extension
- [x] Unit tests, database tests and E2E tests (read; only unit tests were run)
- [x] Lint, types, unit tests, build, dependency audit and JavaScript size
- [ ] Signed-in screens in a browser (see section 5)
- [ ] Database and E2E tests (see section 5)
