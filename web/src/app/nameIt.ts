// SRV-100: a kept recording's track named from a list of them: Progress said "Name it and it counts here" and led to the library, where nothing names one. The recording is opened, for only it knows where its line lies, and is asked there.
import { tokenOf } from '../social/mine'
import type { SessionRecord } from '../store/sessions'
import { store } from './store'

/** One whose laps are gone wants its file first, and that is looked for. */
const WAIT_MS = 180_000
export async function nameIt(rec: SessionRecord): Promise<void> {
  const [{ openKept }, { toast }, { saveAsTrack }] = await Promise.all([import('../social/Library'), import('../kit/toast'), import('./saveTrack')]), token = tokenOf(rec)
  const ask = (): boolean => {
    const { session: s } = store.get()
    if (!s || tokenOf(s) !== token || location.hash !== '#/analyse') return false
    // Under a sheet, or before the page is drawn, it would be asked over nothing.
    const from = [...document.querySelectorAll<HTMLElement>('.head .debrief-btn, .head h1')].find((x) => x.getClientRects().length)
    if (!from || document.querySelector('dialog[open]')) return false
    void saveAsTrack(s, from, true)
    return true
  }
  await openKept(rec, (line) => { if (line) toast(line, { bad: true }) })
  const until = Date.now() + WAIT_MS, look = (): void => { if (!ask() && Date.now() < until) setTimeout(look, 250) }
  look()
}
