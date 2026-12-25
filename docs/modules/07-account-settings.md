# Account, Settings and Notifications module

The base module every other module uses: user identity, preferences (theme, time zone, currency), the notification center, global search, and control over personal data.

## Purpose

- Sign in with a Google account only, then open the app with a PIN or fingerprint/face every time.
- Personalize Lifo: theme (Auto, Light, Dark, System), weekly goal, quiet hours.
- Manage and read every reminder in one place.
- Own your data: export and account deletion.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| AC-01 | Sign in with Google | The only way to sign in and sign up: Google Sign-In (OAuth). No email + password, Apple or other providers | P0 |
| AC-02 | App PIN | A 6-digit PIN must be created on first sign-in; asked every time the app opens or returns from the background | P0 |
| AC-03 | Forgot PIN | "Forgot PIN" → sign in again with Google → create a new PIN; all other sessions are ended | P0 |
| AC-04 | Change PIN | Enter the old PIN → new PIN twice | P0 |
| AC-18 | Unlock with biometrics | Fingerprint, Face ID or Windows Hello instead of typing the PIN, via WebAuthn (passkey). Optional, turned on per device in Settings; the PIN stays as a backup | P0 |
| AC-05 | Onboarding | 3 steps after Google: create a PIN (then an offer to turn on biometrics if the device supports it), first finance account + balance, notification permission | P0 |
| AC-06 | Profile | Name and photo from Google; the nickname (used in the greeting) can be changed | P0 |
| AC-07 | Theme | Auto (time of day): light by day, dark from 5:00 PM to 6:00 AM in the Settings time zone; Light; Dark; System. Auto is the default for new accounts. The choice follows the account; the sky on Today always follows the time (TY-18) | P0 |
| AC-08 | Regional | Time zone (default Asia/Jakarta), currency (IDR), start of week (Monday) | P0 |
| AC-09 | Notification center | List of in-app notifications; mark as read; tap → open its source; kept for 90 days | P0 |
| AC-10 | Notification preferences | On/off per type (tasks, events, subscriptions, budget, summary, credit cards, debts, habits, backup); quiet hours (default 10:00 PM–6:00 AM) | P0 |
| AC-11 | PWA push | Register the device for web push | P0 |
| AC-12 | Devices & sessions | List of signed-in devices and registered biometrics; sign out a device or revoke biometrics remotely | P0 |
| AC-13 | Global search | A search button in the top nav (phones: in the header) on every page opens the command palette (AC-19); search across modules, results grouped by module; a result opens the item itself (`?open=<id>`), a repeating event on its next date. Covers tasks, events, notes, transactions, bills, accounts, goals, debts and categories; an amount ("25k") finds money. Up to 50 per group on the Search page | P0 |
| AC-14 | Data export | Download all data as JSON + CSV per module, with photos as files (asks for the PIN) | P0 |
| AC-15 | Delete account | Confirm with the PIN + a fresh Google sign-in; data is permanently deleted within 30 days | P0 |
| AC-16 | Weekly goal | Percent goal of tasks done (default 80%) for the Today card | P1 |
| AC-17 | Hide balance | Amounts on Today are masked by default; the Money card shows its own when its eye is tapped | P1 |
| AC-19 | Command palette | `Ctrl/⌘+K` or the search button: groups Create / Search / Jump to — create items, search across modules, jump to any page including the Finance sections ("Go to Budgets"), run actions ("Move today's tasks to tomorrow") and "Ask AI" with the typed text | P1 |
| AC-20 | Keyboard shortcuts | `N`, `T`, `E`, `W`, `/`, `Ctrl/⌘+K`, `?` (see the PRD); `?` opens the shortcut list | P1 |
| AC-21 | PWA app shortcuts & share target | Long-press the app icon → Add task / Log transaction / Add event; share text, links or photos from other apps into Lifo (note, or receipt for a new transaction) | P1 |
| AC-22 | Actionable notifications | Push notifications carry buttons: task → Done / Snooze 1h; bill → Paid / Skip; event → Open notes. An action from a locked phone still needs the app unlocked when it changes money (Paid opens the app) | P1 |
| AC-23 | Combined Trash | One Trash page with deleted tasks, transactions and notes; Restore or delete forever per item | P2 |
| AC-24 | Usage events | First-party events (app opened, + tapped → saved with duration, bill missed, assistant action confirmed/undone) stored in Lifo's own database for the success metrics; no content, no third-party analytics; can be turned off | P2 |
| AC-25 | Assistant settings | Enter, test, replace or remove your own Gemini API key; turn the Assistant on/off (default off); see what is sent to Google, requests today, and the log of actions it took (see 8. Assistant) | P1 |
| AC-27 | Google Calendar | Connect or disconnect a Google account, pick its calendars and sync now (AG-11). A permission of its own: sign-in asks for nothing more. The account may differ from the sign-in one | P1 |
| AC-28 | Privacy policy | `/privacy`, open without signing in and linked from the sign-in page: what is stored, who handles it, Google Calendar and the Assistant. Google requires it to publish the OAuth app. Update it when what Lifo stores or shares changes | P1 |
| AC-29 | Restore a backup | Settings → Your data → Restore from a backup: pick the exported ZIP, enter the PIN, see what would be added, then Restore. Adds what is missing; never changes or deletes anything. Data goes in as one transaction, photos one by one after it. Settings, notifications, usage events, the Assistant log and Google calendars are left out. Up to 4.4 MB of compressed data, photos not counted | P1 |
| AC-30 | Backup reminder | A notification at 8:00 AM when the last export, or the start of the account, is over 30 days old; at most one every 30 days; opens Settings → Your data | P1 |
| AC-26 | App errors | Server errors of the last 30 days in Settings: kind, code, route and count, from Lifo's own `error_log`. No message, content or user is stored; purged after 90 days | P1 |

## Security: PIN and biometrics

1. **First time:** Sign in with Google → create a 6-digit PIN (typed twice) → if the device has fingerprint/face, offer "Unlock with your fingerprint?" → go to Today.
2. **Every time the app opens:** if biometrics are on, the phone's built-in fingerprint/face prompt appears right away; if it is cancelled or fails, the lock screen with the PIN keypad. If biometrics are off, straight to the PIN keypad.
3. **Back from the background:** unlock again if the app was left for ≥ 1 minute.
4. **Wrong PIN:** 5 wrong → locked for 5 minutes; 10 wrong → the session on that device ends and the user must sign in with Google again.
5. **Forgot PIN:** sign in with Google again → create a new PIN; other devices are signed out too and every registered biometric is revoked.
6. **The PIN must still be typed** (biometrics not accepted) for: change PIN, data export, restoring a backup, delete account, and once every 7 days so the PIN isn't forgotten.

## Notification types

| Type | Trigger | Time |
| --- | --- | --- |
| Tasks | Task deadline with a time | At that time or x minutes before |
| Events | Event reminder | As chosen (0–60 minutes, 1 day) |
| Subscriptions | Bill approaching / on the day | x days before at 8:00 AM and on the day at 8:00 AM |
| Budget | Category at 80% and 100% | When a transaction is saved |
| Evening summary | Unfinished tasks + spending today; on the last day of the week, the weekly review | 9:00 PM (configurable) |
| Habits | A planned habit not done yet | At the habit's reminder time |
| Backup | Last export over 30 days old | 8:00 AM, at most every 30 days |
| Credit card due | Credit card due day approaching | 3 days before and on the day at 8:00 AM |
| Debt due | Debt due date approaching | 1 day before and on the day at 8:00 AM |

## Business rules

- **Restore** ignores `user_id` in the file and checks every reference under row-level security. A row whose id belongs to another account is skipped, so a backup can't be copied to a second account while the first still has the rows. Parts of an item that is still here (split parts, reminders, exceptions) are left as they are. Links, habit checks, budgets and receipt photos removed since the backup come back, because they look missing.
- The account is created automatically on first Google sign-in; one Google account = one Lifo user (keyed by the Google `sub`, not the email).
- The PIN is stored as a hash (argon2id) on the server, never in plain form; the PIN may not be 6 identical digits or a sequence (111111, 123456).
- PIN checks and the wrong-attempt count happen on the server per user, so they cannot be bypassed by clearing app data.
- The Google session lasts 30 days and is extended while in use; without the correct PIN the session opens no data at all.
- Notifications during quiet hours are delayed until quiet hours end, except events that start during quiet hours. Notification content on a phone's lock screen never shows money amounts.
- One notification per source per scheduled time; schedules are recomputed when the source is changed or deleted.

**Biometric rules**

- Uses WebAuthn with the device's built-in authenticator (`userVerification: required`): Lifo never receives or stores fingerprint/face data, only the passkey's public key.
- The server sends a random challenge on every unlock, then verifies the signature with the stored public key; the result is the same as a correct PIN.
- One passkey is bound to one device and one session; signing out of the device or Forgot PIN revokes it.
- Supported on Chrome/Edge Android, Safari iOS/iPadOS 16+ (including the home-screen PWA), Chrome/Edge desktop with Windows Hello or Touch ID. Devices without support don't show this option.
- Unlocking with biometrics also needs a connection to the server (for the challenge), just like the PIN.

## Acceptance criteria

- [ ] There is no way to sign in other than Google; email/password endpoints don't exist.
- [ ] Every time the app opens (and after ≥ 1 minute in the background) the lock screen appears before any data is shown.
- [ ] With biometrics on, a correct fingerprint/face opens the app without typing the PIN on Android Chrome, iPhone Safari PWA and Windows Hello.
- [ ] Cancelling the biometric prompt always shows the PIN keypad.
- [ ] 5 wrong PINs lock for 5 minutes; 10 wrong PINs end that device's session.
- [ ] Forgot PIN through a fresh Google sign-in works, signs out other devices and revokes all biometrics.
- [ ] Changing the theme applies instantly on every screen without reloading.
- [ ] The export contains all user data and can be read back (valid JSON, UTF-8 CSV).
- [ ] Export, erase and restore gives the same data back; restoring twice adds nothing.
- [ ] Notifications turned off per type are never sent.
- [ ] A notification action (Done, Skip, Snooze) works without opening the app; Paid opens the app and confirms after unlock.
- [ ] No keyboard shortcut fires while the focus is in a text field.
- [ ] The Gemini API key is write-only from the browser's point of view: after saving, only its last 4 characters are shown.

## Data

Tables `users`, `sessions`, `accounts`, `passkeys`, `user_settings`, `push_devices`, `notifications` (see the ERD).
