// A corner of the comparison onto the card for the next session (WEB-282; store/card.ts), and the way to it. Small: the page has it from the start, what
// it does comes with the first press.
import { useState } from 'preact/hooks'
import { useLive } from '../community/use'
import { store as app } from '../app/store'
import { reader } from '../community/reader'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { atFraction } from '../social/maths'
import { to } from '../social/routes'
import { allCards, CARDS, cardId, drop, edit, FULL, joined, newCorner, putBack, type Card, type Corner } from '../store/card'
import type { Slot } from './store'
import { inverse, type Studio, useStudio } from './store'
import type { CompareAnswer, CornerCard } from './types'

const NAMELESS = 'Name this track in the analysis first: a card is kept by its track'
/** Which lap on the table is mine, the one looked at before any other, and whose it is held against. */
function sides(slots: readonly Slot[], focus: number): { own: number; vs: number } | null {
  const own = slots[focus]?.post.mine ? focus : slots.findIndex((x) => x.post.mine)
  return own < 0 || slots.length < 2 ? null : { own, vs: own ? 0 : focus || 1 }
}
const useCards = () => useLive(async () => allCards((await reader()).id), [], [CARDS]).data
/** Whether a corner of the card is this one: by the place on a lap that is on the table. */
const isAt = (c: Corner, k: CornerCard, a: CompareAnswer, slots: readonly Slot[]): boolean => !!c.pair && c.left === k.left && slots.some((x, i) => {
  const f = c.pair!.vs === x.key ? c.pair!.apex : c.pair!.own === x.key ? c.pair!.here : null, warp = a.laps[i]?.warp
  if (f === null || !warp) return false
  const at = inverse(warp, f)
  return at >= k.enter && at <= k.exit
})
/** The corners of this comparison that are on the card: they go wherever the lap they were picked against goes. */
export function useOnCard(st: Studio): ReadonlySet<number> {
  const slots = useStudio(st, (s) => s.slots), answer = useStudio(st, (s) => s.answer), all = useCards()?.flatMap((c) => c.corners) ?? []
  return new Set(answer?.laps.length === slots.length ? answer.corners.flatMap((k) => (all.some((c) => isAt(c, k, answer, slots)) ? k.n : [])) : [])
}
export function CardLink(props: { st?: Studio }) {
  const all = useCards(), track = props.st?.s.slots[0]?.post.track, c = props.st ? all?.find((x) => (track?.id && x.trackId === track.id) || x.name === track?.name) : all?.[0]
  return c ? <a class={`k-btn ${props.st ? 'small cs-to-card' : ''}`} href={to.card(c.name)}><Icon name="steering-wheel" size={props.st ? 18 : 20} />{props.st ? `Your card, ${c.corners.length} of 3` : 'Next session'}</a> : null
}

export function PickCorner(props: { st: Studio; corner: CornerCard }) {
  const { st, corner: k } = props, slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), answer = useStudio(st, (s) => s.answer)!, all = useCards(), [busy, wait] = useState(false)
  const who = sides(slots, focus)
  if (!all || !who || answer.laps.length !== slots.length) return null
  const own = slots[who.own]!, vs = slots[who.vs]!, on = all.flatMap((c): [Card, Corner][] => c.corners.map((x) => [c, x])).find(([, x]) => isAt(x, k, answer, slots))
  const oops = (e: unknown) => { const why = (e as Error).message, full = why === FULL; toast(full || why === NAMELESS ? `${why}.` : "That wasn't kept. Try again.", { bad: true, ...(full ? { action: { label: 'Open card', run: () => { location.hash = to.card(own.post.track.name) } } } : {}) }) }
  const put = async () => {
    const m = await import('./mine'), src = await m.sourceFor(own), demo = own.key.startsWith('open-') && !!app.get().demo, name = src?.s.track.name ?? own.post.track.name, by = (await reader()).id
    // A card is kept by its track: a recording of a field nobody named yet has none.
    if (!src?.s.track.name && !own.post.track.id) throw new Error(NAMELESS)
    const cid = src && m.cornerIn(src.s, answer.laps[who.own]!, k), f = cid !== null && src && (demo || !app.get().demo) ? await import('../store/focus') : null, base = f && cid !== null ? await f.baseOf(src!.s, cid).catch(() => null) : null
    // The open recording's lap by the name it keeps once another is open.
    const key = own.key.startsWith('open-') && !demo && src ? `rec:${(await import('../social/mine')).tokenOf(src.s)}.${src.lap.n}` : own.key
    const here = atFraction(answer.laps[who.own]!.warp, k.apex), apex = atFraction(answer.laps[who.vs]!.warp, k.apex)
    const c = newCorner({ n: k.n, left: k.left, pair: { vs: vs.key, own: key, apex, here }, ...(base ? { base } : {}) })
    await edit({ id: cardId(by, name, demo), by, name, ...(own.post.track.id ? { trackId: own.post.track.id } : {}) }, (was) => joined(was, c, (x) => x.left === k.left && (x.pair ? isAt(x, k, answer, slots) || Math.abs(x.pair.here - here) < 0.01 : here >= x.base!.enter && here <= x.base!.exit)))
    toast(`C${k.n} is on your card`, { action: { label: 'Open card', run: () => { location.hash = to.card(name) } } })
  }
  const off = async ([c, x]: [Card, Corner]) => { await drop(c, x.id); toast(`C${k.n} is off your card`, { action: { label: 'Undo', run: () => void putBack(c, x).catch(oops) } }) }
  return <button type="button" class="k-btn small" aria-pressed={!!on} disabled={busy} title="Corners to work on in your next session, three at most" onClick={() => { wait(true); void (on ? off(on) : put()).catch(oops).finally(() => wait(false)) }}><Icon name={on ? 'check' : 'steering-wheel'} size={18} />{on ? 'On your card' : 'Add to card'}</button>
}
