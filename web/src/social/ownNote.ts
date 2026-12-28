// A corner of one's own lap onto the card for the next session, to write to oneself there (SRV-101): everybody who looked for a note of their own came to "Notes
// by corner", whose notes are for whoever sees the lap. Loaded by the press.
import { whoReads } from '../community/reader'
import { toast } from '../kit/toast'
import { cardId, edit, FULL, joined, newCorner, type Corner } from '../store/card'
import type { LapPost } from './contracts'
import { to } from './routes'

/** The same corner, however it came onto the card: picked beside another lap, measured on a recording, or by itself. */
const same = (left: boolean, at: number) => (x: Corner): boolean => x.left === left && (x.pair ? Math.abs(x.pair.here - at) < 0.02 : x.base ? at >= x.base.enter && at <= x.base.exit : Math.abs((x.spot ?? -1) - at) < 0.02)
export async function ownNote({ track }: LapPost, k: { n: number; left: boolean; apex: number }): Promise<void> {
  const by = (await whoReads()).id, name = track.name, is = same(k.left, k.apex)
  try {
    // One that is there already stays as it is: only the way to it is wanted.
    await edit({ id: cardId(by, name), by, name, trackId: track.id }, (was) => (was.some((x) => is(x) && !x.auto) ? null : joined(was, newCorner({ n: k.n, left: k.left, spot: k.apex }), is)))
    location.hash = `${to.card(name)}?c=${k.n}`
  } catch (e) {
    const full = (e as Error).message === FULL
    toast(full ? `${FULL}.` : "That wasn't kept. Try again.", { bad: true, ...(full ? { action: { label: 'See them', run: () => { location.hash = to.card(name) } } } : {}) })
  }
}
