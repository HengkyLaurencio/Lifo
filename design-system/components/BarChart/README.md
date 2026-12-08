# BarChart

Vertical pill bars for the monthly trend; the current month is `action` with a value label, other months `line-strong`.

- Structure: `.hr-bars` (height via `--h`) > `.hr-bar` (`i` with `height:%` + month label). Current month: `is-current` + `.hr-bar-tip`.
- 6 months on mobile, 12 on desktop. No grid lines or Y axis; values show in a tooltip on touch.
