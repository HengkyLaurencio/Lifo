# Notes module

Notes stores free text: ideas, class notes, meeting minutes, shopping lists. As light as a phone notes app, with labels and links to events.

## Purpose

- Capture an idea in seconds before it's forgotten.
- Find old notes again through search and labels.
- Write minutes straight from a meeting or class event.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| NT-01 | Quick writing | Optional title + body; autosaved 1 second after typing stops | P0 |
| NT-02 | Basic formatting | Bold, italic, bulleted/numbered lists, links (stored as Markdown) | P0 |
| NT-03 | Note list | Grid cards (desktop) or a list (mobile), ordered by last edited; 2-line body excerpt | P0 |
| NT-04 | Pin | Pinned notes show at the top | P0 |
| NT-05 | Search | Full-text search over title and body | P0 |
| NT-06 | Delete & Trash | Deleting moves to Trash for 30 days, restorable | P0 |
| NT-07 | Labels | The same labels as Todo; filter by label | P1 |
| NT-08 | Checklists | Checkbox lines inside a note (shopping list); can be turned into a Todo task | P1 |
| NT-09 | Link to event | A note created from an Agenda event keeps the link and shows in the event details | P1 |
| NT-10 | Card color | Teal or peach tone to tell notes apart | P1 |
| NT-11 | Image attachments | Insert photos (whiteboard, receipt) | P2 |
| NT-12 | Templates | Start a note from a template: Meeting, Class, Checklist; event notes use Meeting by default | P1 |
| NT-13 | Full editor from + | "Write note" from the + button opens the full editor (with formatting) instead of a plain text box; the quick note stays available in the universal input | P1 |
| NT-14 | Share into Lifo | Text, links or photos shared from another app (PWA share target) become a new note | P1 |

## Main flows

1. + button → Write note → focus goes straight to the body → type → go back; the note is saved with no Save button.
2. From the event "Internship team meeting" → Write note → the title is filled as "Internship team meeting · Dec 8" and linked to the event.
3. Search "chapter 3" → results with the word highlighted.

## Business rules

- An empty note (no title and no body) is not saved.
- Empty title → the first line of the body is used as the display title.
- The body is at most 100,000 characters per note.
- Deleting an event does not delete its notes; the link becomes empty.

## Acceptance criteria

- [ ] No typing is lost when the app closes suddenly (saved locally first).
- [ ] Search finds a word in the body across 5,000 notes in < 300 ms.
- [ ] A note restored from Trash comes back with its labels and links.

## Data

Tables `notes`, `labels`, `note_labels` (see the ERD).
