// What a comparison says to whoever got it, on a phone (SRV-104): the one thing to do otherwise, where, what its author said of it, and one press to see it. Six of six pupils read their way
// through a story, a table, a map and Compare for that. All of it is a press away, and is what everybody else opens. A chunk of its own.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { U, hundredths } from '../app/format'
import { commentAnalysis } from '../community/api/analyses'
import type { Analysis } from '../community/types'
import ComparePlayer from '../compare/ComparePlayer'
import { nameOf } from '../compare/names'
import { longerM, signed } from '../compare/say'
import { lostAt, tryAt } from '../compare/toTry'
import type { CompareAnswer, CompareEngine, CornerCard, Span } from '../compare/types'
import { type Item, rowsOf } from '../compare/walk'
import { useTake } from '../friends/take'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { requestKey } from '../social/kept'
import { failed } from '../social/ui'
import { LAP, REF, cornerAt, cornerFacts, lengthOf, noteAt, spanOf, standOf } from './model'
import { brakesAt } from './parts'
import { useNumbers } from './seat'
import type { Pair } from './usePair'
import { useSides } from './useSides'
import './short.css'

const MOST = 3, HOLD_MS = 2500, RATES = [0.5, 0.25, 1] as const, RATE: Record<number, string> = { 1: '1×', 0.5: '½×', 0.25: '¼×' }
/** One corner of what somebody was sent. `ms`: what it costs, the corner alone, as the message that leads here has it, the table and the card; of one that is lost here and won back, what is left of it, as
 *  in Compare's list, so that both name one second-worst. `all`: with the way out of it. */
export interface Told { c: CornerCard; ms: number; all: number; /** The corner alone. */ in: number; /** Lost here and won back, or the other way round. */ trade: boolean }
const noteIn = (cmp: CompareAnswer, x: Analysis, c: CornerCard) => x.notes.find((n) => { const [from, to] = spanOf(cmp, n); return cornerAt(cmp, (from + to) / 2)?.n === c.n && n.text })
/** The corners it is about: as Compare lists them, the dearest first; one its author wrote of is always there; last the one the reader is best in. */
export function cornersFor(cmp: CompareAnswer, x: Analysis): Told[] {
  const { lose, gain, trades } = rowsOf(cmp, LAP), of = (rows: readonly Item[], trade = false): Told[] => rows.flatMap((r) => { const all = cmp.corners.filter((c) => c.part >= r.from && c.part <= r.to), c = all.length === 1 ? all[0]! : null; return c ? [{ c, ms: trade ? r.ms : lossOf(cmp, c), all: r.ms, in: lossOf(cmp, c), trade }] : [] })
  const lost = of(lose), first = lost.find((t) => lostAt(cmp, t.c, LAP, REF) !== null)
  if (!first) return []
  const best = of(gain)[0], seen = [...lost, ...of(trades, true)].filter((t) => t !== first && t !== best), rest = [...seen, ...cmp.corners.filter((c) => c !== first.c && c !== best?.c && !seen.some((t) => t.c === c) && noteIn(cmp, x, c)).map((c) => ({ c, ms: lossOf(cmp, c), all: lossOf(cmp, c), in: lossOf(cmp, c), trade: false }))]
  const kept = [...rest].sort((p, q) => Number(!!noteIn(cmp, x, q.c)) - Number(!!noteIn(cmp, x, p.c)) || q.ms - p.ms).slice(0, MOST - 1).sort((p, q) => q.ms - p.ms)
  return [first, ...kept, ...(best ? [best] : [])]
}
const lossOf = (cmp: CompareAnswer, c: CornerCard): number => { const { ms } = cmp.parts[c.part]!; return ms[LAP]! - ms[REF]! }
/** What to do there, and what was measured. */
export function saysOf(cmp: CompareAnswer, t: Told, them: string): { head: string; more: string } {
  const { c } = t, tip = tryAt(cmp, c, LAP, REF), [does, where] = tip.replace(/\.$/, '').split(': '), all = cornerFacts(cmp, c), m = (v: number) => `~${Math.round(v * U.m)} ${U.dist}`
  const facts = all.filter((f) => (f.what === 'Slowest' || f.what === 'Exit') && f.says !== 'level').map((f) => `${f.says} ${f.what === 'Exit' ? 'on the way out' : 'at the slowest point'}`).join(', ')
  const one = all.find((f) => f.what === 'Brakes' && !f.says && f.lap !== f.ref), cap = (v: string) => v && `${v[0]!.toUpperCase()}${v.slice(1)}.`   // `one`: only one of the two has a brake point there
  const rest = [facts && `You are ${facts}.`, one && cap(`you: ${brakesAt(one.lap)}; ${them}: ${brakesAt(one.ref)}`)], s = (v: number) => `${hundredths(v)} s`
  if (t.trade) return { head: t.ms > 0 ? `Not first: only ${s(t.ms)} to find here.` : 'Leave it: it costs you nothing in all.', more: [`You lose ${s(t.in)} in it and win ${s(t.ms - t.in)} back on the way out.`, ...rest].filter(Boolean).join(' ') }
  if (t.ms < 0) return { head: `You are ${s(t.ms)} quicker here. Keep doing it.`, more: rest.filter(Boolean).join(' ') }
  const off = longerM(cmp, c, LAP, REF) > 0 ? `${them} is off them ${m(c.laps[REF]!.offM!)} before the apex, you ${m(c.laps[LAP]!.offM!)}.` : where && `${them}: ${where}.`
  return { head: does ? `${does}.` : 'No one thing stands out here. Watch both.', more: [off, `It costs you ${s(t.ms)}${t.all - t.ms >= 5 ? `, and ${s(t.all - t.ms)} more on the way out` : ''}.`, ...rest].filter(Boolean).join(' ') }
}

/** Where on the track it is. */
function Where({ cmp, c, won }: { cmp: CompareAnswer; c: CornerCard; won: boolean }) {
  const { x, y } = cmp.laps[REF]!.lap, n = x.length - 1, X = Math.min(...x), Y = Math.min(...y), size = Math.max(Math.max(...x) - X, Math.max(...y) - Y) || 1, dx = (size - (Math.max(...x) - X)) / 2, dy = (size - (Math.max(...y) - Y)) / 2
  const line = (from: number, to: number): string => { const m = Math.max(2, Math.ceil((to - from) * 240)); return Array.from({ length: m }, (_, i) => { const k = Math.round((from + ((to - from) * i) / (m - 1)) * n); return `${(8 + (84 * (x[k]! - X + dx)) / size).toFixed(1)},${(92 - (84 * (y[k]! - Y + dy)) / size).toFixed(1)}` }).join(' ') }
  return <svg class="an-got-where" viewBox="0 0 100 100" role="img" aria-label={`C${c.n} on the track`}><polyline points={line(0, 1)} /><polyline class={won ? 'on won' : 'on'} points={line(c.enter, c.exit)} /></svg>
}

export default function Short({ x, pair, open }: { x: Analysis; pair: Pair; /** All of it. */ open: () => void }) {
  const { b, cmp } = pair, all = useMemo(() => cornersFor(cmp, x), [cmp, x.notes]), [k, pick] = useState(0), told = all[k] ?? all[0]!, { c } = told, { sides, moved, level } = useSides(pair), numbers = useNumbers(), { head, more } = saysOf(cmp, told, nameOf(b)), note = noteIn(cmp, x, c)
  const sync = useRef<CompareEngine | null>(null), lights = useRef<HTMLDivElement>(null), [begun, begin] = useState(false), [rate, setRate] = useState(0.5), [here, halt] = useState(false), held = useRef({ timer: undefined as ReturnType<typeof setTimeout> | undefined, passed: false }).current, at = note ? standOf(cmp, note) : null, take = useTake(pair)
  // From before either brakes for it to a little past its end.
  const window = useMemo((): Span => { const m = lengthOf(cmp), brake = c.apex - Math.max(...c.laps.map((l) => l.brakeM ?? 0)) / m; return [Math.max(0, Math.min(c.enter, brake) - 15 / m), Math.min(1, c.exit + 8 / m)] }, [c])
  // It stands for a while where its author meant, each time round.
  const go = () => { clearTimeout(held.timer); held.timer = undefined; halt(false) }
  useEffect(() => { held.passed = false; go(); return go }, [c])
  const place = (f: number) => {
    const e = sync.current
    if (at !== null && e?.playing && !held.timer) {
      if (f < at - 0.005) held.passed = false
      else if (!held.passed) { held.passed = true; e.toggle(); e.seek(at); halt(true); held.timer = globalThis.setTimeout(() => { go(); if (!e.playing) e.toggle() }, HOLD_MS) }
    }
    moved(f); cmp.spans.forEach(({ brake }, i) => { const el = lights.current?.children[i] as HTMLElement | undefined; if (el) el.dataset.on = brake.some(([from, to]) => f >= from && f <= to) ? '1' : '' })
  }
  const watch = () => { begin(true); requestAnimationFrame(() => { const e = sync.current; if (e && !e.playing) e.toggle() }) }
  const show = (i: number) => { pick(i); if (begun) requestAnimationFrame(() => requestAnimationFrame(watch)) }
  const [text, write] = useState(''), [asked, tell] = useState<string | null>(null), [error, say] = useState<string | null>(null), [busy, wait] = useState(false), key = useRef(requestKey()).current, who = x.author.name.split(' ')[0]!
  const ask = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    wait(true)
    say(null)
    const { atM } = note ?? noteAt(cmp, c.apex)
    try { await commentAnalysis(x.id, text, atM, key.of([x.id, text, atM])); key.forget(); tell(`C${c.n}: ${text.trim()}`); write('') } catch (err) { say(failed(err)) }
    wait(false)
  }
  const kept = take?.on(c.n)
  return (
    <article class="an-page an-got" data-seat={x.seat}>
      <p class="an-got-from"><Avatar user={x.author} size={28} /><span><b>{x.author.name}</b> on your lap at {b.track.name}</span></p>
      {all.length > 1 ? <div class="an-got-others" role="group" aria-label="Corners">{all.map((o, i) => <button key={o.c.n} type="button" class="k-chip" aria-pressed={o === told} onClick={() => show(i)}><b>C{o.c.n}</b><span class={o.ms < 0 ? 'gain' : 'loss'}>{signed(o.ms)}</span></button>)}</div> : null}
      <div class="an-got-say" aria-live="polite">
        <Where cmp={cmp} c={c} won={told.ms < 0} />
        <div><p class="an-got-c">C{c.n}, {c.left ? 'left' : 'right'}</p><h1>{head}</h1></div>
      </div>
      {note ? <blockquote><b>{who}:</b> {note.text}</blockquote> : null}
      <div class="an-got-film" data-theme="dark">
        <ComparePlayer key={c.n} numbers={numbers} a={sides[0]} b={sides[1]} level={level} sync={sync} onPlace={place} onPlaying={(on) => { if (on) go() }} focus={1} chrome="bare" view="stack" rate={rate} loop window={window} at={window[0]} />
        <div ref={lights} class="an-got-lights" aria-hidden="true"><span><i />Brakes</span><span><i />Brakes</span></div>
        {here ? <span class="an-got-here">{who} means this moment</span> : null}
        <button type="button" class="an-got-rate" aria-label={`Speed ${RATE[rate]}`} onClick={() => setRate(RATES[(RATES.indexOf(rate as 0.5) + 1) % 3]!)}>Speed {RATE[rate]}</button>
        {begun ? null : <button type="button" class="an-got-watch" onClick={watch}><span><Icon name="play" size={24} fill />Watch C{c.n}</span></button>}
      </div>
      <p class="an-got-more">{more}</p>
      {take ? kept ? <a class="k-btn big" href={kept}><Icon name="check" size={20} />C{c.n} is kept. See your next session</a> : <button type="button" class="k-btn primary big" disabled={take.busy} onClick={() => take.add(c.n, true)}><Icon name="steering-wheel" size={20} />Keep C{c.n} for next session</button> : null}
      <form class="an-got-ask" onSubmit={ask}>
        <input type="text" value={text} maxLength={500} aria-label={`Ask ${who} about C${c.n}`} placeholder={`Ask ${who} about C${c.n}`} onInput={(e) => write(e.currentTarget.value)} />
        <button type="submit" class="k-icon-btn" aria-label="Send" disabled={busy || !text.trim()}><Icon name="paper-plane-tilt" fill={!!text.trim()} /></button>
      </form>
      {error ? <p class="an-refused" role="alert">{error}</p> : asked ? <p class="k-meta" role="status">“{asked}” It stands under this comparison, where {who} reads it.</p> : <p class="k-meta">{x.visibility === 'public' ? 'Anybody who sees this comparison can read it.' : `Whoever ${who} shows this comparison can read it.`}</p>}
      <button type="button" class="k-btn" onClick={open}><Icon name="caret-down" size={20} />All of it: the story, every corner, comments</button>
    </article>
  )
}
