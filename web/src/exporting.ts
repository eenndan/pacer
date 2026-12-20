// WEB-39: whether an export is in progress, from the click that starts it until it is saved,
// cancelled or fails. main.ts's drop handler holds a new recording while it is set. It was read
// off the DOM (`[data-export=running]`), which lagged the click twice: by a render, and by the
// whole export chunk's load when the lazy stand-in (app/lazySlots.tsx) took the click — a drop in
// either gap replaced the session under the export. A module of its own: main.ts stays small.
// WEB-69: a drop refused while it runs is held and opened when it ends, as the refusal's line says
// (it once stayed on screen after the export, and the dropped recording never opened).
let on = false
let after: (() => void)[] = []
export const exporting = (): boolean => on
export const setExporting = (v: boolean): void => {
  on = v
  if (v || !after.length) return
  const run = after
  after = []
  for (const f of run) f()
}
/** Run `f` once, when the export in progress ends: saved, cancelled or failed. */
export const afterExport = (f: () => void): void => void after.push(f)
