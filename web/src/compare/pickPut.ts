// A corner put on the card for the next session (WEB-282): what the button of PickCorner.tsx does, which comes with the first press.
import { store as app } from '../app/store'
import { whoReads } from '../community/reader'
import { toast } from '../kit/toast'
import { atFraction } from '../social/maths'
import { to } from '../social/routes'
import { cardId, edit, joined, newCorner, short, type Corner } from '../store/card'
import { cardFor } from '../store/cardFor'
import { cornerIn, sourceFor } from './mine'
import type { Slot } from './store'
import type { CompareAnswer, CornerCard } from './types'

/** `me`, `it`: the laps of `own` and `vs` in the comparison. `isAt`: whether a corner of the card is `k`. */
export async function put({ own, vs, me, it, k, tip, isAt, quiet, words }: { own: Slot; vs: Slot; me: CompareAnswer['laps'][number]; it: CompareAnswer['laps'][number]; k: CornerCard; /** What to try there (toTry.ts). */ tip: string; isAt: (c: Corner) => boolean; /** The button that was pressed says it itself. */ quiet?: boolean; /** Whoever sent it said this there. */ words?: string }): Promise<void> {
  const src = await sourceFor(own), demo = own.key.startsWith('open-') && !!app.get().demo, name = src?.s.track.name ?? own.post.track.name, by = (await whoReads()).id
  // Of a track nobody named yet it is on the card "My track", as what the first page keeps is, and moves with that to the name it gets (app/keepNext.ts `renamed`; SRV-104.48).
  const cid = src && cornerIn(src.s, me, k), f = cid !== null && src && (demo || !app.get().demo) ? await import('../store/focus') : null, base = f && cid !== null ? await f.baseOf(src!.s, cid).catch(() => null) : null
  const { of } = src && !own.post.track.id && !src.s.track.name ? await cardFor(by, name, demo, src.s.raw) : { of: { id: cardId(by, name, demo), by, name, ...(own.post.track.id ? { trackId: own.post.track.id } : {}) } }
  // The open recording's lap by the name it keeps once another is open.
  const key = own.key.startsWith('open-') && !demo && src ? `rec:${(await import('../social/mine')).tokenOf(src.s)}.${src.lap.n}` : own.key
  const here = atFraction(me.warp, k.apex), apex = atFraction(it.warp, k.apex)
  const c = newCorner({ n: k.n, left: k.left, pair: { vs: vs.key, own: key, apex, here }, ...(tip ? { tip } : {}), ...(words ? { words: short(words), theirs: true } : {}), ...(base ? { base } : {}) })
  await edit(of, (was) => joined(was, c, (x) => x.left === k.left && (x.pair ? isAt(x) || Math.abs(x.pair.here - here) < 0.01 : x.base ? here >= x.base.enter && here <= x.base.exit : Math.abs((x.spot ?? -1) - here) < 0.02))).catch((e: Error) => { throw Object.assign(e, { card: of.name }) })
  if (!quiet) toast(`C${k.n} is kept for your next session`, { action: { label: 'See it', run: () => { location.hash = to.card(of.name) } } })
}
