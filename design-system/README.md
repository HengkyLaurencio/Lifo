# Lifo

Lifo is the design system for a personal dashboard: tasks, agenda, finance, subscriptions and notes in one app. The palette has only four colors, taken from one reference: **petrol teal** (brand and action), **peach** (warm cards), **orange** (small accent dots) and **slate** (sidebar, balance card, bottom nav), on a light bluish-gray canvas with white cards. There are **light** and **dark** themes with the same tokens.

## Start from the mockups

The cards in the **Mockup** group show every part of this system working together. Use them as the layout reference before building any page:

- `DashboardDesktop`: the Today page at 1280×800, made of a sidebar, main content and a right rail.
- `DashboardMobile`: four 375×812 screens (Today, Finance, Subscriptions, Agenda) with a slate bottom nav and an orange FAB.
- `Themes`: the same screen side by side in the light and dark themes.

Every block in the mockups is a component listed below; don't create a new variant when an existing component is enough.

## Principles

1. **Flat, not shadowed.** `surface` cards on `canvas` are separated by color, not shadow (`shadow-card` is nearly invisible). `shadow-pop` is only for floating things: sheets, toasts, bottom nav.
2. **Four colors, no more.** Teal, peach, orange, slate. No per-module colors; icons and chips use `hr-tone-brand` (normal) or `hr-tone-peach` (needs attention). Red and green are for status only.
3. **One teal card, one slate.** Each screen has at most one colored `HighlightCard` (teal, or peach for subscriptions) and one `inverse` element (sidebar/balance card/bottom nav). The rest is white.
4. **Numbers are the content.** Balances, task counts and subscription totals are written large with `number-xl` / `number` (Bricolage Grotesque) and `tabular-nums`. Their labels are small (`caption`, `ink-muted`).
5. **Orange is seasoning.** Only the FAB, play/action buttons on cards, notification dots, link underlines and the dot on the logo's i. Never as text.
6. **Red only for problems.** Normal spending is written in `ink` with a "−" sign. `negative` is only for an exceeded budget, bills due today, missed deadlines and errors.

## Color

| Role | Token | Used in |
| --- | --- | --- |
| Brand (teal) | `brand` + `on-brand` | Goal HighlightCard, logo, current-month bar, progress |
| Action (teal) | `action` + `on-action` | primary buttons, done checkbox, active segmented tab, selected day |
| Soft teal | `brand-soft` + `brand-ink` | stat tile icons, chips, avatars, soft buttons |
| Peach | `peach` + `on-peach` | HighlightCard `is-peach` (subscription total), name highlight in the greeting |
| Soft peach | `peach-soft` + `peach-ink` | "Important" chip, upcoming-bill icon, the user's avatar |
| Orange | `orange` + `on-orange` | FAB, button on the balance/peach card, notification dot, link underline |
| Slate | `inverse` + `on-inverse` / `on-inverse-muted` | sidebar, balance card, bottom nav, toast |
| Status | `positive`, `negative` | income / upward trend; problems and errors |

Orange and peach are never used as text color on white. Subscription logos use an initial in a teal or peach tone.

## Light and dark themes

Every color token has a value for both themes; components don't need to know which theme is active. The theme is set with the `data-theme="light|dark"` attribute on `<html>` (defaults to `prefers-color-scheme`; selectable in Settings: Light, Dark, System).

| Token | Light | Dark |
| --- | --- | --- |
| `canvas` | #eef2f4 | #0f171b |
| `surface` | #ffffff | #18232a |
| `ink` / `ink-muted` | #1b262c / #5b6a72 | #edf2f4 / #9fb0b8 |
| `action` | #2f6f86 | #7cc0d8 (light teal, dark text) |
| `brand` | #2f6f86 | #3a7d95 |
| `peach` | #f6d3bf | #efc2a6 |
| `orange` | #f39a3d | #f39a3d |
| `inverse` (slate) | #46606e | #22313a |

- In the dark theme, `surface` cards are slightly lighter than `canvas`; still no shadows.
- Teal, peach and orange are nearly the same in both themes so the brand stays recognizable; what changes is the background, text and `action`.
- The `Themes` card shows the same dashboard in both themes; use it to check new components.

## Typography

No serifs. Two sans families:

- **Bricolage Grotesque** (Google Fonts) for the `greeting`, `display-sm` page titles and `number-xl` / `number` figures. Tight tracking (−0.02 to −0.03em), weight 700.
- **Plus Jakarta Sans** (Google Fonts) for everything else: `title-lg`, `title`, `body`, `body-strong`, `label`, `caption`, `overline`.
- The user's name in the greeting is wrapped in `.hr-hl`, a pill-shaped peach highlight: "Good morning, **Rina**".
- US English formatting via `Intl` locale `en-US`, currency IDR: `IDR 4,560,000`, compact `IDR 85K` / `IDR 3.24M`, time `6:00 PM`, date `Dec 8, 2026`, days `Mon Tue Wed Thu Fri Sat Sun`.

## Space, shape and shadow

- 4px grid: `space-1` … `space-12`. Card padding `space-5`, gap between cards `space-3` (bento grid), gap between blocks `space-6` on desktop and `space-4` on mobile.
- Large, soft radii: cards, nav and sheets `radius-lg` (28px); list rows and sidebar items `radius-md` (18px); inputs `radius-sm` (12px); buttons, chips, progress, avatars and highlights `radius-pill`.
- HighlightCard decoration: two thin line rings in the right corner, from CSS. No gradients, photos or illustrations.

## Layout

- **Desktop (≥1024px):** 220px `Sidebar` · main content · 320px right rail. Page padding `space-6`.
- **Tablet (768–1023px):** the sidebar narrows to icons only (72px); the right rail moves below the content.
- **Mobile (<768px):** one column, padding `space-4`, a floating slate `BottomNav` with an orange FAB in the middle. Leave 112px empty below the content.
- **Today** page order: `PageHeader` → 4 white `StatTile`s (tasks, spending, events, upcoming bills) → goal `HighlightCard` (teal) → tasks + spending; rail: balance (inverse) → agenda → subscriptions due.
- Desktop navigation: Today, Todo, Agenda, Finance, Subscriptions, Notes. Mobile: 4 tabs + FAB; Todo opens from Today, Subscriptions from Finance.

## Subscriptions

Every subscription has a name, amount, cycle (monthly/yearly) and next billing date. Remind the day before and on the day. On the billing date, create a "Subscriptions" transaction that can be confirmed from a toast. The total is shown per month (yearly divided by 12) along with an estimate per year; paused subscriptions are not counted.

## States and interaction

- Hover: neutral button → `surface-sunken`; primary button → `action-hover`; soft button → full `brand` fill.
- Keyboard focus: 2px `focus` outline (= `action`), 2px offset, on every interactive element.
- Disabled: 45% opacity and `cursor: not-allowed`; write the reason in the hint.
- Done: checkbox filled with `action`, title struck through in `ink-muted`, then the toast "Task marked done · Undo".
- Motion: 150ms ease-out for hover and toggles, 250ms for sheets entering. Turn off all animation under `prefers-reduced-motion`.

## Icons and identity

- Use [Lucide](https://lucide.dev) (the shadcn/ui default): 20px, stroke 1.75, `currentColor`; 14–18px in chips and tiles. Icons in this system's previews are drawn close to Lucide; in the app, use the real Lucide package.
- Icons sit in a 36px circle or a 40px `radius-md` square with `hr-tone-brand` or `hr-tone-peach`.

### Logo

- **Mark:** a teal square with 14/48 corners holding a white L that bends softly (the path of a day), and an orange dot at the top right (the "now" moment).
- **Wordmark:** lowercase "lifo", Bricolage Grotesque 800, tracking −0.04em; the dot on the i is replaced by an orange circle.
- **Lockup:** mark on the left, a gap of 0.3× the mark's height, wordmark height ≈ 0.8× the mark. Clear space around the logo is at least half the mark's width.
- **Variants:** on light/dark backgrounds use the teal mark; on teal use a white mark with a teal L; mono (one `ink` color) for print and watermarks. Minimum size: mark 16px, wordmark 64px wide.
- Don't rotate it, add shadows or gradients, or change the color of the orange dot.
- No emoji, 3D illustrations or stock photos in the UI. Avatars use initials.

## Charts

- Category breakdown: `DonutChart`, at most 4 segments (3 largest + Other), total in the middle, a percent legend is required. Color order: `brand-ink`, `brand`, `peach-ink`, `line-strong`.
- Monthly trend: `BarChart`, current month `brand` with a value label, other months `line-strong`.
- Budget per category: teal `Progress` (`brand`); turns `negative` above 100%.
- Numbers are always written as text near the chart; charts get `role="img"` and an `aria-label` with the numbers.

## Language and voice

Casual English, addressing the user as "you". Short sentences, no strings of exclamation marks.

- Buttons start with a verb: "Add task", "Log transaction", "Save".
- The greeting follows the time of day: "Good morning, Rina".
- Encouragement only as needed: "Almost there, Rina." rather than "Amazing!!!".
- Subscription reminders name the service and amount: "Spotify Premium IDR 54,990 is billed today".
- Empty states give one next step: "No tasks for today. Add one small task to keep moving."
- Toasts use a specific past-tense sentence: "IDR 18,000 transaction deleted".

## Accessibility

- Every text pair passes 4.5:1 in both themes, including `on-brand` on teal, `on-peach` on peach, `on-orange` on orange and `on-inverse-muted` on `inverse`; `line-strong` passes 3:1 for control borders and chart bars.
- Income and spending are distinguished by a `+`/`−` sign as well as color.
- Touch targets are at least 40px (buttons 40px, list rows ≥56px, FAB 52–56px).
- Checkboxes and switches use `role="checkbox"` / `role="switch"` + `aria-checked`; sheets use `role="dialog"` + `aria-modal`.

## Implementation (Next.js + Tailwind + shadcn/ui)

The tokens here compile to CSS variables (`--canvas`, `--brand`, `--action`, `--space-4`, `--radius-lg`, …), with the dark theme under `[data-theme="dark"]`. In Tailwind, map them in `theme.extend`:

```js
colors: {
  canvas: 'var(--canvas)', surface: 'var(--surface)', sunken: 'var(--surface-sunken)',
  ink: 'var(--ink)', muted: 'var(--ink-muted)', line: 'var(--line)',
  action: { DEFAULT: 'var(--action)', fg: 'var(--on-action)' },
  brand: { DEFAULT: 'var(--brand)', fg: 'var(--on-brand)', soft: 'var(--brand-soft)', ink: 'var(--brand-ink)' },
  inverse: { DEFAULT: 'var(--inverse)', fg: 'var(--on-inverse)', muted: 'var(--on-inverse-muted)' },
  peach: { DEFAULT: 'var(--peach)', fg: 'var(--on-peach)', soft: 'var(--peach-soft)', ink: 'var(--peach-ink)' },
  orange: { DEFAULT: 'var(--orange)', fg: 'var(--on-orange)' },
  positive: 'var(--positive)', negative: 'var(--negative)',
},
borderRadius: { sm: 'var(--radius-sm)', md: 'var(--radius-md)', lg: 'var(--radius-lg)' },
boxShadow: { card: 'var(--shadow-card)', pop: 'var(--shadow-pop)' },
fontFamily: { display: 'var(--font-display)', sans: 'var(--font-sans)' },
```

The components in this system are `hr-*` CSS classes in `components/bundle.css`, with no JavaScript. Use them directly, or as the reference when styling shadcn/ui components (Button, Input, Switch, Sheet, Toast).
