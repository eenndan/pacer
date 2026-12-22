// Where the time goes (WEB-107): the lap against the one it is compared with, corner by corner, on the lap's page
// and in the analysis (its own chunk; the figures come from a worker, cornerWork.ts). A row leads the page's cursor
// to its corner. The page keeps room for it (CornersLater.tsx), and a few corners are shown at first, so its arrival
// moves nothing.

import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import { U, gap, kmh } from '../app/format'
import { api } from './api'
import type { CornersProps } from './CornersLater'
import type { Answer, Ask } from './corners.worker'
import { type Corner, type CornerRow, type Learner, type Pass, byLoss, takeaway } from './learn'
import { telemetryOf } from './refs'
import { Failed, useAsync } from './ui'

/** The analysis, off the page's thread; the worker goes with its answer. */
const work = (q: Ask) => new Promise<Answer>((ok, no) => {
  const w = new Worker(new URL('./corners.worker.ts', import.meta.url), { type: 'module' })
  w.onmessage = (e: MessageEvent<Answer>) => { ok(e.data); w.terminate() }
  w.onerror = (e) => { no(new Error(e.message || 'the corners worker did not start')); w.terminate() }
  w.postMessage(q)
})

const TOP = 5
const SAY = 'M4 5.5h16v11H11l-4.5 3.5v-3.5H4z'
const tone = (ms: number) => (ms === 0 ? undefined : ms > 0 ? 'slower' : 'faster')

export default function Corners(props: CornersProps) {
  const { post, vs, mine, isMine, at } = props
  const [track, setTrack] = useState(false), [all, setAll] = useState(false)
  const load = useAsync(async () => {
    const [a, b] = await Promise.all([api.telemetry(post.id), vs ? telemetryOf(vs) : null])
    return work({ a, b, outline: props.outline })
  }, [post.id, vs?.id])
  const d = load.data
  useEffect(() => { if (d) props.onCorners(d.corners) }, [d])
  // Whose lap is to learn: the user's own, when it is the one compared with; else the page's.
  const who: Learner = mine && !isMine ? { is: 'b', name: 'your lap', other: 'this lap' } : { is: 'a', name: 'this lap', other: mine ? 'your other lap' : 'the record' }
  const line = useMemo(() => d?.compared && takeaway(d.compared, who), [d, mine, isMine])
  if (!vs) return null
  const c = d?.compared, theirs = mine ? 'your lap' : 'the record'
  const rows = c ? (track ? c.rows : byLoss(c.rows, who)) : []
  const shown = track || all || rows.length <= TOP + 1 ? rows : rows.slice(0, TOP), rest = rows.slice(shown.length)
  const two = (a: string, b: string) => <td><span>{a}</span><span class="b">{b}</span></td>
  const brake = (p: Pass) => (p.brakeM === null ? '—' : String(Math.round(p.brakeM * U.m)))
  const spoken = (r: CornerRow) => `C${r.n}, ${gap(r.dMs / 1000)} s: go there${props.film ? ' and play it' : ''}`
  const sum = (name: ComponentChildren, ms: number) => <tr><th scope="row">{name}</th><td class={tone(ms)}>{gap(ms / 1000)}</td><td colSpan={props.onComment ? 5 : 4} /></tr>
  return (
    <section class="soc-panel soc-corners" aria-labelledby="soc-cor" aria-busy={!d && !load.error}>
      <div class="soc-corners-head">
        <h2 id="soc-cor">Where the time goes</h2>
        <div class="soc-filter" role="group" aria-label="Order">
          {([[false, 'Biggest loss first'], [true, 'Track order']] as const).map(([v, t]) => <button key={t} type="button" aria-pressed={track === v} onClick={() => setTrack(v)}>{t}</button>)}
        </div>
      </div>
      {load.error ? <Failed line={load.error} retry={load.retry} /> : null}
      <p class="soc-takeaway">{line}</p>
      {c && rows.length ? (
        <>
          <div class="soc-scroll">
            <table class="soc-table">
              <thead><tr><th scope="col">Corner</th><th scope="col">Δ</th><th scope="col">Entry</th><th scope="col">Min</th><th scope="col">Exit</th><th scope="col">Brakes</th>{props.onComment ? <th scope="col"><span class="soc-sr">Comment</span></th> : null}</tr></thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.n} class={at !== null && r.enter <= at && at <= r.exit ? 'go now' : 'go'} onClick={() => props.onGo(r)}>
                    <th scope="row"><button type="button" class="link" aria-label={spoken(r)}>C{r.n}</button></th>
                    <td class={tone(r.dMs)}>{gap(r.dMs / 1000)}</td>
                    {two(kmh(r.a.entry), kmh(r.b.entry))}{two(kmh(r.a.min), kmh(r.b.min))}{two(kmh(r.a.exit), kmh(r.b.exit))}{two(brake(r.a), brake(r.b))}
                    {props.onComment ? <td class="say"><button type="button" aria-label={`Comment on C${r.n}`} onClick={(e) => { e.stopPropagation(); props.onComment!(r as Corner) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={SAY} /></svg></button></td> : null}
                  </tr>
                ))}
                {rest.length ? sum(<button type="button" class="link" onClick={() => setAll(true)}>{rest.length} more</button>, rest.reduce((s, r) => s + r.dMs, 0)) : null}
                {sum('Straights', c.straightsMs)}
                {sum('Lap', c.lapMs)}
              </tbody>
            </table>
          </div>
          <p class="note">The upper figure is this lap's, the lower {theirs}'s, in {U.speed}; Brakes is how far before the apex, in {U.mph ? 'feet' : 'metres'}. Δ below zero: this lap is quicker there. {props.film ? 'Choose a corner to play it once at half speed.' : 'Choose a corner to go there.'}</p>
        </>
      ) : null}
    </section>
  )
}
