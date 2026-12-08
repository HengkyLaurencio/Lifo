# DonutChart

A thick 14-unit donut (viewBox 100) for spending by category, with the total in the middle and a percent legend.

- At most 4 segments: the three largest categories, then "Other". Colors in order: `brand-ink`, `brand`, `peach-ink`, then `line-strong` for Other. No other colors.
- Segments are separated by a thin gap; the track behind them is `surface-sunken`.
- The legend is required (percentages as text); the whole donut gets `role="img"` and an `aria-label` with every number.
