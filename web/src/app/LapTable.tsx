// The laps, one row each: number, time, gap to the fastest. A click selects (mouse, touch and pen
// alike: a touch that scrolls the table is no click, WEB-41); the selected row is kept in view.
// WEB-35: a row's small "vs" (or a Shift+click, or its menu) makes that lap the one the selected lap is compared
// with; again, or on the chart's chip, back to the fastest.
// WEB-55: with sector lines, one S column per line plus one (lap_table's split columns), their
// texts preformatted by the sectors worker (Session.stats.lapS: the ★ on a session best included,
// blank where a lap has no split) so this boot-chunk table only lays them out.
// WEB-223: a column of its own for the laps on the chart (chartHands.ts puts its box there), what each lap can do behind "⋯" and
// the right button (rowMenu.tsx, a chunk), the selected lap's own words under its row, and Dist and Entry on request.

import { likeBest } from '../analysis/like'
import { atCorner, lapClicked } from './keys'
import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import type { Lap, Session } from '../contracts'
import { ownTime } from '../analysis/ownLaps'
import './lapTable.css'
import { about, gapTo, kmh, lapTime, U } from './format'
import { plainSlow } from './plain'
import { useLapCols } from './lapColumns'
import { besideLap, lapRows, store, useStore } from './store'
import { LazyLapPlus } from './lazySlots'

// Why a valid lap is not clean, in a word (the row) and a sentence (its hover) — WEB-30.
type Why = NonNullable<Lap['excludedBy']> | 'found' | 'drifted'
const WORD: Record<Why, string> = { found: 'found', drifted: 'GPS drift', dropout: 'dropout', 'off-line': 'off line', 'missing-chapter': 'chapter gap' }
const WHY: Record<Why, string> = {
  drifted: 'GPS drifted in this lap: you drove the same road as in the others, but its time is in doubt, so it is kept out of the bests',
  found: 'GPS missed a pass of the start line here and ran two laps into one: this one is found again by the estimate, and kept out of the bests',
  dropout: 'GPS dropped out in this lap, so its time is in doubt: kept out of the bests',
  'off-line': 'You, or GPS, left the line your other laps drive, so its time is in doubt: kept out of the bests',
  'missing-chapter': 'This lap was timed across a missing chapter: kept out of the bests',
}
const BY = { film: 'Timed from the film', drift: 'The film was not sure here: estimated from GPS without its drift', gps: 'The film was not sure here: measured by GPS' }
/** The three dots, and the columns' sliders. */
const Dots = () => <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="18.500" cy="12" r="1.8" /></svg>
const failed = (e: unknown): void => { console.error(e); store.set({ error: "A part of this page didn't load — reload it." }) }

/** The slowest speed of a lap in a corner, and of the usual pass there; null where they are near each other. */
function downTo(s: Session, l: Lap, n: number): [string, string] | null {
  const k = s.corners?.list.findIndex((c) => c.n === n) ?? -1, v = l.corners?.[k]?.minSpeed, all = s.laps.filter((x) => x.clean && x !== l && likeBest(s, x)).flatMap((x) => x.corners?.[k]?.minSpeed ?? []).sort((a, b) => a - b), usual = all[all.length >> 1]
  return v === undefined || usual === undefined || (usual - v) * 3.6 < 5 ? null : [`${Math.round(v * U.kmh)} ${U.speed}`, `${Math.round(usual * U.kmh)}`]
}
export function LapTable(props: { session: Session }) {
  const s = props.session, { summary, track } = s
  // WEB-289: every lap is cut at one line, a guessed one too, so the differences are there from the start (the debrief printed them, this table "—", as
  // the desktop's does). Only the ★ waits for the line: no lap is called the best of a guess.
  const quick = summary.fastestS, sure = !track.provisional
  const selected = useStore((x) => x.selectedLapN)
  useStore((x) => x.lapOrder)   // WEB-161: the table's sort (LapPlus.tsx)
  useStore((x) => x.sectorsRev)   // WEB-55: the S columns come and go with the lines
  // SRV-35: estimated times, and nothing beside them that goes by the measured ones
  const est = s.estimate, why = (l: Lap): Why => (s.drifted?.includes(l.n) ? 'drifted' : l.excludedBy) ?? (est ? 'found' : 'dropout')
  const bestDp = s.laps.find((l) => l.n === summary.fastestN)?.dp
  const asked = useLapCols(), cols = est ? { dist: false, entry: false, sectors: false } : asked, S = cols.sectors ? s.stats?.lapS : undefined
  // WEB-90: a slow lap's culprit cue ("▼ C5", LapTable._cue); WEB-96: its hovers, its click and the
  // finder footer are LapNotes.tsx's, and WEB-161's sort, Δbest bars, hovers and left-out laps LapPlus.tsx's: lazy chunks that
  // set them on this table's cells
  const slow = est ? undefined : s.stats?.slow, notes = new Map(slow?.notes.map((n) => [n[0], n]))
  const sCols = S ? Array.from({ length: S.cols }, (_, i) => i) : []
  const own = !est && !!s.raw.logger?.own?.laps.length   // SRV-41: the logger's own timer had laps too
  const wide = (est ? 3 : 5) + +own + sCols.length + +cols.dist + +cols.entry
  const body = useRef<HTMLTableSectionElement>(null)
  const boxRef = useRef<HTMLElement>(null)

  // Scroll the table's own box only: scrollIntoView would also scroll the page, which on a
  // phone (one column, the table last) jumps past the summary as soon as a session arrives.
  useEffect(() => {
    const box = boxRef.current
    const row = body.current?.querySelector<HTMLElement>('tr.sel')
    if (!box || !row || box.scrollHeight <= box.clientHeight) return
    const head = box.querySelector('thead')?.offsetHeight ?? 0, last = (row.nextElementSibling?.matches('.why') ? row.nextElementSibling : row) as HTMLElement
    const top = row.offsetTop - head
    const bottom = last.offsetTop + last.offsetHeight - box.clientHeight
    if (box.scrollTop > top) box.scrollTop = top
    else if (box.scrollTop < bottom) box.scrollTop = bottom
  }, [selected])

  const menu = (l: Lap, e: MouseEvent): void => {
    if (est) return
    const cell = (e.target as Element).closest('td'), col = cell?.dataset.k
    e.preventDefault()
    e.stopPropagation()
    const at = e.type === 'contextmenu' && (e.clientX || e.clientY) ? [e.clientX, e.clientY] as const : e.currentTarget as HTMLElement
    void import('./rowMenu').then((m) => m.lapMenu(s, l, at, col)).catch(failed)
  }
  const columns = (e: MouseEvent): void => {
    e.stopPropagation()
    const from = e.currentTarget as HTMLElement
    void import('./rowMenu').then((m) => m.columnsMenu(s, from)).catch(failed)
  }
  /** The selected lap in words: where its time went, or why it does not count. */
  const said = (l: Lap): ComponentChildren => {
    const note = notes.get(l.n)
    if (l.valid && !l.clean) return <p>{WHY[why(l)]}.</p>
    if (!note) return null
    const cid = Number(/\d+/.exec(note[1])?.[0])
    return <>
      <p>{plainSlow(note[2], (n) => downTo(s, l, n))}</p>
      {cid && note[4] ? <button type="button" onClick={() => void import('./pass').then((m) => m.playCue(s, l.n, cid, note[4]!)).catch(failed)}>Play C{cid}</button> : null}
      {store.get().demo ? null : <button type="button" onClick={() => void import('./rowMenu').then((m) => m.count(s, l, false)).catch(failed)}>Leave it out</button>}
      {cid ? <button type="button" onClick={() => void import('./atPass').then((m) => m.compareTypical(s, l.n, cid)).catch(failed)}>Against my typical C{cid}</button> : null}
    </>
  }

  return (
    // WEB-149: a grid, so ↑/↓ (which select rows from anywhere) have a screen reader say the row they reach.
    // WEB-154: provisional timing has no best (lap_table._fill_delta): no ★; the styles mute the rest.
    <section class={(sCols.length ? 'laps has-s' : 'laps') + (wide > 5 ? ' many' : '') + (track.provisional ? ' prov' : '')} ref={boxRef}>
      <table key={est ?? 0 /* its lazy parts set their marks on the cells of the one before */} role="grid" aria-label="Laps" tabIndex={0} aria-activedescendant={`lap${selected}`}>
        <thead>
          <tr>
            <th scope="col" data-col="0">Lap</th>
            <th scope="col" data-col="1">Time</th>
            <th scope="col" data-col="2">To best</th>
            {own ? <th scope="col" key="own" title="What the logger's own timer made of this lap, at its own line. Bests, gaps and Compare go by Pacer's times">Logger's</th> : null}
            {sCols.map((i) => <th scope="col" class="s" key={`s${i}`} data-col={3 + i}>S{i + 1}</th>)}
            {cols.dist ? <th scope="col" key="dist" data-col="100">Dist {U.dist}</th> : null}
            {cols.entry ? <th scope="col" key="entry" data-col="101">Entry</th> : null}
            {est ? null : [<th scope="col" key="chart" class="on-chart" title="The laps drawn on the chart: + lays a lap over the selected one, up to six">Chart</th>,
            <th scope="col" key="more" class="more-col"><button type="button" class="dots" aria-label="Columns" title="Columns" onClick={columns}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h9M18 8h2M4 16h2M11 16h9M15.500 10.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400ZM8.500 18.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400Z" /></svg></button></th>]}
          </tr>
        </thead>
        <tbody ref={body}>
          {lapRows(store.get()).map((l) => {
            const fastest = l.n === summary.fastestN, d = quick === null || fastest || !l.valid ? '—' : gapTo(l.timeS, quick)
            const level = !fastest && l.clean && d === '0.000', cue = notes.get(l.n)?.[1], sel = l.n === selected
            const cls = [sel && 'sel', sel && !!said(l) && 'has-why', !l.valid && 'invalid', fastest && 'fastest', l.valid && !l.clean && 'out']
              .filter(Boolean)
              .join(' ')
            const time = about(lapTime(l.timeS), l.dp ?? est, l.by && l.by !== 'drift' ? '' : '~'), dot = time.indexOf('.'), words = sel ? said(l) : null
            const i = s.laps.indexOf(l), edges = s.lapEdges
            return [
              <tr
                key={l.n}
                id={`lap${l.n}`}
                class={cls}
                aria-selected={sel}
                onContextMenu={(e) => menu(l, e)}
                onClick={(e) => {
                  if (e.button !== 0) return
                  if (e.shiftKey) {
                    if (l.valid) besideLap(l.n)
                    return
                  }
                  if (atCorner.to(l.n)) return
                  store.set({ selectedLapN: l.n })
                  lapClicked(l.n) // the video plays this lap from its start (click keeps the activation)
                }}
              >
                <td>
                  <span class="n">{l.label ?? l.n}</span>
                  {sure && quick !== null && (fastest || level) ? <span class="star"><span>★<b> {fastest ? 'Best' : 'Level'}</b></span></span> : null}
                  {cue ? <span class="mark cue">{cue}</span> : null}
                  {l.valid && !l.clean ? <span class="mark" title={WHY[why(l)]}>{WORD[why(l)]}</span> : null}
                  {l.by ? <span class={`mark by-${l.by}`} title={BY[l.by]}>{l.by === 'film' ? 'film' : 'GPS'}</span> : null}
                  {l.valid && !est ? (
                    // The selected lap against itself is refused (the desktop's enter_pair).
                    <button type="button" class="vs" disabled={sel}
                      title={`Compare the selected lap with lap ${l.n} (Shift+click)`}
                      aria-label={`vs lap ${l.n}`} onMouseDown={(e) => e.preventDefault() /* Space goes on playing (WEB-225) */}
                      onClick={(e) => { e.stopPropagation(); besideLap(l.n) }}>
                      vs
                    </button>
                  ) : null}
                </td>
                <td class="num time" data-k="time">
                  <span class="t">{dot < 0 ? time : <>{time.slice(0, dot)}<small>{time.slice(dot)}</small></>}</span>
                </td>
                <td class="num gap">{l.valid ? about(d, l.dp && bestDp && l.dp > bestDp ? bestDp : l.dp ?? est) : 'invalid'}</td>
                {own ? <td key="own" class="num plain">{ownTime(s, l) ?? '—'}</td> : null}
                {sCols.map((k) => {
                  const t = S!.byN[l.n]?.[k] ?? '', best = t.endsWith('★')
                  return <td key={`s${k}`} class={best ? 'num s sbest' : 'num s'} data-k={`s${k}`}>{t ? <span>{t}</span> : null}</td>
                })}
                {cols.dist ? <td key="dist" class="num plain">{(l.distanceM * U.m).toFixed(0)}</td> : null}
                {cols.entry ? <td key="entry" class="num plain">{edges && i >= 0 ? kmh(edges[4 * i + 2], 1) : '—'}</td> : null}
                {est ? null : [<td key="chart" class="on-chart" onClick={(e) => e.stopPropagation()}>{sel ? <i title="The selected lap is on the chart" /> : null}</td>,
                <td key="more" class="more-col"><button type="button" class="dots" aria-haspopup="menu" aria-label={`Lap ${l.n}: more`} title="More" onClick={(e) => menu(l, e)}><Dots /></button></td>]}
              </tr>,
              words ? <tr key="why" class="why" role="row"><td role="gridcell" colSpan={wide}><div>{words}</div></td></tr> : null,
            ]
          })}
        </tbody>
      </table>
      <LazyLapPlus session={s} />
    </section>
  )
}
