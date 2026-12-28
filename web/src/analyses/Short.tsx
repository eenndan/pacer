// What a comparison says to whoever got it, on a phone (SRV-104): the one thing to do otherwise, where, what its author said of it, and one press to see it. Six of six pupils read their way
// through a story, a table, a map and Compare for that. All of it is a press away, and is what everybody else opens. A chunk of its own.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { ANALYSES, analysisComments, commentAnalysis } from '../community/api/analyses'
import type { Analysis } from '../community/types'
import { useLive } from '../community/use'
import ComparePlayer from '../compare/ComparePlayer'
import { nameOf } from '../compare/names'
import { signed } from '../compare/say'
import type { CompareAnswer, CompareEngine, CornerCard, Span } from '../compare/types'
import { and, friendsIn } from '../friends/names'
import { useTake } from '../friends/take'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { requestKey } from '../social/kept'
import { failed } from '../social/ui'
import { REF, cornerAt, lengthOf, noteAt } from './model'
import { brakesAt } from './parts'
import { useNumbers } from './seat'
import { type Told, cornersFor, holdOf, notesIn, saysOf } from './told'
import type { Pair } from './usePair'
import { useSides } from './useSides'
import './short.css'

const HOLD_MS = 2500, RATES = [0.5, 0.25, 1] as const, RATE: Record<number, string> = { 1: '1×', 0.5: '½×', 0.25: '¼×' }

/** Where on the track it is. */
function Where({ cmp, c, won }: { cmp: CompareAnswer; c: CornerCard; won: boolean }) {
  const { x, y } = cmp.laps[REF]!.lap, n = x.length - 1, X = Math.min(...x), Y = Math.min(...y), size = Math.max(Math.max(...x) - X, Math.max(...y) - Y) || 1, dx = (size - (Math.max(...x) - X)) / 2, dy = (size - (Math.max(...y) - Y)) / 2
  const line = (from: number, to: number): string => { const m = Math.max(2, Math.ceil((to - from) * 240)); return Array.from({ length: m }, (_, i) => { const k = Math.round((from + ((to - from) * i) / (m - 1)) * n); return `${(8 + (84 * (x[k]! - X + dx)) / size).toFixed(1)},${(92 - (84 * (y[k]! - Y + dy)) / size).toFixed(1)}` }).join(' ') }
  return <svg class="an-got-where" viewBox="0 0 100 100" role="img" aria-label={`C${c.n} on the track`}><polyline points={line(0, 1)} /><polyline class={won ? 'on won' : 'on'} points={line(c.enter, c.exit)} /></svg>
}

/** Nothing to try there, or only several corners together: the whole page says more. */
export default function Short(props: Omit<Parameters<typeof Page>[0], 'all'> & { none: () => void }) {
  const { none, ...rest } = props, all = useMemo(() => cornersFor(props.pair.cmp, props.x.notes), [props.pair.cmp, props.x.notes])
  useLayoutEffect(() => { if (!all.length) none() }, [all])
  return all.length ? <Page {...rest} all={all} /> : null
}
function Page({ x, pair, all, open, text, write }: { x: Analysis; pair: Pair; /** told.ts cornersFor. */ all: readonly Told[]; /** All of it. */ open: () => void; /** What is being asked: it goes along to the whole page. */ text: string; write: (t: string) => void }) {
  const { a, b, cmp } = pair, [k, pick] = useState(0), told = all[k] ?? all[0]!, { c } = told, { sides, moved, level } = useSides(pair), numbers = useNumbers(), { head, more } = saysOf(cmp, told, nameOf(b), brakesAt), notes = notesIn(cmp, x.notes, c), [note] = notes
  const sync = useRef<CompareEngine | null>(null), lights = useRef<HTMLDivElement>(null), [begun, begin] = useState(false), [runs, setRuns] = useState(false), [rate, setRate] = useState(0.5), [here, halt] = useState(false), held = useRef({ timer: undefined as ReturnType<typeof setTimeout> | undefined, passed: false }).current, take = useTake(pair)
  // From before either brakes for it to a little past its end.
  const window = useMemo((): Span => { const m = lengthOf(cmp), brake = c.apex - Math.max(...c.laps.map((l) => l.brakeM ?? 0)) / m; return [Math.max(0, Math.min(c.enter, brake) - 15 / m), Math.min(1, c.exit + 8 / m)] }, [c])
  // Where its author meant, if that is in what is shown.
  const meant = note ? holdOf(cmp, note) : null, at = meant !== null && meant > window[0] + 0.002 && meant < window[1] - 0.002 ? meant : null
  // It stands for a while there, each time round.
  const go = () => { clearTimeout(held.timer); held.timer = undefined; halt(false) }
  useEffect(() => { held.passed = false; go(); return go }, [c])
  const place = (f: number) => {
    const e = sync.current
    if (at !== null && e?.playing && !held.timer) {
      if (f < at - 0.005) held.passed = false
      else if (!held.passed) { held.passed = true; e.toggle(); e.seek(at); halt(true); held.timer = setTimeout(() => { go(); if (!e.playing) e.toggle() }, HOLD_MS) }
    }
    moved(f)
    cmp.spans.forEach(({ brake }, i) => { const el = lights.current?.children[i] as HTMLElement | undefined; if (el) el.dataset.on = brake.some(([from, to]) => f >= from && f <= to) ? '1' : '' })
  }
  const start = () => { begin(true); requestAnimationFrame(() => { const e = sync.current; if (e && !e.playing) e.toggle() }) }
  // Held it counts as playing: a press then is a pause.
  const plays = runs || here, press = () => { if (!begun) return start(); if (here) return go(); sync.current?.toggle() }
  const show = (i: number) => { pick(i); if (begun) requestAnimationFrame(() => requestAnimationFrame(start)) }
  const got = useLive(() => analysisComments(x.id), [x.id], ANALYSES), said = got.data ?? [], [error, say] = useState<string | null>(null), [busy, wait] = useState(false), [news, tell] = useState(''), key = useRef(requestKey()).current, who = x.author.name.split(' ')[0]!, alone = and(friendsIn([a, b]).map((u) => u.name))
  const ask = async (e: Event) => {
    e.preventDefault()
    if (busy || !text.trim()) return
    // Asked before it is off for the while: then it has the focus no more.
    const form = e.currentTarget as HTMLFormElement, keyed = form.querySelector('button')?.matches(':focus-visible')
    wait(true)
    say(null)
    tell('')
    const { atM } = note ?? noteAt(cmp, c.apex)
    try { await commentAnalysis(x.id, text, atM, key.of([x.id, text, atM])); key.forget(); write(''); tell('Sent'); if (keyed) form.querySelector('input')!.focus() } catch (err) { say(failed(err)) }
    wait(false)
  }
  const kept = take?.on(c.n), rest = x.notes.filter((n) => n.text && !all.some((t) => notesIn(cmp, x.notes, t.c).includes(n))).length
  return (
    <article class="an-page an-got" data-seat={x.seat}>
      <p class="an-got-from"><Avatar user={x.author} size={28} /><span><b>{x.author.name}</b> on your lap at {b.track.name}</span></p>
      {all.length > 1 ? <div class="an-got-others" role="group" aria-label="Corners">{all.map((o, i) => <button key={o.c.n} type="button" class="k-chip" aria-pressed={o === told} onClick={() => show(i)}><b>C{o.c.n}</b><span class={o.none ? '' : o.ms < 0 ? 'gain' : 'loss'}>{o.none ? (/nothing certain/.test(o.none) ? '–' : 'level') : signed(o.ms)}</span></button>)}</div> : null}
      <div class="an-got-say" aria-live="polite">
        <Where cmp={cmp} c={c} won={told.ms < 0} />
        <div><p class="an-got-c">C{c.n}, {c.left ? 'left' : 'right'}</p><h1>{head}</h1></div>
      </div>
      {notes.map((n) => <blockquote key={n.id}><b>{who}:</b> {n.text}</blockquote>)}
      <div class="an-got-film" data-theme="dark">
        <div class="an-got-pics">
          <ComparePlayer key={c.n} numbers={numbers} a={sides[0]} b={sides[1]} level={level} sync={sync} onPlace={place} onPlaying={(on) => { setRuns(on); if (on) go() }} focus={1} chrome="bare" view="stack" rate={rate} loop window={window} at={window[0]} />
          <div ref={lights} class="an-got-lights" aria-hidden="true"><span><i />Brakes</span><span><i />Brakes</span></div>
          {here ? <span class="an-got-here">{who} means this moment</span> : null}
        </div>
        {/* One button before and after: the focus stays on it. */}
        <div class="an-got-bar" data-begun={begun || undefined}>
          <button type="button" class="an-got-watch" onClick={press}><span><Icon name={plays ? 'pause' : 'play'} size={begun ? 20 : 24} fill />{begun ? (plays ? 'Pause' : 'Play') : `Watch C${c.n}`}</span></button>
          <button type="button" class="an-got-rate" onClick={() => setRate(RATES[(RATES.indexOf(rate as 0.5) + 1) % 3]!)}>Speed {RATE[rate]}</button>
        </div>
      </div>
      {more ? <p class="an-got-more">{more}</p> : null}
      {take ? kept ? <a class="k-btn big" href={kept}><Icon name="check" size={20} />C{c.n} is kept. See your next session</a> : <button type="button" class="k-btn primary big" disabled={take.busy} onClick={() => take.add(c.n, true)}><Icon name="steering-wheel" size={20} />Keep C{c.n} for next session</button> : null}
      {said.length ? <ul class="an-got-said" aria-label="Comments">{said.slice(-3).map((m) => { const at = m.atM === undefined ? undefined : cornerAt(cmp, m.atM / lengthOf(cmp)); return <li key={m.id}><b>{m.mine ? 'You' : m.author.name}{at ? `, C${at.n}` : ''}:</b> {m.text}</li> })}</ul> : null}
      <form class="an-got-ask" onSubmit={ask}>
        <input type="text" value={text} maxLength={500} aria-label={alone ? `Write about C${c.n}` : `Ask ${who} about C${c.n}`} placeholder={alone ? `Write about C${c.n}` : `Ask ${who} about C${c.n}`} onInput={(e) => write(e.currentTarget.value)} />
        <button type="submit" class="k-icon-btn" aria-label="Send" disabled={busy || !text.trim()}><Icon name="paper-plane-tilt" fill={!!text.trim()} /></button>
      </form>
      <p class="soc-sr" role="status">{news}</p>
      {error ? <p class="an-refused" role="alert">{error}</p> : <p class="k-meta">{alone ? `Kept here. ${alone} won't see it.` : x.visibility === 'public' ? 'Anybody who sees this comparison can read it.' : `Whoever ${who} shows this comparison can read it.`}</p>}
      <button type="button" class="k-btn an-got-all" onClick={open}><Icon name="caret-down" size={20} />{rest ? `All of it, and ${rest} more ${rest > 1 ? 'notes' : 'note'}` : 'All of it: story, corners, comments'}</button>
    </article>
  )
}
