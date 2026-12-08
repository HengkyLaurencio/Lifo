# Progress

An 8px pill bar and a ring for the weekly goal and budget per category.

- Bar: `.hr-progress > span` with `style="width:70%"`. Color via `--bar` (default `action`); a budget >100% uses `--bar: var(--negative)`.
- Ring: `.hr-ring` holding an SVG with two circles (`.hr-ring-track`, `.hr-ring-fill` with `stroke-dasharray`) and the number in the middle.
- Always write the number ("70%", "IDR 640K / IDR 800K") next to it; add `role="progressbar"` and `aria-valuenow`.
