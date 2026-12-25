# Lifo ERD

The Lifo database has 24 PostgreSQL tables in 6 module groups. Every data table centers on `users`: each row has a `user_id`, so one user's data is never mixed with another's.

Source of truth for the schema: `src/db/schema/*.ts` (Drizzle) and the migrations in `drizzle/`.

## Changes from the original version (Dec 8, 2026)

Adjusted to use the standard Better Auth schema and the data isolation supported by Neon + Drizzle.

- **Standard Better Auth tables:** `users`, `sessions`, `accounts` (Google OAuth data), `verifications` (temporary challenges), `passkeys`. Two new tables → 24 tables at the time (41 now, counted in `src/db/schema/`).
- **Finance `accounts` → `wallets`.** The name `accounts` is used by Better Auth. Columns change with it: `transactions.wallet_id`, `transactions.to_wallet_id`, `subscriptions.wallet_id`. The UI still calls them "Accounts".
- **`users`:** `full_name` → `name`, `avatar_url` → `image`, added `email_verified`; `google_sub` removed (replaced by a unique `accounts(provider_id = 'google', account_id = sub)`); `email` is `text` (Better Auth lowercases it). Added `pin_verified_at` (the PIN must be typed every 7 days) and `pin_reset_requested_at` (Forgot PIN flow).
- **`sessions`:** standard Better Auth columns (`token`, `expires_at`, `ip_address`, `user_agent`); `token_hash`, `device_label`, `revoked_at` removed (a revoked session's row is deleted; the device label comes from `user_agent`). `last_unlocked_at` → `unlocked_at` + `last_seen_at` + `unlock_challenge`.
- **`passkeys`:** Better Auth passkey plugin columns (`credential_id`, base64 `public_key` as `text`, `counter`, `device_type`, `backed_up`, `transports`, `aaguid`, `name`) + `session_id`, `last_used_at`. `revoked_at` removed (revoked = deleted).
- **RLS:** `auth.uid()` is a Supabase function. Replaced by `current_setting('app.user_id')`, set per transaction by `withUser()`; the app uses the role `lifo_app` without BYPASSRLS.
- **IDs:** PostgreSQL 18's built-in `uuidv7()`.
- `event_exceptions` and `event_reminders` have `id` + `user_id` per the conventions; `task_labels`/`note_labels` follow their parent's RLS.
- `transactions.occurred_on` has no default (the "today" date depends on the user's time zone, set by the app).
- `notifications` is unique per (`user_id`, `source_type`, `source_id`, `scheduled_for`).

## Planned changes (Dec 9, 2026 improvement round)

Not yet in `src/db/schema/`; added when each feature is built. Details in "Planned tables and columns" at the end.

- **New tables (9):** `payees`, `transaction_splits`, `transaction_templates`, `goals`, `debts` (Finance); `user_ai_keys`, `ai_actions`, `ai_usage` (Assistant); `usage_events` (Account & Settings).
- **Subscriptions become recurring items** (UI: Bills & Subscriptions, inside Finance). The table keeps its name `subscriptions`; new `kind` and `to_wallet_id` columns allow recurring income and transfers.
- **New columns:** `wallets.statement_day`, `wallets.due_day` (credit cards); `transactions.payee_id`, `goal_id`, `debt_id`; `user_settings.ai_enabled`, `ai_consented_at`, `weekly_goal_kind`, `weekly_goal_ref_id`, `today_layout`, `usage_events_enabled`.
- **`notifications.type`** adds `credit_card` and `debt`.

## Planned changes (Dec 11, 2026 — v1.3 "Organize & speed")

- **New table:** `links` (Shared) — linked items between any two records (CX-09). Details in "Planned tables and columns".

## Added Dec 21, 2026 — New tab extension

- **New table:** `extension_tokens` (Account & Settings), one row per connected browser (XT-01).

## Added Dec 23, 2026 — After the app review

- **New table:** `error_log` (Account & Settings): `day`, `kind`, `route`, `name`, `code`, `digest`, `count`, `last_at`; unique per day, kind, route, name and code. No user and no content (AC-26), so no row-level security.
- **New columns:** `push_devices.session_id` (deleted with its session; null for devices registered before), `events.time_zone`.
- **Trigger:** `transactions_relink_charge_on_restore`.

## Added Dec 24, 2026 — Planning

- **New tables:** `google_connections` (Agenda), `habits`, `habit_checks` (Habits).
- **New columns:** the `google_*`, `sync_token` and `channel_*` columns of `calendars`; `events.etag`, `google_link`, `google_locked`, `task_id`; `tasks.estimate_minutes`; `user_settings.reviewed_week`.
- **`notifications.type`** also takes `habit`.

## Added Dec 25, 2026 — Next round

- **New columns:** `wallets.statement_format` (FN-12), `user_settings.last_export_at` (AC-30), `extension_tokens.shows_agenda` (XT-13).
- **`notifications.type`** and `user_settings.notify_prefs` add `backup` (AC-30).
- **Export:** `data.json` carries `version: 1`. A new exported table must be added to `PLAN` in `src/lib/restore.ts`, or to `NOT_RESTORED` with a reason (tested).

## Summary and conventions

| Group | Tables | Count |
| --- | --- | --- |
| Account & Settings | `users`, `sessions`, `accounts`, `verifications`, `passkeys`, `user_settings`, `push_devices`, `notifications`, `extension_tokens`, `error_log` | 10 |
| Shared | `labels` | 1 |
| Todo | `task_lists`, `tasks`, `task_labels` | 3 |
| Agenda | `calendars`, `events`, `event_exceptions`, `event_reminders`, `google_connections` | 5 |
| Finance | `wallets`, `categories`, `transactions`, `budgets` | 4 |
| Subscriptions | `subscriptions`, `subscription_charges` | 2 |
| Notes | `notes`, `note_labels` | 2 |
| Habits | `habits`, `habit_checks` | 2 |

**Conventions**

- Primary key `id uuid` (UUID v7, time-ordered, `default uuidv7()`) except join tables and `user_settings`.
- Every data table has `user_id uuid not null` → `users.id` (`on delete cascade`) and is protected by row-level security `user_id = current_setting('app.user_id')::uuid` for the role `lifo_app`. Auth tables don't use RLS (Better Auth reads them before the user is known).
- Timestamp columns `created_at`, `updated_at timestamptz not null default now()`; restorable tables have `deleted_at timestamptz null`.
- Money is stored as `bigint` rupiah (no decimals), always positive; the direction comes from the `type` column.
- Choice values use `text` + `check` (easy to extend) instead of PostgreSQL enums.
- Times are stored in UTC; dates without a time (`date`) for all-day deadlines, transaction dates and billing dates.

## ERD diagram

> Interactive diagram (Lifo ERD · 22 tables in 7 groups, 4 cross-module relations; predates the changes above): https://claude.ai/artifact/HsFWQgbV4axZiKKYwZDpJR — open the **ERD** tab.

Modules are nearly self-contained: only four foreign keys cross modules — tasks and notes reference events, subscriptions reference the paying wallet, and every paid charge references one transaction. Labels are shared by Todo and Notes through two join tables.

## Table definitions

The columns `id`, `user_id`, `created_at`, `updated_at` exist on every data table per the conventions and aren't repeated below unless they have a special rule. PK = primary key, FK = foreign key, UQ = unique.

### Account & Settings

**users** — one row per user.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| id | uuid | PK |  |
| name | text | not null | From Google |
| email | text | UQ, not null | From Google, for display and contact only |
| email\_verified | boolean | default false | From Google |
| image | text | null | Google photo; empty → initials |
| nickname | text | null | Used in the greeting "Good morning, Rina" |
| pin\_hash | text | null | argon2id hash of the 6-digit PIN; null = no PIN yet |
| pin\_set\_at | timestamptz | null | When the PIN was last created/changed |
| pin\_verified\_at | timestamptz | null | PIN last typed correctly; biometrics are refused after > 7 days |
| pin\_failed\_count | smallint | default 0 | Back to 0 after a correct PIN |
| pin\_locked\_until | timestamptz | null | Set after 5 wrong attempts (5 minutes) |
| pin\_reset\_requested\_at | timestamptz | null | "Forgot PIN"; valid for 10 minutes for the next Google sign-in |
| onboarded\_at | timestamptz | null |  |
| deleted\_at | timestamptz | null | Account deletion request; permanently deleted after 30 days |

**accounts** (Better Auth) — OAuth identity. `provider_id = 'google'`, `account_id` = the `sub` claim; UQ (`provider_id`, `account_id`) guarantees one Google account = one user. Standard Better Auth OAuth token columns.

**verifications** (Better Auth) — temporary values (OAuth state, WebAuthn registration challenges): `identifier`, `value`, `expires_at`.

**sessions** — one row per device signed in with Google; stays locked until the PIN is correct.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| token | text | UQ, not null | Session token (signed cookie), standard Better Auth |
| ip\_address, user\_agent | text | null | The device label is derived from the user agent |
| expires\_at | timestamptz | not null | 30 days, extended while in use |
| unlocked\_at | timestamptz | null | Last correct PIN/biometric; null = locked |
| last\_seen\_at | timestamptz | null | Last activity; locks again after ≥ 1 minute without activity (background/closed) |
| unlock\_challenge | text | null | WebAuthn challenge for unlocking, single use |

Signing out, Forgot PIN, or 10 wrong PINs delete the session row.

**extension\_tokens** — connection codes of the new tab extension; each opens `/api/newtab` only: Todo and Notes, plus today's events and habits when `shows_agenda` is on. No RLS: read before the user is known.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users, on delete cascade | Indexed |
| name | text | not null | The browser, named by the user |
| token\_hash | text | UQ, not null | SHA-256 of the code; the code itself is never stored |
| last\_used\_at | timestamptz | null | Written at most once a day |
| shows\_agenda | boolean | not null, default false | XT-13: may also read today's events and habits, and check off habits |

Revoking, Forgot PIN and deleting the account delete the row.

**passkeys** — WebAuthn credentials for opening the app with fingerprint/face; one per device. Standard Better Auth passkey plugin columns.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| session\_id | uuid | FK sessions, on delete cascade | The device the passkey was created on; deleted when the session ends |
| credential\_id | text | UQ, not null | Credential ID (base64url) |
| public\_key | text | not null | COSE public key (base64); biometric data is never stored |
| counter | bigint | not null | Authenticator counter, clone detection |
| device\_type, backed\_up | text, boolean | not null | Authenticator type, synced or not |
| transports | text | null | internal, hybrid (comma-separated) |
| name | text | null | "Chrome on Windows" |
| aaguid | text | null | Authenticator model |
| last\_used\_at | timestamptz | null |  |

Revoked from Settings or on Forgot PIN = row deleted.

**user\_settings** — 1:1 with users.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | PK, FK users |  |
| theme | text | check in (light, dark, system, auto); default auto |  |
| timezone | text | default 'Asia/Jakarta' | IANA zone name |
| currency | char(3) | default 'IDR' |  |
| week\_start | smallint | 1–7, default 1 (Monday) |  |
| weekly\_task\_target | smallint | 0–100, default 80 | Percent, for the goal card |
| quiet\_start, quiet\_end | time | default 22:00, 06:00 | Notification quiet hours |
| daily\_summary\_time | time | default 21:00 | Evening summary |
| notify\_prefs | jsonb | default all true | On/off per notification type |
| hide\_balance | boolean | default false |  |

**push\_devices** — devices that receive web push.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| endpoint | text | UQ, not null | Push URL from the browser |
| p256dh, auth\_key | text | not null | Push encryption keys |
| device\_label | text | null | "Chrome on Android" |
| last\_seen\_at | timestamptz |  |  |

**notifications** — schedule and history of notifications from every module.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| type | text | check in (task, event, subscription, budget, summary, credit\_card, debt, habit, backup) | `backup`: `source_type = 'backup'`, `source_id` = the user |
| source\_type | text | null | Source table name: tasks, events, subscription\_charges, budgets |
| source\_id | uuid | null | Source row ID (polymorphic, no FK) |
| title, body | text | not null | Displayed text |
| scheduled\_for | timestamptz | not null | When to send |
| sent\_at | timestamptz | null |  |
| read\_at | timestamptz | null |  |
| attempts | smallint | not null default 0 | Retries after a push failed on every device for a temporary reason (429, 5xx, network); at most 3 sends |

**allowed\_emails** — whitelist: only these Google emails can sign in (checked when a user or session is created). Not user-owned, no RLS. Managed by hand: `INSERT INTO allowed_emails (email) VALUES ('you@gmail.com');` in the Neon SQL console or `pnpm db:studio`. Removing an email blocks new sign-ins; to end open sessions too, `DELETE FROM sessions WHERE user_id = …`.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| email | text | PK | Lowercase |
| note | text | null | Who it is |
| created\_at | timestamptz | not null, default now() |  |

### Shared

**labels** — used by Todo and Notes.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null; UQ (user\_id, lower(name)) | Without # |
| tone | text | check in (brand, peach), default brand | Chip color |

### Todo

**task\_lists**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null | School, Work, Personal |
| icon | text | null | Lucide icon name |
| is\_inbox | boolean | default false; one per user | Default list "Inbox" |
| position | integer | not null | Order |
| archived\_at | timestamptz | null |  |

**tasks**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| list\_id | uuid | FK task\_lists, not null |  |
| parent\_task\_id | uuid | FK tasks, null | Subtask (one level) |
| event\_id | uuid | FK events, null, on delete set null | Prep task for an event |
| title | text | not null, 1–500 characters |  |
| notes | text | null |  |
| due\_date | date | null |  |
| due\_time | time | null; only when due\_date is set |  |
| priority | smallint | 0–3, default 0 | 0 none, 3 Important |
| status | text | check in (open, done), default open | Overdue is computed, not stored |
| completed\_at | timestamptz | null | Set when done |
| reminder\_minutes | integer | null | Minutes before the deadline |
| estimate\_minutes | integer | null; 5–1440 | TD-23 duration |
| recurrence\_rule | text | null | RRULE, e.g. FREQ=WEEKLY;BYDAY=MO |
| position | integer | not null | Manual order within the list |
| deleted\_at | timestamptz | null | Trash |

**task\_labels** — many-to-many join.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| task\_id | uuid | PK, FK tasks, on delete cascade |  |
| label\_id | uuid | PK, FK labels, on delete cascade |  |

### Agenda

**calendars**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null | School, Work, Personal |
| tone | text | check in (brand, peach) | Event dot color |
| is\_default | boolean | default false; one per user |  |
| is\_visible | boolean | default true | Shown/hidden on the calendar |
| synced\_at | timestamptz | null | Last successful sync |
| google\_id | text | null; UQ (user\_id, google\_id) | The calendar in the connected Google account; kept after syncing stops |
| google\_synced, google\_writable | boolean | default false | Synced now; may be written to |
| sync\_token | text | null | Where the next sync continues; null = read everything |
| channel\_id, channel\_resource\_id, channel\_expires\_at | text, timestamptz | null | The channel on which Google reports changes |

**events** — one row per event or per recurring series.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| calendar\_id | uuid | FK calendars, on delete cascade |  |
| title | text | not null |  |
| location | text | null | Place or meeting link |
| description | text | null |  |
| starts\_at | timestamptz | not null |  |
| ends\_at | timestamptz | not null; check ends\_at > starts\_at |  |
| all\_day | boolean | default false | All day: time is ignored |
| recurrence\_rule | text | null | RRULE; null = once |
| recurrence\_until | date | null | End of the series, for fast queries |
| time\_zone | text | null | The zone a synced series repeats in; null = the user's own |
| external\_source, external\_id | text | null | AG-11: `google` + the event's id; unique per calendar when set |
| etag | text | null | Google's version of the event, sent back with a change |
| google\_link | text | null | The event in Google Calendar |
| google\_locked | boolean | default false | Can't be changed from Lifo (guests, special kinds) |
| task\_id | uuid | FK tasks, on delete set null | AG-16: time reserved for this task |

**event\_exceptions** — one occurrence of a series that was changed or cancelled.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| event\_id | uuid | FK events, on delete cascade |  |
| original\_start | timestamptz | not null; UQ (event\_id, original\_start) | The occurrence being overridden |
| is\_cancelled | boolean | default false |  |
| new\_starts\_at, new\_ends\_at | timestamptz | null | New time if moved |
| new\_title, new\_location | text | null | Changed fields |

**event\_reminders**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| event\_id | uuid | FK events, on delete cascade |  |
| minutes\_before | integer | 0–10080; UQ (event\_id, minutes\_before) | 0, 5, 15, 30, 60, 1440 |

**google\_connections** — one row per user, the connected account (AG-11).

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | PK, FK users |  |
| email | text | not null | Shown in Settings |
| refresh\_token, access\_token (each with its iv) | text | encrypted, AES-256-GCM | Never sent to the browser, not in the export |
| access\_expires\_at | timestamptz | null |  |
| status | text | check in (active, reconnect) | reconnect: Google no longer accepts the token |

### Finance

**wallets** — where the money is (original ERD: `accounts`).

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null | BCA, GoPay, Cash |
| type | text | check in (cash, bank, ewallet, credit, other) |  |
| opening\_balance | bigint | default 0 | Balance when the account was created |
| statement\_format | jsonb | null | FN-12: how the last import read the file: header names of the date, amount, note and type columns, `dateFormat`, `positiveIsSpending` |
| position | integer |  |  |
| archived\_at | timestamptz | null |  |

The balance is not stored; it is computed = `opening_balance` + Σ income − Σ expense ± transfers (or a `wallet_balances` view).

**categories**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users | Default categories are copied per user at sign-up |
| name | text | not null; UQ (user\_id, kind, lower(name)) |  |
| kind | text | check in (income, expense) |  |
| icon | text |  | Lucide icon name |
| tone | text | check in (brand, peach) |  |
| is\_system | boolean | default false | Subscriptions, Other: cannot be deleted |
| archived\_at | timestamptz | null |  |

**transactions**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| wallet\_id | uuid | FK wallets, not null | Source account |
| type | text | check in (income, expense, transfer) |  |
| amount | bigint | not null; check amount > 0 | Rupiah |
| category\_id | uuid | FK categories; required except for transfers |  |
| to\_wallet\_id | uuid | FK wallets; required only for transfers, ≠ wallet\_id |  |
| occurred\_on | date | not null | Reported date ("today" in the user's time zone) |
| occurred\_at | timestamptz | null | Time, if recorded |
| note | text | null | "Weekly groceries" |
| receipt\_url | text | null | Receipt photo (P1) |
| deleted\_at | timestamptz | null | Trash |

**budgets**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| category\_id | uuid | FK categories (kind = expense) |  |
| month | date | first day of that month; UQ (user\_id, category\_id, month) |  |
| amount | bigint | not null; check amount > 0 | That month's limit |

### Subscriptions

**subscriptions**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| name | text | not null | Spotify Premium |
| amount | bigint | not null; check amount > 0 | Amount per cycle |
| cycle\_unit | text | check in (week, month, year) |  |
| cycle\_count | smallint | default 1; check > 0 | Every x weeks/months/years |
| billing\_anchor\_day | smallint | 1–31 | Original day, for short months |
| next\_billing\_date | date | not null |  |
| wallet\_id | uuid | FK wallets, null | Default paying account |
| category\_id | uuid | FK categories | Defaults to the Subscriptions category |
| status | text | check in (active, paused, cancelled), default active |  |
| reminder\_days\_before | smallint | default 1 | x days before |
| trial\_ends\_on | date | null | Free trial (P1) |
| ended\_on | date | null | Cancellation date |
| initial, tone | text |  | Initial logo "S" + color |

**subscription\_charges** — one row per billing date.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| subscription\_id | uuid | FK subscriptions, on delete cascade |  |
| due\_date | date | not null; UQ (subscription\_id, due\_date) |  |
| amount | bigint | not null | Copied on creation (the price can change) |
| status | text | check in (pending, paid, skipped), default pending |  |
| transaction\_id | uuid | FK transactions, UQ, null, on delete set null | Set when paid |
| resolved\_at | timestamptz | null | When confirmed/skipped |

### Notes

**notes**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | FK users |  |
| title | text | null |  |
| body | text | ≤ 100,000 characters | Markdown |
| is\_pinned | boolean | default false |  |
| tone | text | check in (none, brand, peach) |  |
| event\_id | uuid | FK events, null, on delete set null | Minutes from an event |
| search\_vector | tsvector | generated (title + body) | Full-text search |
| deleted\_at | timestamptz | null | Trash |

**note\_labels**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| note\_id | uuid | PK, FK notes, on delete cascade |  |
| label\_id | uuid | PK, FK labels, on delete cascade |  |

### Habits

**habits**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| name | text | 1–80 characters |  |
| tone | text | check in (brand, peach) |  |
| days | text[] | 1–7 of SU…SA | Days it is planned |
| starts\_on | date | not null | Earlier days are blank |
| reminder\_time | time | null |  |
| position | integer | not null |  |
| archived\_at | timestamptz | null |  |

**habit\_checks** — one row per day done; no row = not done.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| habit\_id, day | uuid, date | PK; FK habits, on delete cascade | The day in the user's time zone |
| user\_id | uuid | FK users |  |

## Indexes, integrity and implementation notes

**Main indexes** (all start with `user_id` because every query is scoped per user)

| Table | Index | Used for |
| --- | --- | --- |
| tasks | (user\_id, status, due\_date) where deleted\_at is null | Today, Overdue, Upcoming |
| tasks | (list\_id, position) | Order within a list |
| events | (user\_id, starts\_at) and (user\_id, recurrence\_until) where recurrence\_rule is not null | Week strip and day timeline |
| transactions | (user\_id, occurred\_on desc) where deleted\_at is null | History, spending today |
| transactions | (user\_id, category\_id, occurred\_on) | Budget progress, category donut |
| subscriptions | (user\_id, status, next\_billing\_date) | Due soon, monthly total |
| subscription\_charges | (status, due\_date) | Daily reminder job |
| notifications | (scheduled\_for) where sent\_at is null | Notification sender job |
| notes | GIN (search\_vector) | Full-text search |

**Integrity rules**

- Delete a user → all their data is deleted too (`on delete cascade` from `users`).
- Delete a task list → the app moves its tasks to Inbox before the list is deleted.
- Delete a calendar → its events, exceptions and reminders are deleted; linked notes and tasks remain (`set null`).
- Wallets or categories already used by transactions are not deleted, only archived (`on delete restrict`).
- Delete a transaction created from a charge → the charge goes back to `pending` (trigger). In Trash the transaction keeps its place on the charge, so restoring it makes the charge `paid` again; deleted for good, `transaction_id` becomes null.
- Transfers: `to_wallet_id` is required and `category_id` is empty; the reverse for everything else (check constraint).

**Scheduled jobs**

1. **Every minute:** send `notifications` whose `scheduled_for` ≤ now and not yet sent, respecting quiet hours. A gate in Upstash Redis (`src/lib/send-gate.ts`) skips the database while nothing is due and nobody used the app since the last check, so Neon can scale to zero; without Redis the job always runs.
2. **Every day at 12:05 AM per time zone:** create `subscription_charges` for bills entering the reminder window and for every one that passed unpaid, move `next_billing_date` past today, schedule their notifications; mark overdue charges.
3. **Every day at 3:00 AM:** permanently delete data in Trash > 30 days and accounts whose deletion was requested > 30 days ago.

**Implementation notes**

- ORM: Drizzle (`drizzle-orm/neon-serverless`); RLS via `pgPolicy` + `withUser()` (`src/db/index.ts`). Cross-user jobs use the owner role.
- Recurring event occurrences are computed on the server with an RRULE library (`rrule` in Node), then merged with `event_exceptions`.
- Data export = one JSON file per user-owned table + CSV for tasks, transactions, subscriptions and notes.

## Planned tables and columns

Same conventions as above (`id`, `user_id` with RLS, `created_at`, `updated_at`).

**subscriptions** — new columns

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| kind | text | check in (expense, income, transfer), default expense | Recurring bill, income or transfer |
| to\_wallet\_id | uuid | FK wallets, null; required only when kind = transfer | Destination account |

`category_id` is required except for transfers (same rule as `transactions`).

**wallets** — new columns

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| statement\_day | smallint | 1–31, null; only for type = credit | Statement closing day |
| due\_day | smallint | 1–31, null; only for type = credit | Payment due day |

**payees**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| name | text | not null; UQ (user\_id, lower(name)) | "Kopi Kenangan" |
| default\_category\_id | uuid | FK categories, null, on delete set null | Last category used, for suggestions |

**transactions** — new columns

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| payee\_id | uuid | FK payees, null, on delete set null |  |
| goal\_id | uuid | FK goals, null, on delete set null | Contribution to / withdrawal from a goal (transfers) |
| debt\_id | uuid | FK debts, null, on delete set null | Lending, borrowing or a repayment |

**transaction\_splits** — parts of a split expense; when a transaction has splits, budgets use the splits instead of its `category_id`.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| transaction\_id | uuid | FK transactions, on delete cascade |  |
| category\_id | uuid | FK categories (kind = expense) |  |
| amount | bigint | not null; check amount > 0 | Σ parts = transaction amount (checked by the app in the same DB transaction) |
| note | text | null |  |

**transaction\_templates**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| name | text | not null | "Lunch" |
| type | text | check in (income, expense, transfer) |  |
| amount | bigint | null; check > 0 | Empty = asked when used |
| wallet\_id, to\_wallet\_id | uuid | FK wallets, null |  |
| category\_id | uuid | FK categories, null |  |
| payee\_id | uuid | FK payees, null |  |
| note | text | null |  |
| position | integer | not null |  |

**goals** — savings goals.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| name | text | not null | "Laptop" |
| target\_amount | bigint | not null; check > 0 |  |
| target\_date | date | null |  |
| wallet\_id | uuid | FK wallets, null | Account the savings go to |
| tone | text | check in (brand, peach) |  |
| archived\_at | timestamptz | null |  |

Progress is computed from transactions with this `goal_id`, not stored.

**debts**

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| direction | text | check in (i\_owe, owed\_to\_me) |  |
| person | text | not null |  |
| amount | bigint | not null; check > 0 | Original amount |
| due\_date | date | null |  |
| note | text | null |  |
| settled\_at | timestamptz | null | Set when the remaining amount reaches 0 |

Remaining = `amount` − Σ repayment transactions with this `debt_id`.

**user\_ai\_keys** — the user's own Gemini API key; 1:1 with users. Excluded from the data export.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | PK, FK users |  |
| ciphertext | text | not null | AES-256-GCM of the key (base64, auth tag appended); the key is derived per user (HKDF, salt = user id) from `BETTER_AUTH_SECRET` |
| iv | text | not null | 12-byte nonce (base64), new on every save |
| last4 | text | not null | Shown in Settings |
| verified\_at | timestamptz | not null | Test call succeeded |
| failed\_at | timestamptz | null | Last time Google rejected the key |

**ai\_actions** — Assistant write proposals and their outcome (no chat messages). A write tool only stores a proposal; Confirm runs it.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| tool | text | not null | e.g. `create_transaction` |
| summary | text | not null | What the confirmation card showed |
| input | jsonb | not null | Validated tool arguments, with names resolved to ids |
| status | text | not null, check | proposed, confirmed, undone |
| affected | jsonb | null | What Confirm changed, used for Undo; set on Confirm |
| expires\_at | timestamptz | not null | Proposal can't be confirmed after 10 minutes |
| confirmed\_at | timestamptz | null |  |
| undone\_at | timestamptz | null |  |

**ai\_usage** — daily request count, shown in Settings.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| user\_id | uuid | PK, FK users |  |
| day | date | PK | In the user's time zone |
| requests | integer | default 0 |  |

**usage\_events** — first-party events for the success metrics; no content.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| name | text | not null | app\_opened, capture\_saved, bill\_missed, ai\_confirmed, ai\_undone |
| props | jsonb | null | e.g. `{ kind: "task", ms: 5200 }` |
| occurred\_at | timestamptz | default now() |  |

Purged after 13 months by the 3:00 AM job.

**user\_settings** — new columns

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| ai\_enabled | boolean | default false | Assistant on/off |
| ai\_consented\_at | timestamptz | null | Accepted the provider terms |
| weekly\_goal\_kind | text | check in (tasks, budget, savings), default tasks | TY-14 |
| weekly\_goal\_ref\_id | uuid | null | The goal, when kind = savings |
| today\_layout | jsonb | null | Card order and hidden cards (TY-10) |
| usage\_events\_enabled | boolean | default true | AC-24 |
| sample\_data | jsonb | null | TY-15: ids of the sample rows per table, so "Remove sample data" deletes exactly them |
| last\_export\_at | timestamptz | null | AC-30: when the last export started |

**links** — linked items between any two records (CX-09, v1.3). Shared group; RLS like the other tables.

| Column | Type | Constraint | Notes |
| --- | --- | --- | --- |
| id | uuid | PK, default uuidv7() |  |
| user\_id | uuid | FK users, on delete cascade; RLS |  |
| a\_kind | text | not null; check in (task, event, note, transaction, subscription, goal, debt, wallet) | Kind of the first record |
| a\_id | uuid | not null | Id of the first record (no FK: it points to one of several tables) |
| b\_kind | text | not null; same check as `a_kind` | Kind of the second record |
| b\_id | uuid | not null |  |
| created\_at | timestamptz | not null, default now() |  |

- Unique per unordered pair: the app stores the pair in a fixed order (smaller `(kind, id)` as `a`), with UQ (`user_id`, `a_kind`, `a_id`, `b_kind`, `b_id`) and a check that a record is not linked to itself.
- Read in both directions: the links of a record are the rows where it is `a` **or** `b` (indexes on (`user_id`, `a_kind`, `a_id`) and (`user_id`, `b_kind`, `b_id`)).
- No foreign keys, so the app deletes a record's links when the record is permanently deleted; links of a soft-deleted record are hidden and come back on Restore.
- The existing `tasks.event_id` and `notes.event_id` links stay; the detail view shows them together with `links` rows.
