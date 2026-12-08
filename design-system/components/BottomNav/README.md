# BottomNav

Mobile navigation: a 72px `radius-lg` card floating at the bottom, four destinations plus the "Add" FAB in the middle.

- Fixed contents: Today, Agenda, (FAB), Finance, Notes. Todo opens from Today.
- The bar is `inverse` (dark in both themes), the FAB is `orange`. Active destination: `aria-current="page"`, a white `on-inverse` label and the icon in a white circle (not just a color change). Labels always show; never icons alone.
- Keep `space-4` from the screen edges and add `env(safe-area-inset-bottom)`.
