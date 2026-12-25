// WEB-254: this session's best against the best driven before it, outside the debrief too: the head's PB chip, Compare ▸ My recordings, and one
// line when a new personal best came in without the debrief to say it (LibraryController's pb_moment). Fetched when asked for.
import type { Session } from '../contracts'
import { toast } from '../kit/toast'
import { recordingOf, standing, unsure, type Standing } from '../store/pbMark'
import type { SessionRecord } from '../store/sessions'
import { lapTime } from './format'
import { setPanels } from './panels'
import { store } from './store'

export interface Before { stood: Standing; rec: SessionRecord | null }
/** The best before this one, and its recording where this browser can still open it. */
export async function before(s: Session): Promise<Before | null> {
  const stood = await standing(s)
  return stood?.prev ? { stood, rec: await recordingOf(stood.prev, s.track.name!) } : null
}
export function beside(rec: SessionRecord): void {
  void import('./reference').then((m) => m.compareWith(rec)).then(async (no) => {
    if (no) return void toast(no, { bad: true })
    if (store.get().cross) return
    // its film is asked for: Compare says which file
    ;(await import('./ComparePicker')).startAt('mine')
    setPanels({ picker: true })
  }).catch((e) => { console.error(e); toast("That comparison didn't open. Try again", { bad: true }) })
}
/** The PB chip: the two videos, or why not. */
export async function compareBest(s: Session): Promise<void> {
  const b = await before(s)
  if (b?.rec) beside(b.rec)
  else toast(b ? `Your best before this, ${lapTime(b.stood.prev!.timeS)}, is no longer in this browser to open` : 'No earlier recording here to compare with')
}
/** A new recording whose debrief did not open: its new best is said all the same, once the library has it. */
export function moment(s: Session): void {
  let asked = false
  const say = (): void => {
    if (store.get().session !== s) return off()
    if (!store.get().pb || asked) return
    asked = true
    queueMicrotask(off)
    void before(s).then((b) => {
      if (b?.stood.kind === 'new') toast(`New personal best: ${lapTime(s.summary.fastestS)}${unsure(b.stood) ? '' : `, ${Math.abs(b.stood.gapS).toFixed(2)} s quicker`}`, { ms: 8000, ...(b.rec ? { action: { label: 'Compare', run: () => beside(b.rec!) } } : {}) })
    }).catch((e) => console.warn('[best]', e))
  }
  const off = store.subscribe(say)
  say()
}
