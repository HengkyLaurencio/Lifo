# Implementation plan: Google Calendar, both ways

Read and write Google Calendar from Agenda (AG-11). Status: built, Dec 24, 2026 (all four phases). The iCal import described below, and the move from it, were removed right after: Google Calendar is the only outside calendar now.

Before this, AG-11 was a one-way import of a secret iCal address (`src/lib/ics-sync.ts`), refreshed daily or by hand. An iCal address can't be written to, so this needs the Google Calendar API.

## Decisions

| Topic | Decision |
| --- | --- |
| Permission | A separate "Connect Google Calendar" button in Settings. Sign-in keeps asking for nothing more than it does now |
| Accounts | One connected Google account per user in v1; it may differ from the sign-in account |
| Source of truth | Google, for the calendars picked there. Lifo keeps a copy |
| Writes | Google first, then the copy. If Google refuses or can't be reached, nothing changes in Lifo and the form shows the error |
| Conflicts | The event is reloaded from Google and the user is asked to try again. Nothing is merged silently |
| Lifo's own data | Reminders, notes, tasks and links on an event stay in Lifo and survive every sync |
| Events with guests | Read-only in v1, with "Open in Google Calendar" |
| Library | Plain `fetch`; no `googleapis` dependency |

**Not in v1:** inviting guests, creating Meet links, several Google accounts, moving events between a Lifo and a Google calendar, uploading existing Lifo calendars, Outlook and CalDAV.

## Google Cloud setup (done by hand, once)

1. Enable the Google Calendar API in the project that already serves sign-in.
2. Add the scopes `calendar.events`, `calendar.calendarlist.readonly`, `openid` and `email`. The last two are for showing which account is connected.
3. Add the redirect address `/api/google/callback` for localhost and production.
4. Set the publishing status to **In production**. In Testing, refresh tokens [expire after 7 days](https://developers.google.com/identity/protocols/oauth2).
5. Leave the app unverified while it has [fewer than 100 users](https://support.google.com/cloud/answer/13464323). Users see a warning screen when connecting. The [100-user cap](https://support.google.com/cloud/answer/15549945) counts for the life of the project.

The Cloud Console marks which scopes are sensitive; check it at step 2.

## How it fits together

```
Agenda form, quick add, Assistant, Undo
        |
        v
event actions --> Lifo calendar --> database (as now)
        |
        +------> Google calendar --> Google API --> saveGoogleEvents() --> database
                                                          ^
open Agenda or Today, "Sync now", daily job, webhook --> changes since syncToken
```

The answer to a write and the result of a sync go through the same `saveGoogleEvents()`. There is one place that turns a Google event into a Lifo event.

## Data

New table `google_connections` (row-level security, left out of the export like other secrets):

| Column | Notes |
| --- | --- |
| `user_id` | Primary key, cascade |
| `email` | Shown in Settings |
| `refresh_token`, `refresh_iv` | AES-256-GCM, as for the Gemini key |
| `access_token`, `access_iv`, `access_expires_at` | Encrypted; saves a token request on every write |
| `status` | `active` or `reconnect` |

New columns:

| Table | Columns |
| --- | --- |
| `calendars` | `google_id`, `google_writable`, `sync_token`; in phase 4 also `channel_id`, `channel_resource_id`, `channel_token_hash`, `channel_expires_at` |
| `events` | `etag`, `google_link`, `google_locked` (guests, or a type other than `default`) |

`events.external_source` becomes `google` and `external_id` holds the Google event id. The existing unique index on calendar and external id is used as it is.

`encryptKey()` in `src/lib/ai/crypto.ts` derives its key for one purpose, `lifo:gemini-api-key`. It gets a purpose argument, so the two secrets don't share a key.

## Phase 1: connect and read

**Goal:** chosen Google calendars show in Agenda and Today, and changes arrive without copying an address.

1. **Connect.** `/api/google/connect` and `/api/google/callback`, both behind `requireUnlocked()`. A random `state` in a short-lived HttpOnly cookie, bound to the session, is checked before the code is used. Ask with `access_type=offline` and `prompt=consent`, so a refresh token is returned.
2. **Pick calendars.** Settings lists the user's Google calendars with a switch each. Turning one on creates a Lifo calendar. Calendars the user can only view are marked read-only.
3. **First sync.** `src/lib/google-calendar.ts` reads every page with `singleEvents=false`, then saves everything and the `syncToken` in one transaction. Exceptions can arrive before their series, so series are saved first.
4. **Later syncs.** Only changes since `syncToken`. A [410 answer](https://developers.google.com/workspace/calendar/api/guides/sync) means a full read: update by id, then delete what is missing. Lifo's rows are not wiped first, because that would lose reminders and links.
5. **When.** After Agenda or Today opens if the last sync is over 5 minutes old, on "Sync now", and in the daily bills job. The page shows the copy at once and refreshes when the sync finishes.
6. **Moving from iCal.** When a picked calendar is already imported by address, its Lifo calendar is converted. Rows are matched by `iCalUID` and get the Google id, so reminders, notes and links stay.
7. **Disconnect.** Revoke the token and keep the events as ordinary Lifo events, as "Stop syncing" does now. Deleting the account also revokes it.

**Mapping rules**

| Google | Lifo |
| --- | --- |
| All-day `date`, exclusive end | Local midnights, exclusive end (already the same) |
| `recurrence` lines | `recurrence_rule` plus `recurrence_until`; `EXDATE` becomes a cancelled exception |
| `start.timeZone` | `events.time_zone` |
| Changed or cancelled occurrence | `event_exceptions`, by `originalStartTime` |
| Rule Lifo can't store (several rules, `RDATE`) | Shown, and `google_locked` |
| Birthday, working location, out of office, focus time | Birthdays and working location are skipped; the others are locked |

**Done when:** an event made, moved or deleted in Google shows correctly in Lifo; a second sync with no changes writes nothing; reminders survive a sync and the move from iCal.

## Phase 2: write single events

**Goal:** events that don't repeat can be created, edited and deleted from every place in Lifo.

1. **One rule for "can this be changed".** `isSynced()` in `src/lib/agenda.ts` and two separate `icsUrl` checks in `src/lib/ai/tools.ts` decide this today. They become one function: iCal is read-only, Google depends on `google_writable` and `google_locked`.
2. **Route the writes.** Every path that changes an event has to reach Google:

   | Path | File |
   | --- | --- |
   | Create, edit, delete, Undo | `src/app/(app)/agenda/actions.ts`, `src/lib/agenda-db.ts` |
   | Assistant: confirm and Undo (it writes exceptions itself) | `src/lib/ai/tools.ts` |
   | Quick add | Uses `createEvent`, so nothing extra |
   | Sample data (writes to the default calendar) | `src/app/(app)/today-actions.ts`: always use a Lifo calendar |
   | Deleting a calendar | Only removes it from Lifo, never from Google; the dialog says so |

3. **No network inside a transaction.** `withUser()` holds a database connection. The order is: read and check, close; call Google; save the answer.
4. **Create.** Lifo's UUID without dashes is a [valid Google event id](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert), so a repeated request doesn't make a second event.
5. **Edit.** Send only the changed fields, with the stored `etag`. This keeps what Lifo doesn't show: Meet links, colors, attachments. On 412: sync, then "This event changed in Google Calendar. Check it and try again."
6. **Guests.** Always send `sendUpdates=none`. The [default](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) can email external guests.
7. **Failures.** 401: refresh the token once. Token no longer valid: status `reconnect`, a notice in Agenda and Settings, reading still works. Limits, 5xx or no answer: "Google Calendar didn't answer. Nothing was changed."
8. **Until phase 3,** repeating events in Google calendars stay read-only and the form hides Repeat for them.

**Done when:** every path in the table works on a Google calendar; a lost connection leaves both sides the same; an edit from Lifo keeps the Meet link.

## Phase 3: repeating events

| In Lifo | In Google |
| --- | --- |
| Create | Insert with `recurrence` and `timeZone` ([required](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) for a series) |
| Only this one | Find the occurrence with `events.instances` and `originalStart`, then change or cancel it |
| All events | Change the series |
| This and following | Create the new series, then end the old one the day before. If ending fails, delete the new one |

After a change to a series, its exceptions are read again from Google (`events.list` by `iCalUID`) instead of being worked out in Lifo.

Google's guide doesn't describe "This and following", so test that one first.

**Done when:** each scope gives the same occurrences in Lifo and Google for a weekly class, a series in another time zone and an all-day yearly event.

## Phase 4: changes arrive by themselves (optional)

`POST /api/google/webhook` receives Google's signal and syncs that calendar.

- The signal holds [no event data](https://developers.google.com/workspace/calendar/api/guides/push). Check the channel id and the secret token, answer right away, sync afterwards.
- Channels don't renew themselves: the daily job replaces those that end within 2 days.
- Signals can be lost, so the syncs of phase 1 stay.
- A sync can change reminders, so it calls `markActive()`.
- It needs a public HTTPS address and can't be tried on localhost.

Build it only if waiting for the next page open turns out to be a problem.

## Tests

- **Unit:** both mapping directions, using saved Google answers: all day, time zones, exceptions, unsupported rules.
- **Database, with a fake Google:** a repeated sync, 410, deleted events, two syncs at once, reminders kept, the move from iCal, row-level security on the new table.
- **Writes:** 412, 401 followed by a refresh, a revoked token, no answer. Each checks that Lifo is unchanged.
- **By hand:** a separate test calendar in a real account.

## Risks

| Risk | Handling |
| --- | --- |
| Two syncs overlap | Lock the calendar row when saving; drop the result if `sync_token` moved meanwhile |
| Google saved but Lifo didn't | The next sync brings it in |
| Undo of a deleted event | Google says deleted events can be restored but documents no call. Try setting `status` to `confirmed` before phase 2; otherwise Undo makes a new event and moves the reminders and links to it |
| `If-Match` with `patch` | Google documents it for changes in general, not for `patch` by name. Try it before phase 2; otherwise read the event, then `update` |
| `BETTER_AUTH_SECRET` changes | Tokens can't be read: status `reconnect` |

## Docs to update when built

`03-agenda.md` (AG-11, the read-only rule), `07-account-settings.md` (the connection), `08-assistant.md`, `ERD.md`, the PRD change log.
