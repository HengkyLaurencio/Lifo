# PageHeader

The page header: a date eyebrow, a large Bricolage Grotesque title, then actions on the right (search, notifications, avatar, or one primary button).

- The Today page uses `hr-greeting` (the greeting, `greeting`). Module pages use `hr-page-title` (`display-sm`). Both are Bricolage Grotesque.
- Structure: `.hr-header` > `.hr-header-text` (`.hr-eyebrow` + title) + actions.
- The name in the greeting is wrapped in `.hr-hl` (a pill-shaped peach highlight). The greeting follows the time: Good morning (04–12), Good afternoon (12–18), Good evening (18–04).
- Notification dot: add `hr-has-dot` to the icon button and state the count in its `aria-label`.
