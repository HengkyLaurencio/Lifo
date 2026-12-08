# HighlightCard

A fully colored card for the most important thing on screen. The default variant is teal (`brand`) for goals; `is-peach` for the subscription total; `is-inverse` slate for the balance. At most one colored card and one slate card per screen.

- Structure: `.hr-hero` > `.hr-hero-label` (icon + overline) > `.hr-hero-title` + `.hr-hero-sub` **or** `.hr-hero-value` + `.hr-delta`; optional `.hr-hero-foot` with progress, and `.hr-hero-btn` at the top right.
- Text uses `on-brand` (teal), `on-peach` (peach) or `on-inverse` (slate). The two thin line rings in the right corner come from CSS; don't add images or gradients.
- Progress inside a colored card uses the card's own text color with a transparent track.
- When a HighlightCard is present, that screen's main button is not `hr-btn-primary`; use `hr-btn-soft`.
