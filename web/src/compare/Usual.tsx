// Whether a pass is what its driver mostly does (WEB-306), under the headline: two best laps may be level in a corner where one of them was a one-off.
// Each of the two is laid beside its driver's further laps here (passes.ts); what that says stands here, in the list of losses and at the corner. A chunk
// of its own; the rule and what it is worth: habit.ts `unusual`, part_check.ts.
import { useEffect, useState } from 'preact/hooks'
import type { Next } from '../app/debriefNext'
import { Icon } from '../kit/Icon'
import { soon } from '../kit/soon'
import Always from './Always'
import { type Unusual, unusual, unusualSays } from './habit'
import { nameIn, nameOf } from './names'
import { type Better, better } from './better'
import { type Table, passOf, theirLaps, wholeOn } from './passes'
import { type Usually, opens, usually, usuallySays } from './mostly'
import { type Studio, useStudio } from './store'
import { slotOf } from './storeLaps'
import { rowsOf } from './walk'
import { gently, reducedMotion } from '../kit/theme'

const sheet = soon(() => import('../kit/Sheet'))

export { Always }
const s2 = (ms: number) => `${(ms / 1000).toFixed(2)}\u00a0s`
export interface Odd { part: number; n: number; slot: number; u: Unusual; /** Of how many laps, this one too. */ there: number }
export async function oddIn(t: Table, slots: readonly number[]): Promise<{ odd: Odd[]; most: number }> {
  const odd: Odd[] = []
  let most = 1
  for (const i of slots) {
    const d = await theirLaps(t, i, slots.find((k) => k !== i) ?? i)
    most = Math.max(most, d.there)
    for (const c of t.answer.corners) {
      const own = passOf(t, i, c), u = own && unusual(own, d.at(c, t.answer.parts[c.part]!))
      if (u) odd.push({ part: c.part, n: c.n, slot: i, u, there: d.there })
    }
  }
  return { odd: odd.sort((a, b) => Math.abs(b.u.byMs) - Math.abs(a.u.byMs) || a.part - b.part), most }
}

/** What the driver of slot `i` mostly loses to the reference, on all the clean laps of theirs that are here (WEB-333). */
async function mostly(t: Table, i: number): Promise<Usually | null> {
  const own = wholeOn(t, i), d = await theirLaps(t, i, 0)
  return own && usually(t.answer, [own, ...d.whole()], d.there)
}

/** What two level laps of one's own recording leave to do (SRV-74): a lap of it that was quicker than both somewhere, else whoever the debrief would lead to. */
type Do = { lap: Better } | { rival: NonNullable<Next['rival']> }
async function toDo(t: Table, i: number, usual: Usually | null): Promise<Do | null> {
  const two = [0, i], { lose, gain } = rowsOf(t.answer, i)
  if (t.slots.length > 2 || lose.length || gain.length || usual?.rows.some((r) => r.told && r.ms > 0) || !two.every((k) => t.slots[k]!.key.startsWith('open-'))) return null
  const own = two.flatMap((k) => wholeOn(t, k) ?? []), lap = own.length < 2 ? null : better(t.answer.parts, own, (await theirLaps(t, i, 0)).whole())
  if (lap) return { lap }
  const rival = await import('./aim').then((m) => m.aimOf(t.slots[i]!, null))
  return rival?.at && !rival.sample ? { rival } : null
}
/** That lap in the reference's place, both films in that corner. */
async function show(st: Studio, x: Better): Promise<void> {
  const own = st.s.slots[st.s.focus]!, vs = await slotOf(x.key)
  if (!vs || st.s.slots[st.s.focus] !== own) return
  st.setSlots([vs, own], 1)
  st.want(`c${x.n}`)
  st.start = !reducedMotion()
  document.querySelector('.cs-stage')?.scrollIntoView({ block: 'nearest', behavior: gently() })
}

export default function Usual({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), slots = useStudio(st, (s) => s.slots), usual = useStudio(st, (s) => (s.by === 'usual' ? s.usual : null)), [got, set] = useState<{ of: unknown; focus: number; odd: Odd[]; most: number } | null>(null), [next, lead] = useState<{ of: unknown; focus: number; x: Do } | null>(null)
  const says = (o: Odd) => unusualSays(nameIn(slots, slots[o.slot]!, slots[focus]), o.u, o.there), here = got && got.of === answer && got.focus === focus ? got : null
  useEffect(() => {
    if (!answer || !focus || answer.laps.length !== slots.length || slots.some((x) => !x.tele)) return
    let on = true
    const t = { slots, answer, outline: st.s.outline }
    void (async () => {
      const x = await oddIn(t, [0, focus]), usual = await mostly(t, focus)
      if (!on) return
      set({ of: answer, focus, ...x })
      // A list somebody has begun with, or chose, or was sent, stays the one it is; so it does once the films play the first of it on arrival.
      st.set({ usual, ranked: { of: answer, focus }, ...(st.chose || st.s.part !== null || st.s.playing || st.s.holds ? {} : { by: opens(usual) }) })
      const then = await toDo(t, focus, usual)
      if (on && then) lead({ of: answer, focus, x: then })
    })().catch((e) => { console.warn('[compare]', e); if (on) st.set({ ranked: { of: answer, focus } }) })
    return () => { on = false }
  }, [answer, focus])
  // By their names as they are now: the day a lap was driven may come after it.
  useEffect(() => {
    if (!here) return
    const all: Record<number, string> = {}
    for (const o of here.odd) all[o.part] = all[o.part] ? `${all[o.part]}. ${says(o)}` : says(o)
    st.set({ odd: all })
  }, [here, slots])
  // Beside what is usual, a pass of the reference that is not is still news; one of the driver's own is one lap among those counted.
  const x = next?.of === answer && next.focus === focus ? next.x : null, own = slots[focus]
  const first = here?.odd.find((o) => !usual || !o.slot), c = answer?.corners.find((x) => x.part === part)
  return (
    <div class="us">
      {usual ? <p class="cs-say">{usuallySays(usual, nameOf(slots[focus]!.post)).replace(/(\d) s /g, '$1\u00a0s ')}</p> : null}
      {first ? <p><b>C{first.n}</b> {says(first)}.</p> : null}
      {/* To the tenth: with that lap on the table the corner is measured anew, and comes out a few hundredths off. */}
      {x && own ? 'lap' in x ? <button type="button" class="k-btn small" onClick={() => void show(st, x.lap)}><Icon name="play" fill size={16} />Lap {x.lap.key.slice(5)} was {(x.lap.by[1]! / 1000).toFixed(1)}{'\u00a0'}s quicker in C{x.lap.n} than {nameIn(slots, own)}</button>
        : <a class="k-btn small" href={x.rival.href}><Icon name="square-split-horizontal" size={18} />{x.rival.name} is {s2(1000 * x.rival.at!.byS)} quicker in C{x.rival.at!.n}</a> : null}
      {c && here && here.most > 1 ? <button type="button" class="k-btn small us-all" {...sheet.near} onClick={() => void sheet().then((m) => m.openSheet({ title: `Every lap through C${c.n}`, tall: 0.9 }, (close) => <Always st={st} corner={c} bare close={close} />), console.error)}><Icon name="chart-line" size={18} />Every lap through C{c.n}</button> : null}
    </div>
  )
}
