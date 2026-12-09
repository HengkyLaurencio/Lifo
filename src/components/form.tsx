// CX-01: the shared look of every create/edit form (sheets, dialogs, settings cards).
export const fieldLabel = "text-[13px] leading-[18px] font-semibold"
export const hint = "text-xs leading-4 text-ink-muted"
export const select =
  "h-11 w-full rounded-sm border border-line-strong bg-surface px-4 text-[15px] text-ink focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring disabled:cursor-not-allowed disabled:opacity-45"
export const sheetBody = "mx-auto max-h-[90dvh] max-w-lg gap-4 overflow-y-auto px-5 pt-3"
export const sheetTitle = "text-xl leading-7 font-bold text-ink"
/** Save row pinned to the bottom of a scrolling sheet. */
export const formFooter = "sticky bottom-0 -mx-5 flex items-center gap-2 border-t border-line bg-surface px-5 py-3"
export const fieldError = "text-xs leading-4 text-negative"
export const grabber = <span aria-hidden="true" className="mx-auto h-1 w-10 flex-none rounded-full bg-line-strong" />
