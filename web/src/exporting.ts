// WEB-39: whether an export is in progress, from the click that starts it until it is saved,
// cancelled or fails. main.ts's drop handler refuses a new recording while it is set. It was read
// off the DOM (`[data-export=running]`), which lagged the click twice: by a render, and by the
// whole export chunk's load when the lazy stand-in (app/lazySlots.tsx) took the click — a drop in
// either gap replaced the session under the export. A module of its own: main.ts stays small.
let on = false
export const exporting = (): boolean => on
export const setExporting = (v: boolean): void => void (on = v)
