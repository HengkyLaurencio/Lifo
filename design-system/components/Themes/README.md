# Themes

The same dashboard in the light and dark themes, side by side, with each theme's seven core colors.

- The theme is chosen with `data-theme="light"` or `data-theme="dark"` on `<html>`; it can also go on a single wrapper (like this card) for previews.
- Default: follow `prefers-color-scheme`. Settings offers Light, Dark and System; store the choice in `localStorage`.
- Components only use tokens, so there are no dark-theme-specific classes. If a new component looks wrong in one of these panels, fix the token, not the component.
- Teal, peach and orange stay; background, text and `action` change. The slate `inverse` darkens in the dark theme so the sidebar and bottom nav aren't too bright.
