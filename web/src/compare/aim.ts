// From a debrief straight to the corner (SRV-43): who is quicker at the corner that costs me the most, a friend or one of my class before anybody else, and
// where in a comparison with them it is. The laps are held beside mine by Compare's own measure, so that it says there what was promised here.
import { store as app } from '../app/store'
import { to } from '../social/routes'
import { isSample } from '../world/poster'
import { askCompare } from './ask'
import { cornerIn } from './mine'
import { nameOf } from './names'
import { fromPost, othersBeside, outlineFor, telemetryFor } from './storeLaps'
import type { Slot } from './store'
import { startAt } from './toTry'
import type { Next } from '../app/debriefNext'

/** So many laps are read for it, and so long it may take: the page has a button to fill. */
const MOST = 4, WAIT = 6000
export async function aimOf(mine: Slot, corner: number | null): Promise<Next['rival']> {
  const { session: s } = app.get(), all = await othersBeside(mine), ahead = all.filter((x) => x.byS > 0)
  const plain = ahead[0] && { name: nameOf(ahead[0].post), byS: ahead[0].byS, href: to.compare(ahead[0].post.id, mine.key), sample: isSample(ahead[0].post) }
  const look = async (): Promise<Next['rival']> => {
    const tele = await telemetryFor(mine)
    let next: Next['rival'] = null
    for (const { post, byS } of all.slice(0, MOST)) {
      const vs = fromPost(post), slots = [vs, mine], [laps, outline] = await Promise.all([telemetryFor(vs).then((t) => [t, tele]), outlineFor(slots)]).catch(() => [null, []] as const)
      if (!laps) continue
      const a = await askCompare({ laps: [...laps], ref: 0, outline: [...outline] }), is = (n: number) => !!s && cornerIn(s, a.laps[1]!, a.corners.find((c) => c.n === n)!) === corner
      const x = startAt(a, 1, 0, corner === null ? undefined : (c) => is(c.n))
      if (!x) continue
      const one = { name: nameOf(post), byS, href: `${to.compare(post.id, mine.key)}?p=c${x.c.n}`, sample: isSample(post), at: { n: x.c.n, byS: x.ms / 1000 } }
      if (corner === null || is(x.c.n)) return one
      // Not that corner: the one that costs the most against them. Two laps may be level over the lap, and one of them the quicker in a corner by more
      // than GPS leaves open.
      next ??= one
    }
    return next
  }
  return (await Promise.race([look().catch((e) => { console.warn('[aim]', e); return null }), new Promise<null>((ok) => setTimeout(ok, WAIT, null))])) ?? plain ?? null
}
