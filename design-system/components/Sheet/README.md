# Sheet

A bottom sheet over a `scrim` for creating new items from the FAB: pick a type, fill 2–3 fields, save.

- Structure: `.hr-scrim` > `.hr-sheet[role=dialog][aria-modal]` > handle + title + `Segmented` (`is-full`) + `Input` + category chips + one `hr-btn-primary`.
- At most three required fields; other details are filled in later from the item's page. Focus moves to the first field; Escape and tapping the scrim close it.
- Desktop: shown as a centered 440px dialog with `radius-lg` on all four corners.
