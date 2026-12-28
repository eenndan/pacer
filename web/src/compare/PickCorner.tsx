// A corner of the comparison onto the card for the next session (WEB-282; store/card.ts), and the way to it. Small: the page has it from the start, what
// it does comes with the first press.
import { useState } from 'preact/hooks'
import { useLive } from '../community/use'
import { whoReads } from '../community/reader'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { allCards, CARDS, drop, FULL, putBack, type Card, type Corner } from '../store/card'
import type { Slot } from './store'
import { inverse, type Studio, useStudio } from './store'
import { tryAt } from './toTry'
import type { CompareAnswer, CornerCard } from './types'

/** Which lap on the table is mine, the one looked at before any other, and whose it is held against. */
export function sides(slots: readonly Slot[], focus: number): { own: number; vs: number } | null {
  const own = slots[focus]?.post.mine ? focus : slots.findIndex((x) => x.post.mine)
  return own < 0 || slots.length < 2 ? null : { own, vs: own ? 0 : focus || 1 }
}
/** Whether one of the two can show the other what to try. Another class or another weather is another way to drive the corner; what a recording was driven in and with nobody said yet. */
export function tryable(slots: readonly Slot[], focus: number): boolean {
  const who = sides(slots, focus), own = who && slots[who.own]!, vs = who && slots[who.vs]!
  return !!own && !!vs && (!!own.local || !!vs.local || (own.post.vehicleClass === vs.post.vehicleClass && own.post.conditions === vs.post.conditions))
}
const useCards = () => useLive(async () => allCards((await whoReads()).id), [], [CARDS]).data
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
  return c ? <a class={`k-btn ${props.st ? 'small cs-to-card' : ''}`} href={to.card(c.name)}><Icon name="steering-wheel" size={props.st ? 18 : 20} />{props.st ? `Next session, ${c.corners.length} of 3` : 'Next session'}</a> : null
}

/** A second tap so soon after the one that brought this button was of the first (SRV-95: it put the corner on the card). */
const JUST_MS = 400
/** `main`: under what to try there (TryIt.tsx), the one step on; once it is taken, the way to the card. */
export function PickCorner(props: { st: Studio; corner: CornerCard; main?: boolean; /** When this came under a finger that had just pressed the way to it, performance.now(). */ since?: number }) {
  const { st, corner: k } = props, slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), answer = useStudio(st, (s) => s.answer)!, all = useCards(), [busy, wait] = useState(false)
  const who = sides(slots, focus)
  if (!all || !who || answer.laps.length !== slots.length) return null
  const own = slots[who.own]!, vs = slots[who.vs]!, on = all.flatMap((c): [Card, Corner][] => c.corners.map((x) => [c, x])).find(([, x]) => isAt(x, k, answer, slots))
  const oops = (e: unknown) => { const why = (e as Error).message, full = why === FULL; toast(full || /^Name this track/.test(why) ? `${why}.` : "That wasn't kept. Try again.", { bad: true, ...(full ? { action: { label: 'See them', run: () => { location.hash = to.card(own.post.track.name) } } } : {}) }) }
  const put = () => import('./pickPut').then((m) => m.put({ own, vs, me: answer.laps[who.own]!, it: answer.laps[who.vs]!, k, tip: tryAt(answer, k, who.own, who.vs), isAt: (c) => isAt(c, k, answer, slots) }))
  const off = async ([c, x]: [Card, Corner]) => { await drop(c, x.id); toast(`C${k.n} is off your next session`, { action: { label: 'Undo', run: () => void putBack(c, x).catch(oops) } }) }
  if (props.main) return on ? <a class="k-btn" href={to.card(on[0].name)}><Icon name="check" size={20} />Kept for next session</a>
    : <button type="button" class="k-btn primary" disabled={busy} onClick={(e) => { if (e.detail && e.timeStamp - (props.since ?? -JUST_MS) < JUST_MS) return; wait(true); void put().catch(oops).finally(() => wait(false)) }}><Icon name="steering-wheel" size={20} />Keep for next session</button>
  return <button type="button" class="k-btn small" aria-pressed={!!on} disabled={busy} title="Corners to work on next time, three at most" onClick={() => { wait(true); void (on ? off(on) : put()).catch(oops).finally(() => wait(false)) }}><Icon name={on ? 'check' : 'steering-wheel'} size={18} />{on ? 'Kept for next session' : 'Keep for next session'}</button>
}
