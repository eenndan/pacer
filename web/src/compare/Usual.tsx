// Whether a pass is what its driver mostly does (WEB-306), under the headline: two best laps may be level in a corner where one of them was a one-off.
// Each of the two is laid beside its driver's further laps here (passes.ts); what that says stands here, in the list of losses and at the corner. A chunk
// of its own; the rule and what it is worth: habit.ts `unusual`, part_check.ts.
import { useEffect, useState } from 'preact/hooks'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import Always from './Always'
import { type Unusual, unusual, unusualSays } from './habit'
import { nameIn } from './names'
import { type Table, passOf, theirLaps } from './passes'
import { type Studio, useStudio } from './store'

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

export default function Usual({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), slots = useStudio(st, (s) => s.slots), [got, set] = useState<{ of: unknown; focus: number; odd: Odd[]; most: number } | null>(null)
  const says = (o: Odd) => unusualSays(nameIn(slots, slots[o.slot]!, slots[focus]), o.u, o.there), here = got && got.of === answer && got.focus === focus ? got : null
  useEffect(() => {
    if (!answer || !focus || answer.laps.length !== slots.length || slots.some((x) => !x.tele)) return
    let on = true
    void oddIn({ slots, answer, outline: st.s.outline }, [0, focus]).then((x) => { if (on) set({ of: answer, focus, ...x }) }, (e) => console.warn('[compare]', e))
    return () => { on = false }
  }, [answer, focus])
  // By their names as they are now: the day a lap was driven may come after it.
  useEffect(() => {
    if (!here) return
    const all: Record<number, string> = {}
    for (const o of here.odd) all[o.part] = all[o.part] ? `${all[o.part]}. ${says(o)}` : says(o)
    st.set({ odd: all })
  }, [here, slots])
  const first = here?.odd[0], c = answer?.corners.find((x) => x.part === part)
  return (
    <div class="us">
      {first ? <p><b>C{first.n}</b> {says(first)}.</p> : null}
      {c && here && here.most > 1 ? <button type="button" class="k-btn small" onClick={() => void openSheet({ title: `Every lap through C${c.n}`, tall: 0.9 }, () => <Always st={st} corner={c} bare />)}><Icon name="chart-line" size={18} />Every lap through C{c.n}</button> : null}
    </div>
  )
}
