// What a comparison says to whoever got it, on a phone (SRV-104): the one thing to do otherwise, where, what its author said of it, and one press to see it. Six of six pupils read their way
// through a story, a table, a map and Compare for that. All of it is a press away, and is what everybody else opens. A chunk of its own.
import { useMemo, useRef, useState } from 'preact/hooks'
import { hundredths } from '../app/format'
import { commentAnalysis } from '../community/api/analyses'
import type { Analysis } from '../community/types'
import ComparePlayer from '../compare/ComparePlayer'
import { nameOf } from '../compare/names'
import { signed } from '../compare/say'
import { lostAt, noneAt, tryAt } from '../compare/toTry'
import { type CompareAnswer, type CompareEngine, type CornerCard, type Span, partLevel } from '../compare/types'
import { useTake } from '../friends/take'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { requestKey } from '../social/kept'
import { failed } from '../social/ui'
import { LAP, REF, cornerAt, cornerFacts, lengthOf, noteAt, spanOf } from './model'
import { brakesAt } from './parts'
import { useNumbers } from './seat'
import type { Pair } from './usePair'
import { useSides } from './useSides'
import './short.css'

const MOST = 3
const lossOf = (cmp: CompareAnswer, c: CornerCard): number => { const { ms } = cmp.parts[c.part]!; return ms[LAP]! - ms[REF]! }
const noteIn = (cmp: CompareAnswer, x: Analysis, c: CornerCard) => x.notes.find((n) => { const [from, to] = spanOf(cmp, n); return cornerAt(cmp, (from + to) / 2)?.n === c.n && n.text })
/** The corners it is about: where the most is lost, then those its author wrote of and those that cost more than GPS leaves open, the dearest first; and the one the reader is best in. */
export function cornersFor(cmp: CompareAnswer, x: Analysis): CornerCard[] {
  const by = [...cmp.corners].sort((p, q) => lossOf(cmp, q) - lossOf(cmp, p)), told = by.filter((c) => lossOf(cmp, c) >= partLevel(cmp.parts[c.part]!, REF, LAP)), first = by.find((c) => lostAt(cmp, c, LAP, REF) !== null), best = by[by.length - 1]
  if (!first) return []
  const rest = by.filter((c) => c !== first && (noteIn(cmp, x, c) || told.includes(c))).sort((p, q) => Number(!!noteIn(cmp, x, q)) - Number(!!noteIn(cmp, x, p)) || lossOf(cmp, q) - lossOf(cmp, p)).slice(0, MOST - 1)
  return [first, ...rest, ...(best && -lossOf(cmp, best) >= partLevel(cmp.parts[best.part]!, REF, LAP) && best !== first && !rest.includes(best) ? [best] : [])]
}
/** What to do there, and what was measured. */
export function saysOf(cmp: CompareAnswer, c: CornerCard, them: string): { head: string; more: string } {
  const [does, where] = tryAt(cmp, c, LAP, REF).replace(/\.$/, '').split(': '), ms = lossOf(cmp, c), lost = lostAt(cmp, c, LAP, REF)
  const all = cornerFacts(cmp, c), facts = all.filter((f) => (f.what === 'Slowest' || f.what === 'Exit') && f.says !== 'level').map((f) => `${f.says} ${f.what === 'Exit' ? 'on the way out' : 'at the slowest point'}`).join(', ')
  const one = all.find((f) => f.what === 'Brakes' && !f.says && f.lap !== f.ref)   // only one of the two has a brake point there
  const cap = (t: string) => t && `${t[0]!.toUpperCase()}${t.slice(1)}.`
  if (lost === null) return { head: ms < 0 ? `You are ${hundredths(ms)} s quicker here. Keep doing it.` : noneAt(cmp, c, LAP, REF), more: [cap(facts), one && cap(`you: ${brakesAt(one.lap)}; ${them}: ${brakesAt(one.ref)}`)].filter(Boolean).join(' ') }
  return { head: does ? `${does}.` : 'No one thing stands out here. Watch both.', more: [where && `${them}: ${where}.`, `You lose ${hundredths(ms)} s here.`, cap(facts), one && cap(`you: ${brakesAt(one.lap)}; ${them}: ${brakesAt(one.ref)}`)].filter(Boolean).join(' ') }
}

/** Where on the track it is. */
function Where({ cmp, c }: { cmp: CompareAnswer; c: CornerCard }) {
  const { x, y } = cmp.laps[REF]!.lap, n = x.length - 1, X = Math.min(...x), Y = Math.min(...y), size = Math.max(Math.max(...x) - X, Math.max(...y) - Y) || 1, dx = (size - (Math.max(...x) - X)) / 2, dy = (size - (Math.max(...y) - Y)) / 2
  const line = (from: number, to: number): string => { const m = Math.max(2, Math.ceil((to - from) * 240)); return Array.from({ length: m }, (_, i) => { const k = Math.round((from + ((to - from) * i) / (m - 1)) * n); return `${(8 + (84 * (x[k]! - X + dx)) / size).toFixed(1)},${(92 - (84 * (y[k]! - Y + dy)) / size).toFixed(1)}` }).join(' ') }
  return <svg class="an-got-where" viewBox="0 0 100 100" role="img" aria-label={`C${c.n} on the track`}><polyline points={line(0, 1)} /><polyline class="on" points={line(c.enter, c.exit)} /></svg>
}

export default function Short({ x, pair, open }: { x: Analysis; pair: Pair; /** All of it. */ open: () => void }) {
  const { b, cmp } = pair, all = useMemo(() => cornersFor(cmp, x), [cmp, x.notes]), [k, pick] = useState(0), c = all[k] ?? all[0]!, { sides, moved, level } = useSides(pair), numbers = useNumbers(), { head, more } = saysOf(cmp, c, nameOf(b)), note = noteIn(cmp, x, c)
  const sync = useRef<CompareEngine | null>(null), lights = useRef<HTMLDivElement>(null), [begun, begin] = useState(false), take = useTake(pair)
  // From before either brakes for it to a little past its end.
  const window = useMemo((): Span => { const m = lengthOf(cmp), brake = c.apex - Math.max(...c.laps.map((l) => l.brakeM ?? 0)) / m; return [Math.max(0, Math.min(c.enter, brake) - 15 / m), Math.min(1, c.exit + 8 / m)] }, [c])
  const place = (f: number) => { moved(f); cmp.spans.forEach(({ brake }, i) => { const el = lights.current?.children[i] as HTMLElement | undefined; if (el) el.dataset.on = brake.some(([from, to]) => f >= from && f <= to) ? '1' : '' }) }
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
      <div class="an-got-say" aria-live="polite">
        <Where cmp={cmp} c={c} />
        <div><p class="an-got-c">C{c.n}, {c.left ? 'left' : 'right'}</p><h1>{head}</h1></div>
      </div>
      {note ? <blockquote><b>{who}:</b> {note.text}</blockquote> : null}
      {all.length > 1 ? <div class="k-chips an-got-others" role="group" aria-label="Corners">{all.map((o, i) => <button key={o.n} type="button" class="k-chip" aria-pressed={o === c} onClick={() => show(i)}><b>C{o.n}</b> <span class={lossOf(cmp, o) < 0 ? 'gain' : 'loss'}>{signed(lossOf(cmp, o))}</span></button>)}</div> : null}
      <div class="an-got-film" data-theme="dark">
        <ComparePlayer key={c.n} numbers={numbers} a={sides[0]} b={sides[1]} level={level} sync={sync} onPlace={place} focus={1} chrome="bare" view="stack" rate={0.5} loop window={window} at={window[0]} />
        <div ref={lights} class="an-got-lights" aria-hidden="true"><span><i />Brakes</span><span><i />Brakes</span></div>
        {begun ? null : <button type="button" class="an-got-watch" onClick={watch}><span><Icon name="play" size={24} fill />Watch C{c.n}</span></button>}
      </div>
      <p class="an-got-more">{more}</p>
      {take ? kept ? <a class="k-btn big" href={kept}><Icon name="check" size={20} />C{c.n} is kept. See your next session</a> : <button type="button" class="k-btn primary big" disabled={take.busy} onClick={() => take.add(c.n)}><Icon name="steering-wheel" size={20} />Keep C{c.n} for next session</button> : null}
      <form class="an-got-ask" onSubmit={ask}>
        <input type="text" value={text} maxLength={500} aria-label={`Ask ${who} about C${c.n}`} placeholder={`Ask ${who} about C${c.n}`} onInput={(e) => write(e.currentTarget.value)} />
        <button type="submit" class="k-icon-btn" aria-label="Send" disabled={busy || !text.trim()}><Icon name="paper-plane-tilt" fill={!!text.trim()} /></button>
      </form>
      {error ? <p class="an-refused" role="alert">{error}</p> : asked ? <p class="k-meta" role="status">Sent to {who}. “{asked}”</p> : <p class="k-meta">{x.visibility === 'public' ? 'Anybody who sees this comparison can read it.' : `Whoever ${who} shows this comparison can read it.`}</p>}
      <button type="button" class="k-btn" onClick={open}><Icon name="caret-down" size={20} />All of it: the story, every corner, comments</button>
    </article>
  )
}
