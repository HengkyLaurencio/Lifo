# SubscriptionList

A list of recurring subscriptions: an initial logo in a toned square, the name, cycle and next billing date, the amount, and a due chip.

- Structure: `.hr-sub` > `.hr-sub-logo.hr-tone-*` (first letter, not the brand logo) + `.hr-sub-body` + `.hr-sub-right` (`.hr-sub-amount` + chip).
- Due chip: today or overdue → `hr-chip-danger`; ≤7 days → `hr-tone-peach` ("in 4 days"); otherwise no chip. Size `hr-chip-sm`.
- Paused subscriptions: `is-paused` (name and amount in `ink-muted`, meta "paused"); not counted in the total.
- The summary uses a `HighlightCard`: total per month (yearly divided by 12), number active, and an estimate per year.
- Behavior: remind the day before and on the day; on the billing date, create an automatic transaction in the "Subscriptions" category that can be confirmed or undone from a toast.
- In the desktop rail and the balance card, show only the compact version (date only) for bills due within 7 days.
