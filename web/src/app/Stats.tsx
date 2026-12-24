// The Stats panel (WEB-36, WEB-38): the desktop Stats page's tables, their cells computed in the
// worker by analysis/statsTables.ts and string-equal to the desktop's — DATA TRUST and PACE (WEB-47,
// analysis/statsPace.ts, with the late message), CORNERS, BRAKING, COASTING, STRAIGHTS (WEB-39),
// PER LAP and CORNERS BY LAP, in the desktop page's order (WEB-51: the notes under CORNERS and STRAIGHTS) (DATA TRUST and PACE head it; CORNERS,
// CORNERS BY LAP sit beside each other there; PER LAP comes before CORNERS BY LAP). Corners stays
// the tab the panel opens on. One secondary panel collapsed by default (WEB-1),
// below "Where the time is", with a tab row: a real tablist (arrow keys, Home/End), one table
// shown. Each table is a real <table> with column and row header scopes, rows at least 44 px,
// scrolling sideways in its own box at 360 px; its explanation sits ABOVE that box (outside the
// scroller, so it is never cut off) and is the table's aria-describedby. A corner row moves the
// marker (and the video) to that corner on the selected lap; a lap row selects the lap.
// WEB-61: the Corners tab carries the desktop Corners tab's Quickest passes under the CORNERS table
// (analysis/quickest.ts): a row selects the quickest lap and moves to the start of that corner or
// sector on it; the same row again moves on to the next lap level with it, wrapping.
// WEB-65: Stints, Moments and Ideal lap tabs after Pace, the desktop page's next three sections
// (analysis/statsStints.ts, statsMoments.ts, statsIdeal.ts): a moment row selects its lap (and moves
// to its corner), an ideal-lap row moves to its corner on the selected lap; a stint row does nothing.
// WEB-67: the page's three charts (StatsCharts.tsx, its own lazy chunk, loaded with the Pace or
// Session tab): the PACE trend sparkline under the PACE table; DISTRIBUTIONS and the friction
// circle on the Session tab between SPEED · G and DRIVING, where the desktop page puts them.

import { useEffect, useState } from 'preact/hooks'
import type { Session } from '../contracts'
import { scrubTo } from './marker'
import { store, useStore } from './store'
import { sampleAtLapDist } from './WhereTime'
import { interp } from '../analysis/lag'
import { QUICKEST_COLUMNS, quickestView, type QuickestRow } from '../analysis/quickest'
import { STINT_COLUMNS } from '../analysis/statsStints'
import { IDEAL_COLUMNS } from '../analysis/statsIdeal'
import { inMph, unitOf } from '../analysis/mph'
import { paletteNote } from '../analysis/statsTables'
import './stats.css'
import { Icon } from './icons'
import { LazyGMeter } from './lazySlots'
import { CORNER_VIEWS, GROUPS, setPanels, usePanels } from './panels'
import { HUE, U } from './format'
/** stats_panel.NO_LAPS_BANNER (WEB-68); its prose is the worker's Session.noLaps. */
const NO_LAPS_BANNER = 'No complete laps in this recording. There are no lap statistics to show.'

const COLUMNS = ['Corner', 'Best', 'Median', 'σ (s)', 'Med loss', 'Apex best', 'Apex med', 'Grip (est)']
const BRAKE_COLUMNS = ['Corner', 'n', 'Onset σ m', 'Span m', 'Commit %', 'Bound m (est)']
const COAST_COLUMNS = ['Where', 's / lap', 'Laps', 'Share %', 'vs the top place']
const STRAIGHT_COLUMNS = ['Straight', 'Best', 'Median', 'σ (s)', 'Trap best', 'Trap med', 'Exit Δ']
const LAP_COLUMNS = ['Lap', 'Time', 'Vmax', 'Avg', 'Min', 'Lat g', 'Brk g', 'Brake s', 'Coast s']
const UNITS = ['', 's', 's', 's', 's', '', '', '% of the session grip envelope']

/** Corner `n`'s entry on lap `lapN`: the best lap's odometer through that lap's warp. */
export function cornerSample(s: Session, lapN: number, n: number): number | null {
  const c = s.corners?.list.find((x) => x.n === n)
  return c ? bestDistSample(s, lapN, c.startDist) : null
}

/** The sample of lap `lapN` at `dBest` metres along the best lap, through that lap's warp. */
function bestDistSample(s: Session, lapN: number, dBest: number): number | null {
  const lap = s.laps.find((l) => l.n === lapN)
  if (!lap || !s.corners) return null
  const w = lap.warpToBest
  const d = w ? interp([dBest], w.best, w.lap)[0]
    : lap.n === s.corners.refLapN ? dBest : dBest * (lap.distanceM / Math.max(s.corners.refDistM, 1e-9))
  return sampleAtLapDist(s, lapN, d)
}

type TabId = 'trust' | 'pace' | 'corners' | 'braking' | 'coasting' | 'straights' | 'perlap' | 'bylap' | 'sectors' | 'splits'
  | 'stints' | 'moments' | 'ideal'   // WEB-65
  | 'lapcorners'   // WEB-150
  | 'marks'   // WEB-161
// WEB-64: the desktop page's SESSION, SPEED · G and DRIVING tile groups, one tab (analysis/statsTiles.ts).
type TilesTabId = TabId | 'session' | 'gmeter'
const SECTOR_COLUMNS = ['Sector', 'Best', 'Median', 'σ (s)']

interface Tab { id: TilesTabId; label: string }

type ChartsMod = typeof import('./StatsCharts')
/** WEB-185: a pass pressed while pass.ts was on its way plays unless another was pressed, or another lap or recording taken, since. */
let asked = 0
async function passes(s: Session, run: (m: typeof import('./pass')) => void): Promise<void> {
  const mine = ++asked, lap = store.get().selectedLapN, m = await import('./pass'), now = store.get()
  if (mine === asked && now.session === s && now.selectedLapN === lap) run(m)
}
let chartsP: Promise<ChartsMod> | null = null
/** The charts chunk, fetched the first time a tab that draws one shows. */
function useCharts(want: boolean): ChartsMod | null {
  const [m, setM] = useState<ChartsMod | null>(null)
  useEffect(() => { if (want && !m) void (chartsP ??= import('./StatsCharts')).then((x) => setM(() => x)) }, [want])
  return m
}

// WEB-161: the Marks page (Marks.tsx), fetched the first time its tab shows.
type MarksMod = typeof import('./Marks')
let marksP: Promise<MarksMod> | null = null
function MarksTab(props: { session: Session }) {
  const [m, setM] = useState<MarksMod | null>(null)
  useEffect(() => void (marksP ??= import('./Marks')).then((x) => setM(() => x)), [])
  return m ? <m.default {...props} /> : null
}
// WEB-150: the selected lap's corners (LapCorners.tsx), fetched the first time its tab shows.
type LapCornersMod = typeof import('./LapCorners')
let lapCornersP: Promise<LapCornersMod> | null = null
function LapCornersTab(props: { session: Session; lapN: number }) {
  const [m, setM] = useState<LapCornersMod | null>(null)
  useEffect(() => void (lapCornersP ??= import('./LapCorners')).then((x) => setM(() => x)), [])
  return m ? <m.default {...props} /> : null
}

/** WEB-88: the desktop's File ▸ Export ▸ "Copy stats summary" (export_controller.copy_stats_summary):
 *  the session's statistics as plain text on the clipboard, string-equal to the desktop's
 *  (analysis/report.ts, its own chunk, fetched on the first click), and the desktop's status line.
 *  Only once a valid lap is timed: the desktop greys the action out without one. */
function CopySummary(props: { s: Session; raw: Session; demo: boolean }) {
  const [said, setSaid] = useState('')
  const copy = async () => {
    const t0 = performance.now()
    try {
      const R = await import('../analysis/report')
      const i = R.reportInput(props.s, props.demo)
      const text = i && R.summaryText(i)
      if (!text) throw new Error('no valid lap')
      await navigator.clipboard.writeText(text)
      ;(window as { __pacerReportMs?: number }).__pacerReportMs = performance.now() - t0
      setSaid('stats summary copied — paste it into a chat')
    } catch {
      setSaid('could not copy the stats summary')
    }
  }
  // WEB-93: export_controller.export_report. The picker opens before anything else awaits, while the
  // click still counts as a gesture; 'documents', never the footage's folder.
  // WEB-150: and export_laps_csv, the lap times for a spreadsheet, always in km/h (`raw`).
  // WEB-170: and export_channels_csv, one lap's samples: the selected lap's, else the best's.
  const lapN = useStore((x) => x.selectedLapN) ?? props.s.summary.fastestN
  const save = async (csv: 0 | 1 | 2) => {
    const name = `${props.demo ? 'pacer-synthetic-demo' : (props.s.raw.chapterNames?.[0] ?? props.s.name).replace(/\.[^.]*$/, '')}${['_report.html', '_laps.csv', `_lap${lapN}_channels.csv`][csv]}`
    try {
      const to = await window.showSaveFilePicker?.({
        suggestedName: name, startIn: 'documents', types: [csv ? { description: 'CSV files', accept: { 'text/csv': ['.csv'] } } : { description: 'HTML files', accept: { 'text/html': ['.html'] } }],
      }) ?? null
      if (csv === 2) return setSaid(await (await import('../analysis/channelsCsv')).saveChannelsCsv(props.raw, props.demo, lapN!, name, to))
      if (csv) return setSaid(await (await import('../analysis/lapsCsv')).saveLapsCsv(props.raw, props.demo, name, to))
      setSaid('building the session report…')
      setSaid(await (await import('../analysis/reportPaint')).saveReport(props.s, props.demo, name, to))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setSaid(`export failed: ${(e as Error).name}`)
    }
  }
  return (
    <p class="note stats-acts" style={{ display: 'flex', gap: 'var(--s2)', alignItems: 'baseline', flexWrap: 'wrap' }}>
      <button type="button" data-report="copy" onClick={() => void copy()}
        title="Copy this session's statistics — pace, ideal lap, peaks, driving — as plain text, with the ideal lap's lap count, ready to paste into a chat">
        Copy stats summary</button>
      {props.s.stats?.idealSegs ? <button type="button" data-report="save" onClick={() => void save(0)}
        title="A one-page self-contained report: session stats, lap table, map + chart snapshots — in the speed unit you're reading on screen">
        Save session report…</button> : null}
      {props.s.stats?.idealSegs ? <button type="button" data-report="csv" onClick={() => void save(1)}
        title="One row per lap: time, distance, splits, each corner's time and apex speed, for a spreadsheet; always in km/h">
        Save lap times (CSV)…</button> : null}
      {props.s.stats?.idealSegs && lapN !== null ? <button type="button" data-report="channels" onClick={() => void save(2)}
        title="One row per sample of the lap: time, the GPS coordinates of where you drove, distance, speed, g, for a spreadsheet or a program; always in m/s and km/h">
        {/* WEB-187: such a file is passed on: said on the button itself, which a phone's row of buttons cannot hide */}
        Save lap {lapN}'s channels and GPS coordinates (CSV)…</button> : null}
      {/* not a live region: the view keeps one (App.tsx, WEB-42), the error line's */}
      <span data-report="said">{said}</span>
    </p>
  )
}

/** WEB-209: `part`: which of the page's tabs this is: Corners with its three views, Stats with its four groups, or Marks. `shown`: that tab is
 *  the one in sight. */
export default function StatsPanel(props: { session: Session; part: 'corners' | 'stats' | 'marks'; shown: boolean }) {
  const { part } = props, { open } = usePanels()
  // WEB-106: every text below (the copied summary, the hovers and the saved report too) from the session in the
  // chosen unit; the charts take the session itself, which they keep their data by
  const raw = props.session, s = U.mph ? inMph(raw) : raw, unit = unitOf(s)[0]
  const st = s.stats
  const lapN = useStore((x) => x.selectedLapN)
  const demo = useStore((x) => !!x.demo)
  const grip = (st?.corners[0]?.cells.length ?? 0) > 7
  const tabs: Tab[] = []
  // WEB-64: SESSION heads the desktop page, above DATA TRUST
  if (st?.tiles) tabs.push({ id: 'session', label: 'Session' })
  if (st?.trust?.length) tabs.push({ id: 'trust', label: 'Data trust' })
  // WEB-68: with no valid lap the desktop hides PACE behind its banner (_set_no_laps_state)
  if (st?.pace && !s.noLaps) tabs.push({ id: 'pace', label: 'Pace' })
  // WEB-65: the desktop page's next three, in its order (each absent where the desktop hides it)
  if (st?.stints) tabs.push({ id: 'stints', label: 'Stints' })
  if (st?.moments) tabs.push({ id: 'moments', label: 'Moments' })
  if (st?.idealLap) tabs.push({ id: 'ideal', label: 'Ideal lap' })
  if (st?.corners?.length) tabs.push({ id: 'corners', label: 'Corners' })
  if (s.corners?.list.length && s.laps.some((l) => l.corners?.length)) tabs.push({ id: 'lapcorners', label: 'Lap corners' })
  if (st?.braking?.length) tabs.push({ id: 'braking', label: 'Braking' })
  if (st?.coasting) tabs.push({ id: 'coasting', label: 'Coasting' })
  if (st?.straights?.rows.length) tabs.push({ id: 'straights', label: 'Straights' })
  if (st?.perLap?.length) tabs.push({ id: 'perlap', label: 'Per lap' })
  if (st?.byLap?.rows.length) tabs.push({ id: 'bylap', label: 'Corners by lap' })
  // WEB-53: only with sector lines (the desktop hides both without): the map's Add sector (WEB-54).
  if (st?.sectors?.length) tabs.push({ id: 'sectors', label: 'Sectors' })
  if (st?.splits?.rows.length) tabs.push({ id: 'splits', label: 'Splits' })
  if (s.g) tabs.push({ id: 'gmeter', label: 'g-meter' })
  const [why, setWhy] = useState(false)   // the sentences that say what each figure is
  // WEB-61: the Quickest passes row last clicked and its place in that row's play order.
  const [cyc, setCyc] = useState<{ key: number; k: number } | null>(null)
  // WEB-76: the hovers (./StatsHovers.ts): one controller on the panel body, reading the current
  // session. (useState and useEffect only: a new preact hook here would be a new export of boot.js.)
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const [cur76] = useState(() => ({ s }))
  cur76.s = s
  useEffect(() => {
    if (!body) return
    // Nothing is fetched or built until a hover is first asked for: then ./StatsHovers takes over.
    const kinds = ['pointerover', 'focusin', 'pointerup']
    let off: (() => void) | null = null, dead = false
    const first = (e: Event) => {
      if (!(e.target as Element).closest('[data-hover]')) return
      for (const k of kinds) body.removeEventListener(k, first)
      void import('./StatsHovers').then((h) => { if (!dead) off = h.attachHovers(body, () => cur76.s, e) })
    }
    for (const k of kinds) body.addEventListener(k, first)
    return () => { dead = true; off?.(); for (const k of kinds) body.removeEventListener(k, first) }
  }, [body])
  // WEB-200: opened before the late message is here, the panel keeps its room and comes whole: that message brings the buttons above the
  // tabs and six tabs in among the rest, and what was about to be pressed moved. Not for ever: a worker can end without a word.
  // (`kept` comes with it; a session of an older build has none, but its `report`.)
  const [tired, setTired] = useState('')
  useStore((x) => x.late)   // the message fills the same Session in
  useEffect(() => { const t = setTimeout(setTired, 10_000, raw.key); return () => clearTimeout(t) }, [raw.key])
  const held = !raw.kept && !st?.report && tired !== raw.key
  const has = (id: string): boolean => tabs.some((t) => t.id === id)
  const groups: (readonly [id: string, name: string, sections: readonly string[]])[] = part === 'marks' ? [['marks', 'Marks', ['marks']]]
    : part === 'corners' ? CORNER_VIEWS.filter(([id]) => has(id)).map(([id, name]) => [id, name, [id]] as const)
    : GROUPS.map(([id, name, of]) => [id, name, of.filter(has)] as const).filter((g) => g[2].length)
  const cur = groups.find((g) => g[0] === (part === 'corners' ? open.corners : open.stats)) ?? groups[0]
  const on = (id: TilesTabId): boolean => !!cur?.[2].includes(id)
  const charts = useCharts(props.shown && (on('pace') || on('session')))
  if (part === 'marks') return <div class="stats stats-body"><MarksTab session={s} /></div>
  if (held) return <div class="stats stats-body" ref={setBody}><p class="note stats-wait">Working out the figures over your laps…</p></div>
  if (!cur) return <div class="stats stats-body"><p class="note stats-wait">{s.noLaps ?? 'No figures for this recording.'}</p></div>
  const target = lapN ?? s.summary.fastestN
  const go = (n: number) => {
    if (target == null) return
    const idx = cornerSample(s, target, n)
    if (idx === null) return
    if (store.get().selectedLapN !== target) store.set({ selectedLapN: target })
    scrubTo(idx)
  }
  const pickLap = (n: number) => { if (s.laps.some((l) => l.n === n)) store.set({ selectedLapN: n }) }
  // WEB-65: a MOMENTS row selects its lap and, for the corner moment, moves to that corner on it
  const jump = (lapN: number | null, cid: number | null) => {
    if (lapN === null || !s.laps.some((l) => l.n === lapN)) return
    if (store.get().selectedLapN !== lapN) store.set({ selectedLapN: lapN })
    const idx = cid === null ? null : cornerSample(s, lapN, cid)
    if (idx !== null) scrubTo(idx)
  }
  const quick = st?.quickest ? quickestView(st.quickest.corners, st.quickestS ?? null, st.quickest.counted) : null
  // The cycle holds while the lap it names stays selected (QuickestPassTable.forget_cycle otherwise).
  const cycled = (r: QuickestRow) => cyc && cyc.key === r.key && r.laps[cyc.k] === lapN ? cyc.k : null
  const playPass = (r: QuickestRow) => {
    if (!r.laps.length) return
    const was = cycled(r)
    const k = was === null ? 0 : (was + 1) % r.laps.length
    setCyc({ key: r.key, k })
    const n = r.laps[k]!
    if (r.clips) return void passes(s, (m) => m.playQuickest(s, r, k)) // WEB-113
    // a corner: its entry; a sector: its first boundary on the best lap (S1: the lap's start)
    const g = st?.sectorGuides
    const d = r.key > 0 ? s.corners?.list.find((c) => c.n === r.key)?.startDist ?? null
      : -r.key - 1 === 0 ? 0 : g?.d[-r.key - 2] ?? null
    const idx = d === null ? null : bestDistSample(s, n, d)
    if (store.get().selectedLapN !== n) store.set({ selectedLapN: n })
    if (idx !== null) scrubTo(idx)
  }
  const pick = (id: string) => setPanels({ open: { ...open, [part]: id } })
  const onKey = (e: KeyboardEvent) => {
    const k = groups.indexOf(cur), n = groups.length
    const to = { ArrowRight: (k + 1) % n, ArrowLeft: (k - 1 + n) % n, Home: 0, End: n - 1 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    pick(groups[to]![0])
    document.getElementById(`stats-tab-${groups[to]![0]}`)?.focus()
  }
  /** What a section is found by (panels.ts showTab). */
  const at = (id: TilesTabId) => <span class="stats-at" id={`stats-sec-${id}`} />
  return (
      <div class={`stats stats-body${why ? ' why' : ''}`} ref={setBody}>
        <div class="stats-top">
          <div class="seg stats-tabs" role="tablist" aria-label={part === 'corners' ? 'Corners' : 'Stats'} onKeyDown={onKey}>
            {groups.map(([id, name]) => (
              <button type="button" role="tab" id={`stats-tab-${id}`} key={id} aria-selected={id === cur[0]}
                aria-controls={`stats-panel-${part}`} tabIndex={id === cur[0] ? 0 : -1} class="stats-tab"
                onClick={() => pick(id)}>{name}</button>
            ))}
          </div>
          <button type="button" class="act round small" aria-pressed={why} aria-label="What the figures mean" title="What the figures mean" onClick={() => setWhy(!why)}><Icon n="info" /></button>
        </div>
        {s.noLaps ? <div class="stats-nolaps" role="note">
          <p class="stats-nolaps-banner">{NO_LAPS_BANNER}</p>
          <p class="note">{s.noLaps}</p>
        </div> : null}
        <div role="tabpanel" id={`stats-panel-${part}`} aria-labelledby={`stats-tab-${cur[0]}`} class="stats-panel">
          {on('gmeter') && props.shown ? <>{at('gmeter')}<h3 class="stats-h">g-meter</h3><LazyGMeter session={raw} /></> : null}
          {on('session') ? <>{at('session')}
            <p class="note stats-cap" id="stats-cap-session">The recording as a whole, then its speed and g peaks and how much of
              each lap is spent on the brakes and coasting — medians and peaks over your clean laps, top speed over every valid
              lap. A dash says what the figure lacks.</p>
            {[st!.tiles!.session, st!.tiles!.speed, st!.tiles!.driving].map((grp, k) => grp ? (
              <div key={k} class="stats-tiles">
                <h3 class="stats-h" id={`stats-h-tiles-${k}`} {...(k === 2 ? { 'data-hover': 'driving', tabIndex: 0 } : {})}>{grp.heading}</h3>
                <div class="stats-scroll" tabIndex={0} role="region" aria-labelledby={`stats-h-tiles-${k}`}>
                  <table class="stats-table stats-facts stats-tilegroup" aria-describedby="stats-cap-session">
                    <thead>
                      <tr><th scope="col">Figure</th><th scope="col">Value</th></tr>
                    </thead>
                    <tbody>
                      {/* the desktop has no time of day on the demo (Session._stats_wall_clock_ms) */}
                      {grp.tiles.filter((t) => !(demo && t.caption === 'on track')).map((t) => (
                        <tr key={t.caption} data-hover={`tile:${t.caption}`} tabIndex={0}><th scope="row">{t.caption}</th><td>{t.value}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {grp.note ? <p class="note stats-cap">{grp.note}</p> : null}
                {k === 1 && charts ? <><charts.Distributions session={raw} mph={s.mph} /><charts.FrictionCircle session={raw} /></> : null}
              </div>
            ) : k === 1 && charts ? <div key={k}><charts.Distributions session={raw} mph={s.mph} /><charts.FrictionCircle session={raw} /></div> : null)}
          </> : null}
          {on('trust') ? <>{at('trust')}
            <h3 class="stats-h">DATA TRUST</h3>
            <p class="note stats-cap" id="stats-cap-trust">What every number on this page is worth: the caveats first, then where
              the data came from.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Data trust table" data-hover="trust">
              <table class="stats-table stats-facts stats-trust" aria-describedby="stats-cap-trust">
                <thead>
                  <tr><th scope="col">Fact</th><th scope="col">What it says</th></tr>
                </thead>
                <tbody>
                  {st!.trust!.map((r) => {
                    const at = r.words ? r.value.indexOf(r.words, r.lead?.length ?? 0) : -1
                    return (
                      <tr key={r.term} class={r.caveat ? 'caveat' : undefined}>
                        <th scope="row">{r.caveat ? <span aria-hidden="true">⚠ </span> : null}{r.term}</th>
                        <td>{at < 0 ? r.value : <>{r.value.slice(0, at)}<strong class={`tone-${r.tone}`}>{r.words}</strong>{r.value.slice(at + r.words!.length)}</>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </> : null}
          {on('pace') ? <>{at('pace')}
            <h3 class="stats-h">{st!.pace!.heading}</h3>
            <p class="note stats-cap" id="stats-cap-pace">Your lap times over the clean laps (valid; no GPS dropout, not off the
              line, not timed across a missing chapter). Race pace is your best run of three laps in a row; best rolling is the
              fastest complete loop from any point on track — a target, not a lap you drove.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Pace table" data-hover="pace">
              <table class="stats-table stats-facts stats-pace" aria-describedby="stats-cap-pace">
                <thead>
                  <tr><th scope="col">Figure</th><th scope="col">Value</th></tr>
                </thead>
                <tbody>
                  {st!.pace!.rows.map((r) => <tr key={r.caption} data-hover={`tile:${r.caption}`} tabIndex={0}><th scope="row">{r.caption}</th><td>{r.value}</td></tr>)}
                </tbody>
              </table>
            </div>
            {charts ? <charts.PaceSpark session={raw} /> : null}
          </> : null}
          {on('corners') ? <>{at('corners')}
            {/* WEB-39: Grip (est) arrives with the late message (it reads the g-meter) */}
            <h3 class="stats-h">CORNERS · speeds in {unit}{grip ? ' · grip %' : ''}</h3>
            <p class="note stats-cap" id="stats-cap-corners">Times in seconds over your clean laps; a row shows that corner on lap {target ?? '—'}.
              ◆ marks the corners where your passes vary most and cost most.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Corners table, scrolls sideways" data-hover="corners">
              <table class="stats-table" aria-describedby={st!.cornersNote ? 'stats-cap-corners stats-note-corners' : 'stats-cap-corners'}>
                <thead>
                  <tr>{COLUMNS.slice(0, grip ? 8 : 7).map((c, k) => <th scope="col" key={c} title={k ? `${c} (${UNITS[k] || unit})` : c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {st!.corners.map((r) => (
                    <tr key={r.n} class={r.marked ? 'marked' : undefined} onClick={() => go(r.n)}>
                      <th scope="row">
                        <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); go(r.n) }}
                          aria-label={`${r.cells[0]}, ${r.direction}-hand: show it on lap ${target ?? ''}`}>
                          {r.cells[0]} <span class="stats-dir" aria-hidden="true">{r.direction === 'left' ? '↰' : '↱'}</span>
                        </button>
                      </th>
                      {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* WEB-51: the desktop's note under the table (CornersSection._note_text) */}
            {st!.cornersNote ? <p class="note stats-cap" id="stats-note-corners">{st!.cornersNote}</p> : null}
            {/* WEB-61: the desktop Corners tab's Quickest passes (QuickestPassTable), off CORNERS BY LAP */}
            {quick ? <>
              <h3 class="stats-h" id="stats-h-quickest">Quickest passes</h3>
              <p class="note stats-cap" id="stats-cap-quickest">Your quickest pass through each corner (and each sector you drew
                on the map), the lap it was on and the laps level with it: closer than the timing can tell apart. ★ marks a
                quickest pass no other lap matches. A row shows that pass; the same row again, the next level lap.
                {quick.level ? <> <span class="stats-level">{quick.level}</span>.</> : null}
                {quick.notCounted ? <> {quick.notCounted}.</> : null}</p>
              {quick.empty ? <p class="note stats-cap stats-empty"><strong>{quick.empty.title}.</strong> {quick.empty.body}</p> : (
                <div class="stats-scroll" tabIndex={0} role="region" aria-label="Quickest passes table" data-hover="quickest">
                  <table class="stats-table stats-quickest" aria-labelledby="stats-h-quickest" aria-describedby="stats-cap-quickest">
                    <thead>
                      <tr>{QUICKEST_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                    </thead>
                    <tbody>
                      {quick.rows.map((r, i) => {
                        const k = cycled(r)
                        const rule = r.key < 0 && (i === 0 || quick.rows[i - 1]!.key > 0)
                        return (
                          <tr key={r.key} class={[rule ? 'group' : '', k !== null ? 'current' : ''].join(' ').trim() || undefined}
                            onClick={() => playPass(r)}>
                            <th scope="row">
                              <button type="button" class="stats-go" disabled={!r.laps.length}
                                onClick={(e) => { e.stopPropagation(); playPass(r) }}
                                aria-label={r.laps.length ? `${r.cells[0]}: play lap ${r.laps[k === null ? 0 : (k + 1) % r.laps.length]}'s pass` : `${r.cells[0]}: not timed`}>
                                {r.cells[0]}{r.direction ? <> <span class="stats-dir" aria-hidden="true">{r.direction === 'left' ? '↰' : '↱'}</span></> : null}
                              </button>
                            </th>
                            <td class={r.star ? 'q-star' : undefined}>{r.cells[1]}</td>
                            <td>{r.cells[2]}</td>
                            <td class={r.laps.length > 1 ? 'q-level' : 'q-level q-dim'}>{k === null ? r.cells[3] : r.cycle[k]}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </> : null}
          </> : null}
          {on('lapcorners') && target != null ? <LapCornersTab session={s} lapN={target} /> : null}
          {on('braking') ? <>{at('braking')}
            <h3 class="stats-h">BRAKING</h3>
            <p class="note stats-cap" id="stats-cap-braking">Your brake-onset point over the clean laps: its scatter (σ, max − min) in metres,
              the median brake's peak as a % of your session's hardest, and how far past your onset a stop held at that
              peak all the way to the apex would begin — a model's bound, not a brake point to aim for.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Braking table, scrolls sideways" data-hover="braking">
              <table class="stats-table stats-braking" aria-describedby="stats-cap-braking">
                <thead>
                  <tr>{BRAKE_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {st!.braking!.map((r) => (
                    <tr key={r.n} onClick={() => go(r.n)}>
                      <th scope="row">
                        <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); go(r.n) }}
                          aria-label={`${r.cells[0]}: show it on lap ${target ?? ''}`}>{r.cells[0]}</button>
                      </th>
                      {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </> : null}
          {on('coasting') ? <>{at('coasting')}
            <h3 class="stats-h">{st!.coasting!.heading}</h3>
            <p class="note stats-cap" id="stats-cap-coasting">Where your coasting happens: each clean lap's coasting split over
              the corners and the straights between them, seconds per lap, most first. A row shows that place's corner (a
              straight, the corner feeding it) on lap {target ?? '—'}.</p>
            {st!.coasting!.rows.length ? (
              <div class="stats-scroll" tabIndex={0} role="region" aria-label="Coasting table, scrolls sideways" data-hover="coasting">
                <table class="stats-table stats-coasting" aria-describedby="stats-cap-coasting stats-note-coasting">
                  <thead>
                    <tr>{COAST_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {st!.coasting!.rows.map((r) => (
                      <tr key={r.cells[0]} onClick={() => go(r.n)}>
                        <th scope="row">
                          <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); go(r.n) }}
                            aria-label={`${r.cells[0]}: show C${r.n} on lap ${target ?? ''}`}>{r.cells[0]}</button>
                        </th>
                        {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <p class="note stats-cap" id="stats-note-coasting">{st!.coasting!.note}</p>
          </> : null}
          {on('straights') ? <>{at('straights')}
            <h3 class="stats-h">{st!.straights!.heading}</h3>
            <p class="note stats-cap" id="stats-cap-straights">Each straight's time in seconds over your clean laps, the speed at
              its end (trap), and how the corner before it is exited: your usual exit against your best lap's. A row shows
              the corner feeding that straight on lap {target ?? '—'}.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Straights table, scrolls sideways" data-hover="straights">
              <table class="stats-table stats-straights" aria-describedby={st!.straights!.note ? 'stats-cap-straights stats-note-straights' : 'stats-cap-straights'}>
                <thead>
                  <tr>{STRAIGHT_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {st!.straights!.rows.map((r) => (
                    <tr key={r.cells[0]} onClick={() => go(r.n)}>
                      <th scope="row">
                        <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); go(r.n) }}
                          aria-label={`${r.cells[0]}: show C${r.n} on lap ${target ?? ''}`}>{r.cells[0]}</button>
                      </th>
                      {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* WEB-51: the exit-leverage note under the table (StraightsSection._note_text), when it has one */}
            {st!.straights!.note ? <p class="note stats-cap" id="stats-note-straights" tabIndex={0} data-hover="straightsNote">{st!.straights!.note}</p> : null}
          </> : null}
          {on('perlap') ? <>{at('perlap')}
            <h3 class="stats-h">PER LAP · speeds in {unit}</h3>
            <p class="note stats-cap" id="stats-cap-perlap">Every valid lap: top, average and lowest speed, the peak lateral and
              braking g, and the seconds on the brakes and coasting. ★ is your best lap, ⚠ a lap with a GPS dropout or off
              the line. A row selects that lap.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Per-lap table, scrolls sideways" data-hover="perlap">
              <table class="stats-table stats-perlap" aria-describedby="stats-cap-perlap">
                <thead>
                  <tr>{LAP_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {st!.perLap!.map((r) => (
                    <tr key={r.n} class={r.n === lapN ? 'current' : undefined} onClick={() => pickLap(r.n)}>
                      <th scope="row">
                        <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); pickLap(r.n) }}
                          aria-label={`Lap ${r.n}: select it`} aria-pressed={r.n === lapN}>{r.cells[0]}</button>
                      </th>
                      {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </> : null}
          {on('bylap') ? <>{at('bylap')}
            <h3 class="stats-h">CORNERS BY LAP</h3>
            <p class="note stats-cap" id="stats-cap-bylap">Each clean lap's time through each corner, in seconds. ▼ marks a pass
              well off your usual time for that corner; the shade grows toward it (warm slower, cool quicker). A muted cell's
              edge could not be matched on track, so it is not compared. A time plays that lap's pass; the lap selects it.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Corners-by-lap table, scrolls sideways" data-hover="bylap">
              <table class="stats-table stats-bylap" aria-describedby={st!.byLap!.note ? 'stats-cap-bylap stats-note-bylap' : 'stats-cap-bylap'}>
                <thead>
                  <tr>{st!.byLap!.columns.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {st!.byLap!.rows.map((r) => (
                    <tr key={r.n} class={r.n === lapN ? 'current' : undefined} onClick={() => pickLap(r.n)}>
                      <th scope="row">
                        <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); pickLap(r.n) }}
                          aria-label={`Lap ${r.n}: select it`} aria-pressed={r.n === lapN}>{r.cells[0]}</button>
                      </th>
                      <td>{r.cells[1]}</td>
                      {r.cells.slice(2).map((c, k) => (
                        <td key={k} onClick={(e) => {
                          const cid = s.corners?.list[k]?.n
                          if (!cid || e.shiftKey || e.metaKey || e.ctrlKey) return // a selection gesture: the row's
                          e.stopPropagation()
                          void passes(s, (m) => m.playLapPass(s, r.n, cid))
                        }} class={r.muted[k] ? 'muted' : r.heat[k] ? `heat${r.heat[k]! > 0 ? 'p' : 'n'}${Math.abs(r.heat[k]!)}` : undefined}>{c}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* WEB-61: the desktop's line under the grid (StatsView._corner_grid_note_text) */}
            {st!.byLap!.note ? <p class="note stats-cap" id="stats-note-bylap">{paletteNote(st!.byLap!.note, HUE.cb)}</p> : null}
          </> : null}
          {on('sectors') ? <>{at('sectors')}
            <h3 class="stats-h">SECTORS</h3>
            <p class="note stats-cap" id="stats-cap-sectors">Each sector's best, typical and spread over your clean laps, from
              your sector lines.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Sectors table" data-hover="sectors">
              <table class="stats-table stats-sectors" aria-describedby="stats-cap-sectors">
                <thead>
                  <tr>{SECTOR_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {st!.sectors!.map((r) => (
                    <tr key={r.n}><th scope="row">{r.cells[0]}</th>{r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
          </> : null}
          {on('splits') ? <>{at('splits')}
            <h3 class="stats-h">SPLITS</h3>
            <p class="note stats-cap" id="stats-cap-splits">{st!.splits!.note} A row selects that lap.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Splits table, scrolls sideways" data-hover="splits">
              <table class="stats-table stats-splits" aria-describedby="stats-cap-splits">
                <thead>
                  <tr>{st!.splits!.columns.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {st!.splits!.rows.map((r) => (
                    <tr key={r.n} class={r.n === lapN ? 'current' : undefined} onClick={() => pickLap(r.n)}>
                      <th scope="row">
                        <button type="button" class="stats-go" onClick={(e) => { e.stopPropagation(); pickLap(r.n) }}
                          aria-label={`Lap ${r.n}: select it`} aria-pressed={r.n === lapN}>{r.cells[0]}</button>
                      </th>
                      {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </> : null}
          {/* WEB-65: STINTS (statsStints.ts): one row per run on track; no row action (the desktop has none) */}
          {on('stints') ? <>{at('stints')}
            <h3 class="stats-h">{st!.stints!.heading}</h3>
            <p class="note stats-cap" id="stats-cap-stints">Each run on track and how it went: a run ends where the recording holds
              unanalysed time (a pit stop, a spin, laps a GPS dropout flagged). The last two columns, side by side and with no
              verdict, say whether the lap time and your slowest-point speed moved together through the run.</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Stints table, scrolls sideways" data-hover="stints">
              <table class="stats-table stats-stints" aria-describedby="stats-cap-stints stats-note-stints">
                <thead>
                  <tr>{STINT_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                </thead>
                <tbody>
                  {st!.stints!.rows.map((r) => (
                    <tr key={r.cells[0]}><th scope="row">{r.cells[0]}</th>
                      {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p class="note stats-cap" id="stats-note-stints">{st!.stints!.note}</p>
          </> : null}
          {/* WEB-65: MOMENTS (statsMoments.ts): a row selects its lap (and moves to the corner of the corner moment) */}
          {on('moments') ? <>{at('moments')}
            <h3 class="stats-h" data-hover="momentsHead" tabIndex={0}>MOMENTS</h3>
            <p class="note stats-cap" id="stats-cap-moments">{st!.moments!.note}</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Moments table" data-hover="momentsTable">
              <table class="stats-table stats-facts stats-moments" aria-describedby="stats-cap-moments">
                <thead>
                  <tr><th scope="col">Moment</th><th scope="col">Where</th></tr>
                </thead>
                <tbody>
                  {st!.moments!.rows.map((r) => (
                    <tr key={r.label} onClick={() => jump(r.lapN, r.cid)}>
                      <th scope="row">
                        <button type="button" class="stats-go" disabled={r.lapN === null}
                          onClick={(e) => { e.stopPropagation(); jump(r.lapN, r.cid) }}
                          aria-label={`${r.label}: select lap ${r.lapN ?? ''}${r.cid !== null ? `, show C${r.cid}` : ''}`}>{r.label}</button>
                      </th>
                      <td>{r.value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {st!.moments!.caveat.map((c) => <p class="note stats-cap" key={c}>{c}</p>)}
          </> : null}
          {/* WEB-65: IDEAL LAP (statsIdeal.ts): the two target tiles, the sample, the decomposition; a row shows its corner */}
          {on('ideal') ? <>{at('ideal')}
            <h3 class="stats-h">IDEAL LAP</h3>
            <p class="note stats-cap" id="stats-cap-ideal">{st!.idealLap!.sample}</p>
            <div class="stats-scroll" tabIndex={0} role="region" aria-label="Ideal lap figures">
              <table class="stats-table stats-facts stats-ideal-tiles" aria-describedby="stats-cap-ideal">
                <thead>
                  <tr><th scope="col">Figure</th><th scope="col">Value</th></tr>
                </thead>
                <tbody>
                  {st!.idealLap!.tiles.map((t) => (
                    <tr key={t.caption} data-hover={`tile:${t.caption}`} tabIndex={0}><th scope="row">{t.caption}</th>
                      <td>{st!.idealLap!.muted ? <em>{t.value}</em> : t.value}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            {st!.idealLap!.rows.length ? (
              <div class="stats-scroll" tabIndex={0} role="region" aria-label="Ideal lap segments table, scrolls sideways" data-hover="ideal">
                <table class="stats-table stats-ideal" aria-describedby="stats-note-ideal">
                  <thead>
                    <tr>{IDEAL_COLUMNS.map((c) => <th scope="col" key={c}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {st!.idealLap!.rows.map((r) => (
                      <tr key={r.cells[0]} onClick={() => r.ring !== null && go(r.ring)}>
                        <th scope="row">
                          <button type="button" class="stats-go" disabled={r.ring === null}
                            onClick={(e) => { e.stopPropagation(); if (r.ring !== null) go(r.ring) }}
                            aria-label={`${r.cells[0]}: show C${r.ring ?? ''} on lap ${target ?? ''}`}>{r.cells[0]}</button>
                        </th>
                        {r.cells.slice(1).map((c, k) => <td key={k}>{c}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <p class="note stats-cap" id="stats-note-ideal">{st!.idealLap!.note}</p>
          </> : null}
        </div>
        {on('session') && st?.report?.v && st.tiles && st.pace ? <CopySummary s={s} raw={raw} demo={demo} /> : null}
      </div>
  )
}
