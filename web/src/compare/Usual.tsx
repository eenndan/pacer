// Whether a pass is what its driver mostly does (WEB-306), under the headline: two best laps may be level in a corner where one of them was a one-off.
// Each of the two is laid beside its driver's further laps here (passes.ts); what that says stands here, in the list of losses and at the corner. A chunk
// of its own; the rule and what it is worth: habit.ts `unusual`, part_check.ts.
import { hundredths } from '../app/format'
import { useEffect, useState } from 'preact/hooks'
import type { Next } from '../app/debriefNext'
import { Icon } from '../kit/Icon'
import { soon } from '../kit/soon'
import Always from './Always'
import { askCompare } from './ask'
import { type Unusual, unusual, unusualSays } from './habit'
import { nameIn, nameOf } from './names'
import { type Better, STRAYED, better, borne, often } from './better'
import { type Table, passOf, theirLaps, wholeOn } from './passes'
import { type LapIn, type Usually, usually, usuallySays } from './mostly'
import { type Studio, useStudio } from './store'
import { slotOf } from './storeLaps'
import { rowsOf } from './walk'
import { gently, reducedMotion } from '../kit/theme'

const sheet = soon(() => import('../kit/Sheet'))

export { Always }
const s2 = (ms: number) => `${hundredths(ms)}\u00a0s`
export interface Odd { part: number; n: number; slot: number; u: Unusual; /** Of how many laps, this one too. */ there: number }
export async function oddIn(t: Table, slots: readonly number[]): Promise<{ odd: Odd[]; most: number }> {
  const odd: Odd[] = [], own = slots.length === 2 && new Set(slots.map((i) => t.slots[i]!.post.author.id)).size === 1 && !slots.every((i) => t.slots[i]!.key.startsWith('open-'))
  let most = 1
  // One driver's laps of two days: what they usually do is of both days together, and called the lap of a month ago "unusual" for being slower. That is what is asked, and no doubt about it (SRV-97.11).
  if (own) return { odd, most }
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
async function toDo(t: Table, i: number, usual: Usually | null, playing: () => boolean, off: AbortSignal, reads: () => void): Promise<Do | null> {
  const two = [0, i], { lose, gain } = rowsOf(t.answer, i)
  if (t.slots.length > 2 || lose.length || gain.length || usual?.rows.some((r) => r.told && r.ms > 0) || !two.every((k) => t.slots[k]!.key.startsWith('open-'))) return null
  const own = two.flatMap((k) => wholeOn(t, k) ?? []), all = own.length < 2 ? [] : (await theirLaps(t, i, 0)).whole(), lap = own.length < 2 ? null : better(t.answer.parts, own, all) ?? await strayed(t, i, own, all.filter((x) => x.key.startsWith('open-')), playing, off, reads)
  if (lap) return { lap }
  const rival = await import('./aim').then((m) => m.aimOf(t.slots[i]!, null))
  return rival?.at && !rival.sample ? { rival } : null
}
/** SRV-78: the same where GPS wandered. With films on the table, what GPS picks out is asked of the film of that lap too: just as the page will ask, once it is there. */
async function strayed(t: Table, i: number, own: readonly LapIn[], others: readonly (LapIn & { key: string })[], playing: () => boolean, off: AbortSignal, reads: () => void): Promise<Better | null> {
  const { parts, corners } = t.answer
  if (!t.answer.laps[i]!.filmed) return often(parts, own, others, STRAYED.alone)[0] ?? null
  const me = t.slots[i]!, { filmed } = await import('./filmed')
  for (const x of often(parts, own, others, STRAYED.first).slice(0, STRAYED.tries)) {
    const vs = await slotOf(x.key)
    if (off.aborted || !vs?.tele || !me.tele) return null
    const q = { laps: [vs.tele, me.tele], ref: 0, outline: t.outline, one: true }
    await filmed([vs, me], q, 1, playing, off, reads)
    const a = await askCompare(q), at = (v: typeof corners) => v.find((c) => c.n === x.n)?.apex ?? NaN, ms = borne(a, x.n)
    // By that lap's own line a corner may have another number.
    if (ms !== null && Math.abs(at(a.corners) - at(corners)) < 0.03) return { ...x, by: [x.by[0]!, ms], ms }
  }
  return null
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
  const answer = useStudio(st, (s) => s.answer), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), slots = useStudio(st, (s) => s.slots), usual = useStudio(st, (s) => (s.by === 'usual' ? s.usual : null)), matching = useStudio(st, (s) => s.matching), [got, set] = useState<{ of: unknown; focus: number; odd: Odd[]; most: number; usual: Usually | null } | null>(null), [next, lead] = useState<{ of: unknown; focus: number; x: Do } | null>(null), [reads, reading] = useState(false)
  /** Of two laps of one driver the same is said once: twice over it was read three times by three of three, and so was "Both passes are unusual: usually 0.34 s slower" (SRV-104.29). */
  const told = (all: readonly Odd[], o: Odd) => (all.some((x) => x !== o && x.part === o.part && x.there === o.there && x.u.n === o.u.n && Math.round(x.u.byMs / 10) === Math.round(o.u.byMs / 10)) ? `Both laps were ${o.u.byMs > 0 ? 'quick' : 'slow'} here: ${o.u.n} of ${o.u.of} other laps took about ${hundredths(o.u.byMs)} s ${o.u.byMs > 0 ? 'longer' : 'less'}` : says(o))
  const says = (o: Odd) => unusualSays(nameIn(slots, slots[o.slot]!, slots[focus]), o.u, o.there), here = got && got.of === answer && got.focus === focus ? got : null
  useEffect(() => {
    if (!answer || !focus || answer.laps.length !== slots.length || slots.some((x) => !x.tele)) return
    let on = true
    const t = { slots, answer, outline: st.s.outline }
    void (async () => {
      const x = await oddIn(t, [0, focus]), usual = await mostly(t, focus)
      if (!on) return
      set({ of: answer, focus, ...x, usual })
      // A list somebody has begun with, or chose, or was sent, stays the one it is; so it does once the films play the first of it on arrival.
      st.set({ usual, ranked: { of: answer, focus }, /* the list stays the one of this lap: who holds two laps against each other asks of these two (SRV-104.30) */ })
    })().catch((e) => { console.warn('[compare]', e); if (on) st.set({ ranked: { of: answer, focus } }) })
    return () => { on = false }
  }, [answer, focus])
  // Not while the films of these two are being read: what is level by GPS alone may not be by them.
  useEffect(() => {
    if (!here || !answer || matching) return
    const off = new AbortController()
    void toDo({ slots, answer, outline: st.s.outline }, focus, here.usual, () => st.s.playing, off.signal, () => { if (!off.signal.aborted) reading(true) }).then((x) => { if (x && !off.signal.aborted) lead({ of: answer, focus, x }) }).catch((e) => console.warn('[compare]', e)).then(() => { if (!off.signal.aborted) reading(false) })
    return () => { off.abort(); reading(false) }
  }, [here, matching])
  // By their names as they are now: the day a lap was driven may come after it.
  useEffect(() => {
    if (!here) return
    const all: Record<number, string> = {}
    for (const o of here.odd) { const t = told(here.odd, o); all[o.part] = all[o.part] && all[o.part] !== t ? `${all[o.part]}. ${t}` : t }
    st.set({ odd: all })
  }, [here, slots])
  // Beside what is usual, a pass of the reference that is not is still news; one of the driver's own is one lap among those counted.
  const x = next?.of === answer && next.focus === focus && !matching ? next.x : null, own = slots[focus]
  const first = here?.odd.find((o) => !usual || !o.slot), c = answer?.corners.find((x) => x.part === part)
  return (
    <div class="us">
      {usual ? <p class="cs-say">{usuallySays(usual, nameOf(slots[focus]!.post)).replace(/(\d) s /g, '$1\u00a0s ')}</p> : null}
      {first ? <p><b>C{first.n}</b> {told(here!.odd, first)}.</p> : null}
      {reads ? <p class="k-meta">Your other laps’ films are being read, for one that was quicker in a corner.</p> : null}
      {/* To the tenth: with that lap on the table the corner is measured anew, and comes out a few hundredths off. */}
      {/* In tenths: here all laps lie on one line, and the comparison it opens lays the two on each other (0.36 s, and 0.38 there; SRV-97.37). */}{x && own ? 'lap' in x ? <button type="button" class="k-btn small" onClick={() => void show(st, x.lap)}><Icon name="play" fill size={16} />Lap {x.lap.key.slice(5)} was {(x.lap.by[1]! / 1000).toFixed(1)}{'\u00a0'}s quicker in C{x.lap.n} than {nameIn(slots, own)}</button>
        : <a class="k-btn small" href={x.rival.href}><Icon name="square-split-horizontal" size={18} />{x.rival.name} is {s2(Math.round(1000 * x.rival.at!.byS))} quicker in C{x.rival.at!.n}</a> : null}
      {c && here && here.most > 1 ? <button type="button" class="k-btn small us-all" {...sheet.near} onClick={() => void sheet().then((m) => m.openSheet({ title: `Every lap through C${c.n}`, tall: 0.9 }, (close) => <Always st={st} corner={c} bare close={close} />), console.error)}><Icon name="chart-line" size={18} />Every lap through C{c.n}</button> : null}
    </div>
  )
}
