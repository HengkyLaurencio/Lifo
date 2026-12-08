# Input

A 44px text field with a label above and a hint below; the search variant is a pill with a card shadow.

- Structure: `.hr-field` > `label.hr-field-label` + `input.hr-input` + `.hr-field-hint`. Always use a visible label, not just a placeholder.
- Error: `is-error` on the input and hint, plus `aria-invalid="true"`. The message explains how to fix it.
- Search: `label.hr-search` holding the icon and input. Used in the header, not inside forms.
- Amounts: `inputmode="numeric"`, the `IDR` format is shown on blur.
