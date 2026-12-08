# DashboardDesktop

Mockup of the Today page on desktop (1280×800): a 220px sidebar, main content and a 320px right rail, built only from this system's components.

- **Left column:** slate `Sidebar` with the Lifo logo, six modules, Settings and the profile at the bottom.
- **Main content:** `PageHeader` (greeting with the name highlighted in peach + search + notifications) → 4 white `StatTile`s → goal `HighlightCard` (teal) → `TaskItem`s in a card + spending `DonutChart`.
- **Right rail:** balance `HighlightCard` (inverse, slate) → `Agenda` (week strip + timeline) → compact `SubscriptionList` of bills due.
- One teal card, one slate card; the rest is white with teal- or peach-toned icons. Orange is only small dots (notifications, FAB).
- Gap between blocks `space-6`, between tiles `space-3`. Don't add new blocks above the greeting; if more content is needed, add it below and let the page scroll.
