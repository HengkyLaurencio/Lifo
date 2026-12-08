# NoteCard

A compact note card: tag chip, title, a two-line preview, then the date; used in the notes grid and the desktop rail.

- Structure: `.hr-note` > `hr-tone-*` chip + `.hr-note-title` + `.hr-note-body` (clamped to 2 lines) + `.hr-note-foot`.
- The chip tone follows the tag, not the module: assign one tone per tag and use it consistently.
- Notes grid: columns at least 240px, gap `space-3`. Pinned notes show first with a pin icon in the footer.
