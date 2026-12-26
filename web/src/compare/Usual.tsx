// Whether a pass is what its driver mostly does (WEB-306), under the headline: two best laps may be level in a corner where one of them was a one-off.
// Each of the two is laid beside its driver's further laps here (passes.ts); what that says stands here, in the list of losses and at the corner. A chunk
// of its own; the rule and what it is worth: habit.ts `unusual`, part_check.ts.
import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { soon } from '../kit/soon'
import Always from './Always'
import { type Unusual, unusual, unusualSays } from './habit'
import { nameIn, nameOf } from './names'
import { type Table, passOf, theirLaps, wholeOn } from './passes'
import { type Usually, opens, usually, usuallySays } from './mostly'
import { type Studio, useStudio } from './store'

const sheet = soon(() => import('../kit/Sheet'))

export { Always }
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

export default function Usual({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), slots = useStudio(st, (s) => s.slots), usual = useStudio(st, (s) => (s.by === 'usual' ? s.usual : null)), [got, set] = useState<{ of: unknown; focus: number; odd: Odd[]; most: number } | null>(null)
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
  const first = here?.odd.find((o) => !usual || !o.slot), c = answer?.corners.find((x) => x.part === part)
  return (
    <div class="us">
      {usual ? <p class="cs-say">{usuallySays(usual, nameOf(slots[focus]!.post)).replace(/(\d) s /g, '$1\u00a0s ')}</p> : null}
      {first ? <p><b>C{first.n}</b> {says(first)}.</p> : null}
      {c && here && here.most > 1 ? <button type="button" class="k-btn small us-all" {...sheet.near} onClick={() => void sheet().then((m) => m.openSheet({ title: `Every lap through C${c.n}`, tall: 0.9 }, (close) => <Always st={st} corner={c} bare close={close} />), console.error)}><Icon name="chart-line" size={18} />Every lap through C{c.n}</button> : null}
    </div>
  )
}
