// From an answer to the next recording (SRV-97.8): its corner goes onto the card for the next session (store/card.ts) with the words that were written, and the recording after that is asked by
// itself whether it worked (app/Worked.tsx). "Tried" alone led nowhere, and three of three pressed it for "I will".
import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { useLive } from '../community/use'
import { whoReads } from '../community/reader'
import { put } from '../compare/pickPut'
import { inverse } from '../compare/store'
import { fromPost } from '../compare/storeLaps'
import { tryAt } from '../compare/toTry'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import type { User } from '../social/contracts'
import { to } from '../social/routes'
import { allCards, CARDS, FULL, type Corner } from '../store/card'
import type { Laps } from './useLaps'

export default function Keep(props: { laps: Laps; n: number; by: User; words: string; /** There is a lap since: whether it worked is told already. */ since?: boolean }) {
  const { laps, n, by } = props, { answer } = laps, vs = laps.vs!, k = answer.corners.find((c) => c.n === n), all = useLive(async () => allCards((await whoReads()).id), [], [CARDS]).data, [busy, wait] = useState(false), track = laps.lap.track.name, pressed = useRef(false), link = useRef<HTMLAnchorElement>(null)
  const isAt = (c: Corner): boolean => {
    if (!k) return false
    const f = !c.pair || c.left !== k.left ? null : c.pair.own === laps.lap.id ? inverse(answer.laps[0]!.warp, c.pair.here) : c.pair.vs === vs.id ? inverse(answer.laps[1]!.warp, c.pair.apex) : null
    return f !== null && f >= k.enter && f <= k.exit
  }
  const on = !!all?.some((c) => c.corners.some(isAt))
  // The button goes as it is pressed: the keyboard goes on from what comes in its place, and in the same step, or a key pressed at once went nowhere.
  useLayoutEffect(() => { if (on && pressed.current) { pressed.current = false; link.current?.focus({ preventScroll: true }) } }, [on])
  /** Another class or weather is another way to drive it: the words are kept, and no figure of ours (compare/PickCorner.tsx `tryable`). */
  const alike = laps.lap.vehicleClass === vs.vehicleClass && laps.lap.conditions === vs.conditions
  if (!k || !all) return null
  const go = async () => {
    wait(true)
    pressed.current = true
    try { await put({ own: fromPost(laps.lap), vs: fromPost(vs), me: answer.laps[0]!, it: answer.laps[1]!, k, tip: alike ? tryAt(answer, k, 0, 1) : '', isAt, quiet: true, ...(props.words ? { words: `${by.name.split(' ')[0]}: ${props.words}` } : {}) }) }
    catch (e) { const full = (e as Error).message === FULL; toast(full ? `${FULL}.` : "That wasn't kept. Try again.", { bad: true, ...(full ? { action: { label: 'See them', run: () => { location.hash = to.card(track) } } } : {}) }) }
    wait(false)
  }
  return on ? <div class="ra-kept" role="status"><p><Icon name="check" size={18} /><span>C{n} is kept for your next session. Your next recording at {track} in the same weather is compared with this lap there, and Pacer says whether it got better.</span></p><a ref={link} class="k-btn" href={to.card(track)}>See what is kept</a></div>
    : <button type="button" class={`k-btn wide ${props.since ? '' : 'primary'}`} disabled={busy} onClick={() => void go()}><Icon name="steering-wheel" size={20} />Keep C{n} for next session</button>
}
