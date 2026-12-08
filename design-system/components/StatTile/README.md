# StatTile

A compact number card: the module icon in a 36px circle, a `number` figure, a `caption` label; used in a row of 3–4 at the top of the Today page.

- A white `surface` card with a toned icon: `hr-tone-brand` for normal numbers, `hr-tone-peach` for ones that need attention (upcoming bills). Only those two tones.
- Structure: `.hr-stat` > `.hr-stat-icon` + `.hr-stat-value` + `.hr-stat-label`.
- One number per tile. Units stick to the number ("8/12", "IDR 85K"); abbreviate large amounts.
