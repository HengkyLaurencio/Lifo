# Logo

The Lifo logo: a teal square mark holding a softly bending L and an orange dot, plus the lowercase "lifo" wordmark with an orange dot on the i.

- Mark: `mark()` in `build.py` / 48×48 SVG — `brand` square rx 14, white L stroke 6.5 with round caps, `orange` dot r 5 at (32, 15.5). The L = the path of a day; the dot = "now".
- Wordmark: Bricolage Grotesque 800, tracking −0.04em, lowercase. Write `l<span class="hr-logo-i">ı</span>fo` (dotless i + an orange circle from CSS). Put `aria-label="Lifo"` on the wrapper.
- Horizontal lockup: the mark is ~1× the wordmark's cap height, gap 0.25× the mark. In the sidebar: 30px mark + 24px wordmark (`hr-wordmark`).
- Variants: teal on surface (primary, both themes); still teal on slate; on teal, a white mark with a teal L; mono in a single `ink` color.
- Minimum size: mark 16px (favicon), lockup 64px wide. Clear space at least half the mark's width.
- Don't: rotate, stretch, add shadows or gradients, or change the orange dot to another color (except mono).
