# TaskItem

A task row on a white `radius-md` card: a round checkbox, a `body-strong` title, `caption` time meta.

- The checkbox is a `<button role="checkbox" aria-checked>` with the class `hr-check`; when done it shows a check and the row gets `data-done` (title struck through).
- Missed deadline: the meta gets `is-late` (`negative` color) and the text "Overdue".
- The consumer provides the title, time and toggle handler; an optional ⋮ menu on the right (`hr-btn-icon`).
