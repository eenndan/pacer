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
import type { Lap, Session } from '../contracts'
import { scrubTo } from './marker'
import { store, useStore } from './store'
import { sampleAtLapDist } from './WhereTime'
import { interp } from '../analysis/lag'
import { plainOuts } from '../analysis/joined'
import { asGood, goodMoment, rough, secs } from './asGood'
import { straightsSays } from './lead'
import { leadOf } from './WhereBody'
import { QUICKEST_COLUMNS, quickestView, type QuickestRow } from '../analysis/quickest'
import { STINT_COLUMNS } from '../analysis/statsStints'
import { IDEAL_COLUMNS } from '../analysis/statsIdeal'
import { inMph, unitOf } from '../analysis/mph'
import { passStrip } from '../analysis/quickest'
import { counted, levelOf } from '../analysis/typical'
import { paletteNote } from '../analysis/statsTables'
import './stats.css'
import { LazyGMeter } from './lazySlots'
import { CORNER_VIEWS, GROUPS, phone, setPanels, usePanels } from './panels'
import { slowest } from '../analysis/slowest'
import { daySays } from '../analysis/unseen'
import { DayLine } from './DayLine'
import { HUE, U } from './format'
import { PassStrip } from './PassStrip'
import { Card, CornerName, Go, Grid, MoreButton, placeOf, Tiles } from './statsParts'
/** stats_panel.NO_LAPS_BANNER (WEB-68); its prose is the worker's Session.noLaps. */
const NO_LAPS_BANNER = 'No complete laps in this recording. There are no lap statistics to show.'

/** The lap that was spoiled, and one press to look without it (SRV-100's, for every figure); what is left out is said here too, for as long as it is (SRV-103). The sample has no file to be cut anew. */
function Out({ s, demo }: { s: Session; demo: boolean }) {
  const out = s.laps.filter((l) => l.hand), n = s.stats?.slow?.notes[0]?.[0], bad = s.laps.find((l) => l.n === n && l.clean), days = out.length > 1 || daySays(s).length > 0, one = days ? undefined : out[0]
  const counts = (l: Lap, yes: boolean) => (): void => void import('./rowMenu').then((m) => m.count(s, l, yes)).catch((e) => { console.error(e); store.set({ error: "That didn't load. Try again." }) })
  return <>
    {days ? <DayLine s={s} class="sc-out" /> : null}
    {one || bad ? <p class="sc-out">
      <span>{one ? `Without lap ${one.n}, as you wanted. ` : ''}{bad ? `Lap ${bad.n} was slow, and is counted here.` : ''}</span>
      {bad && !demo ? <button type="button" onClick={counts(bad, false)}>Leave lap {bad.n} out</button> : null}
      {one ? <button type="button" onClick={counts(one, true)}>Count lap {one.n} again</button> : null}
    </p> : null}
  </>
}
const COLUMNS = ['Corner', 'Best', 'Median', 'Spread', 'Med loss', 'Apex best', 'Apex med', 'Grip (est)']
const BRAKE_COLUMNS = ['Corner', 'n', 'Onset σ m', 'Span m', 'Commit %', 'Bound m (est)']
const COAST_COLUMNS = ['Where', 's / lap', 'Laps', 'Share %', 'vs the top place']
const STRAIGHT_COLUMNS = ['Straight', 'Best', 'Median', 'σ (s)', 'Trap best', 'Trap med', 'Exit Δ']
const LAP_COLUMNS = ['Lap', 'Time', 'Vmax', 'Avg', 'Min', 'Lat g', 'Brk g', 'Brake s', 'Coast s']
const UNITS = ['', 's', 's', 's, σ: how far your passes lie about their mean', 's', '', '', '% of the session grip envelope']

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
    <p class="stats-acts">
      <button type="button" data-report="copy" onClick={() => void copy()}
        title="Copy this session's statistics — pace, ideal lap, peaks, driving — as plain text, with the ideal lap's lap count, ready to paste into a chat">
        Copy summary</button>
      {props.s.stats?.idealSegs ? <button type="button" data-report="save" onClick={() => void save(0)}
        title="A one-page self-contained report: session stats, lap table, map + chart snapshots — in the speed unit you're reading on screen">
        Save report</button> : null}
      {props.s.stats?.idealSegs ? <button type="button" data-report="csv" onClick={() => void save(1)}
        title="One row per lap: time, distance, splits, each corner's time and apex speed, for a spreadsheet; always in km/h">
        Lap times, CSV</button> : null}
      {props.s.stats?.idealSegs && lapN !== null ? <button type="button" data-report="channels" onClick={() => void save(2)}
        title="One row per sample of the lap: time, the GPS coordinates of where you drove, distance, speed, g, for a spreadsheet or a program; always in m/s and km/h">
        {/* WEB-187: such a file is passed on: said on the button itself, which a phone's row of buttons cannot hide */}
        Lap {lapN} with GPS coordinates, CSV</button> : null}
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
  const good = part === 'stats' ? asGood(raw) : null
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
  const id = (what: string) => `stats-cap-${what}`
  const play = (n: number) => { if (target != null) void passes(s, (m) => m.playLapPass(s, target, n)) }
  const menu = (lap: number, key: number, e: MouseEvent, best = false) => { const at = placeOf(e); void import('./rowMenu').then((m) => m.passMenu(s, lap, key, at, best)) }
  const lapRow = (r: { n: number; cells: string[] }) => ({ key: r.n, class: r.n === lapN ? 'current' : undefined, onClick: () => pickLap(r.n),
    head: <Go on={r.n === lapN} says={`Lap ${r.n}: select it`} onClick={() => pickLap(r.n)}>{r.cells[0]}</Go>, cells: r.cells.slice(1) })
  const place = (r: { n: number; cells: string[] }) => ({ key: r.cells[0]!, onClick: () => go(r.n),
    head: <Go says={`${r.cells[0]}: show C${r.n} on lap ${target ?? ''}`} onClick={() => go(r.n)}>{r.cells[0]}</Go>, cells: r.cells.slice(1) })
  const plain = (cells: string[]) => ({ key: cells[0]!, head: cells[0], cells: cells.slice(1) })
  const strips = (r: QuickestRow) => {
    const c = s.corners?.list.findIndex((x) => x.n === r.key) ?? -1
    const far = new Set(c < 0 ? [] : (st?.byLap?.rows ?? []).filter((x) => x.cells[2 + c]?.includes('▼')).map((x) => x.n))
    return passStrip(counted(s, r.key), r.laps, far, levelOf(s, r.key))
  }
  const T = st?.tiles
  const late = !phone.matches && on('corners') && st?.byLap ? slowest(raw) : [], desk = late.length > 0 /* under five laps nothing says which times count, and there is no such column */, slowOf = (n: number) => late[raw.corners?.list.findIndex((c) => c.n === n) ?? -1] ?? '—'
  /** The slowest time beside the quickest, where a table has the room. */
  const slow = (cells: string[], text: string, at = 2): string[] => (desk ? [...cells.slice(0, at), text, ...cells.slice(at)] : cells)
  return (
      <div class="stats stats-body" ref={setBody}>
        {groups.length > 1 ? <div class="stats-top">
          <div class="seg stats-tabs" role="tablist" aria-label={part === 'corners' ? 'Corners' : 'Stats'} onKeyDown={onKey}>
            {groups.map(([g, name]) => (
              <button type="button" role="tab" id={`stats-tab-${g}`} key={g} aria-selected={g === cur[0]}
                aria-controls={`stats-panel-${part}`} tabIndex={g === cur[0] ? 0 : -1} class="stats-tab"
                onClick={() => pick(g)}>{name}</button>
            ))}
          </div>
        </div> : null}
        {s.noLaps ? <div class="stats-nolaps" role="note">
          <p class="stats-nolaps-banner">{NO_LAPS_BANNER}</p>
          <p class="note">{s.noLaps}</p>
        </div> : null}
        <div role="tabpanel" id={`stats-panel-${part}`} aria-labelledby={groups.length > 1 ? `stats-tab-${cur[0]}` : undefined} aria-label={groups.length > 1 ? undefined : cur[1]} class="stats-panel">
          {on('gmeter') && props.shown ? <Card id="gmeter" title="g-meter"><LazyGMeter session={raw} /></Card> : null}
          {on('session') && T ? <>
            {[T.session, T.speed, T.driving].map((grp, k) => <>
              {grp ? <Card key={k} id={['session', 'speed', 'drivingtiles'][k]!} title={grp.heading} hover={k === 2 ? 'driving' : undefined}
                about={<>{['The recording as a whole.', 'Peaks over your clean laps, top speed over every valid lap.', 'How much of each lap is spent on the brakes and coasting: medians over your clean laps.'][k]} A dash says what the figure lacks.{grp.note ? ` ${grp.note}` : ''}</>}>
                {/* the desktop has no time of day on the demo (Session._stats_wall_clock_ms) */}
                <Tiles name={grp.heading} by={id(['session', 'speed', 'drivingtiles'][k]!)} of={grp.tiles.filter((t) => !(demo && t.caption === 'on track'))} />
              </Card> : null}
              {k === 1 && charts ? <><section class="sc"><charts.Distributions session={raw} mph={s.mph} /></section><section class="sc"><charts.FrictionCircle session={raw} /></section></> : null}
            </>)}
          </> : null}
          {on('trust') ? <Card id="trust" title="DATA TRUST" about="What every number on this page is worth: the caveats first, then where the data came from.">
            <dl class="trust" data-hover="trust">
              {st!.trust!.map((r) => {
                const value = plainOuts(s, r.value), at = r.words ? value.indexOf(r.words, r.lead?.length ?? 0) : -1
                return <div key={r.term} class={r.caveat ? 'caveat' : undefined}><dt>{r.term}</dt>
                  <dd>{at < 0 ? value : <>{value.slice(0, at)}<strong class={`tone-${r.tone}`}>{r.words}</strong>{value.slice(at + r.words!.length)}</>}</dd></div>
              })}
            </dl>
          </Card> : null}
          {on('pace') ? <Card id="pace" title={st!.pace!.heading} about="Your lap times over the clean laps (valid; no GPS dropout, not off the line, not timed across a missing chapter). Race pace is your best run of three laps in a row; best rolling is the fastest complete loop from any point on track: a target, not a lap you drove.">
            <Tiles name="Pace" by={id('pace')} of={st!.pace!.rows} />
            {rough(good) ? <p class="sc-note">GPS was not steady here: laps under {secs(good.levelS)} s apart are level, and Best rolling and the Ideal lap read quicker than you were.</p> : null}
            {charts ? <charts.PaceSpark session={raw} /> : null}
          </Card> : null}
          {on('corners') ? <>
            {/* WEB-39: Grip (est) arrives with the late message (it reads the g-meter) */}
            <Card id="corners" title={`Corners · ${unit}${grip ? ' · grip %' : ''}`} about={<>Times in seconds over your clean laps; a row shows that corner on lap {target ?? '—'}, and ▶ plays it. ◆ marks the corners where your
              passes vary most and cost most.{st!.cornersNote ? ` ${st!.cornersNote}` : ''}</>}>
              <Out s={raw} demo={demo} />
              <Grid name="Corners" class={`corners ${desk ? 'wide' : ''}`} hover="corners" by={id('corners')} heads={slow(COLUMNS.slice(0, grip ? 8 : 7), 'Slowest')} tips={slow(COLUMNS.map((c, k) => (k ? `${c} (${UNITS[k] || unit})` : c)), 'Slowest (s)')}
                more={(r, e) => target != null && menu(target, r.key as number, e, true)}
                rows={st!.corners.map((r) => ({ key: r.n, class: r.marked ? 'marked' : undefined, onClick: () => go(r.n), cells: slow(r.cells.slice(1).map((c, k) => (k === 2 && c !== '—' ? `±${c}` : c)), slowOf(r.n), 1),
                  head: <CornerName name={r.cells[0]!} way={r.direction} play={() => play(r.n)} says={`${r.cells[0]}, ${r.direction}-hand: play lap ${target ?? ''}'s pass`} /> }))} />
            </Card>
            {/* WEB-61: the desktop Corners tab's Quickest passes (QuickestPassTable), off CORNERS BY LAP */}
            {quick ? <Card id="quickest" title="Quickest passes" about={<>Your quickest pass through each corner (and each sector you drew on the map), and every other lap's, one dot each, quickest at the left. The
              band is what the timing cannot tell apart, so the filled dots inside it are level. The dashed line is your typical pass; each row has a scale of its own. ★ marks a quickest pass no other lap matches. ▶ plays it, and
              pressed again the next level lap; a dot plays that lap's.{quick.level ? ` ${quick.level}.` : ''}{quick.notCounted ? ` ${quick.notCounted}.` : ''}</>}>
              {quick.empty ? <p class="stats-empty"><strong>{quick.empty.title}.</strong> {quick.empty.body}</p> : (
                <div class="stats-scroll" data-hover="quickest">
                  <table class="quickest" aria-labelledby="stats-h-quickest" aria-describedby={id('quickest')}>
                    <thead><tr>{[...QUICKEST_COLUMNS, 'Every lap', 'More'].map((c) => <th scope="col" key={c}>{c}</th>)}</tr></thead>
                    <tbody>
                      {quick.rows.map((r, i) => {
                        const k = cycled(r), at = r.laps[k ?? 0], strip = strips(r)
                        return (
                          <tr key={r.key} class={[r.key < 0 && (i === 0 || quick.rows[i - 1]!.key > 0) ? 'group' : '', k !== null ? 'current' : ''].join(' ').trim() || undefined}
                            onClick={() => playPass(r)} onContextMenu={(e) => { if (at) { e.preventDefault(); menu(at, r.key, e, true) } }}>
                            <th scope="row"><CornerName name={r.cells[0]!} way={r.direction} play={r.laps.length ? () => playPass(r) : null}
                              says={r.laps.length ? `${r.cells[0]}: play lap ${r.laps[k === null ? 0 : (k + 1) % r.laps.length]}'s pass` : `${r.cells[0]}: not timed`} /></th>
                            <td class={r.star ? 'q-time q-star' : 'q-time'}>{r.cells[1]}</td>
                            <td class="q-lap">{r.laps.length ? `Lap ${r.cells[2]}` : r.cells[2]}</td>
                            <td class="q-level">{k === null ? (r.laps.length > 1 ? `level with ${r.cells[3]}` : r.cells[3]) : r.cycle[k]}</td>
                            <td class="q-strip">{strip ? <PassStrip strip={strip} name={r.cells[0]!} star={r.star} lapN={k === null ? lapN : r.laps[k]!}
                              onPick={(n) => (r.key > 0 ? void passes(s, (m) => m.playLapPass(s, n, r.key)) : pickLap(n))} /> : null}</td>
                            <td class="q-more">{at ? <MoreButton name={r.cells[0]!} onClick={(e) => menu(at, r.key, e, true)} /> : null}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card> : null}
          </> : null}
          {on('lapcorners') && target != null ? <LapCornersTab session={s} lapN={target} /> : null}
          {on('braking') ? <Card id="braking" title="BRAKING" about="Where you brake, over the clean laps: how far that point scatters (σ, and the furthest apart) in metres, the median brake's peak as a % of your session's hardest, and how far past it a stop held at that peak all the way to the apex would begin. That last one is a model's bound, not a brake point to aim for.">
            <Grid name="Braking" class="stats-braking" hover="braking" by={id('braking')} heads={BRAKE_COLUMNS} rows={st!.braking!.map(place)} />
          </Card> : null}
          {on('coasting') ? <Card id="coasting" title={st!.coasting!.heading} about={<>Where your coasting happens: each clean lap's coasting split over the corners and the straights between them, seconds per lap, most first. A row shows
            that place's corner (a straight, the corner feeding it) on lap {target ?? '—'}. {st!.coasting!.note}</>}>
            {st!.coasting!.rows.length ? <Grid name="Coasting" class="stats-coasting" hover="coasting" by={id('coasting')} heads={COAST_COLUMNS} rows={st!.coasting!.rows.map(place)} /> : <p class="stats-empty">{st!.coasting!.note}</p>}
          </Card> : null}
          {on('straights') ? <Card id="straights" title={st!.straights!.heading} about={<>Each straight's time in seconds over your clean laps, the speed at its end (trap), and how the corner before it is exited: your usual exit
            against your best lap's. A row shows the corner feeding that straight on lap {target ?? '—'}.</>}>
            <Grid name="Straights" class="stats-straights" hover="straights" by={id('straights')} heads={STRAIGHT_COLUMNS} rows={st!.straights!.rows.map(place)} />
            {/* WEB-51: the exit-leverage note under the table (StraightsSection._note_text), when it has one */}
            {st!.straights!.note ? <p class="sc-note">{straightsSays(st!.straights!.note, leadOf(s))}</p> : null}
          </Card> : null}
          {on('bylap') ? <Card id="bylap" title="CORNERS BY LAP" about={<>Each clean lap's time through each corner, in seconds. ▼ marks a pass well off your usual time for that corner; the shade grows toward it (warm slower, cool quicker). A
            muted cell's edge could not be matched on track, so it is not compared. A time plays that lap's pass; the lap selects it.{st!.byLap!.note ? ` ${paletteNote(st!.byLap!.note, HUE.cb)}` : ''}</>}>
            <Out s={raw} demo={demo} />
            <Grid name="Corners by lap" class="stats-bylap" hover="bylap" rest by={id('bylap')} heads={st!.byLap!.columns} rows={st!.byLap!.rows.map((r) => ({ ...lapRow(r), cells: [r.cells[1], ...r.cells.slice(2).map((c, k) => {
              const cid = s.corners?.list[k]?.n
              return <td key={k} onContextMenu={(e) => { if (cid) { e.preventDefault(); menu(r.n, cid, e) } }} onClick={(e) => {
                if (!cid || e.shiftKey || e.metaKey || e.ctrlKey) return // a selection gesture: the row's
                e.stopPropagation()
                void passes(s, (m) => m.playLapPass(s, r.n, cid))
              }} class={r.muted[k] ? 'muted' : r.heat[k] ? `heat${r.heat[k]! > 0 ? 'p' : 'n'}${Math.abs(r.heat[k]!)}` : undefined}><span>{/^▼\s*/.test(c) ? <><i>▼ </i>{c.replace(/^▼\s*/, '')}</> : c}</span></td>
            })] }))} />
          </Card> : null}
          {on('sectors') ? <Card id="sectors" title="SECTORS" about="Each sector's best, typical and spread over your clean laps, from your sector lines.">
            <Grid name="Sectors" class="stats-sectors" hover="sectors" by={id('sectors')} heads={SECTOR_COLUMNS} rows={st!.sectors!.map((r) => plain(r.cells))} />
          </Card> : null}
          {on('splits') ? <Card id="splits" title="SPLITS" about={`${st!.splits!.note} A row selects that lap.`}>
            <Grid name="Splits" class="stats-splits" hover="splits" rest by={id('splits')} heads={st!.splits!.columns} rows={st!.splits!.rows.map(lapRow)} />
          </Card> : null}
          {/* WEB-65: STINTS (statsStints.ts): one row per run on track; no row action (the desktop has none) */}
          {on('stints') ? <Card id="stints" title={st!.stints!.heading} about={<>Each run on track and how it went: a run ends where the recording holds unanalysed time (a pit stop, a spin, laps a GPS dropout flagged). The last two columns say whether the
            lap time and your slowest-point speed moved together through the run. {st!.stints!.note}</>}>
            <Grid name="Stints" class="stats-stints" hover="stints" by={id('stints')} heads={STINT_COLUMNS} rows={st!.stints!.rows.map((r) => plain(r.cells))} />
          </Card> : null}
          {/* WEB-65: MOMENTS (statsMoments.ts): a row selects its lap (and moves to the corner of the corner moment) */}
          {on('moments') ? <Card id="moments" title="MOMENTS" hover="momentsHead" about={st!.moments!.note}>
            <Grid name="Moments" class="stats-moments" hover="momentsTable" by={id('moments')} heads={['Moment', 'Where']} rows={st!.moments!.rows.map((r) => ({ key: r.label, onClick: () => jump(r.lapN, r.cid), cells: [r.label.startsWith('Best') ? goodMoment(r.value, good, r.label === 'Best lap') : r.value],
              head: <Go off={r.lapN === null} onClick={() => jump(r.lapN, r.cid)} says={`${r.label}: select lap ${r.lapN ?? ''}${r.cid !== null ? `, show C${r.cid}` : ''}`}>{r.label}</Go> }))} />
            {st!.moments!.caveat.map((c) => <p class="sc-note" key={c}>{c}</p>)}
          </Card> : null}
          {/* WEB-65: IDEAL LAP (statsIdeal.ts): the two target tiles, the sample, the decomposition; a row shows its corner */}
          {on('ideal') ? <Card id="ideal" title="IDEAL LAP" about={`${st!.idealLap!.sample} ${st!.idealLap!.note}`}>
            <Tiles name="Ideal lap" by={id('ideal')} of={st!.idealLap!.tiles} soft={st!.idealLap!.muted} />
            {st!.idealLap!.rows.length ? <Grid name="Ideal lap segments" class="stats-ideal" hover="ideal" by={id('ideal')} heads={IDEAL_COLUMNS} rows={st!.idealLap!.rows.map((r) => ({ key: r.cells[0]!, onClick: () => { if (r.ring !== null) go(r.ring) },
              cells: r.cells.slice(1), head: <Go off={r.ring === null} onClick={() => { if (r.ring !== null) go(r.ring) }} says={`${r.cells[0]}: show C${r.ring ?? ''} on lap ${target ?? ''}`}>{r.cells[0]}</Go> }))} /> : null}
          </Card> : null}
          {on('perlap') ? <Card id="perlap" title={`Per lap · ${unit}`} about="Every valid lap: top, average and lowest speed, the peak lateral and braking g, and the seconds on the brakes and coasting. ★ is your best lap, ⚠ a lap with a GPS dropout or off the line. A row selects that lap.">
            <Grid name="Per lap" class="stats-perlap" hover="perlap" by={id('perlap')} heads={LAP_COLUMNS} rows={st!.perLap!.map(lapRow)} />
          </Card> : null}
        </div>
        {on('session') && st?.report?.v && st.tiles && st.pace ? <CopySummary s={s} raw={raw} demo={demo} /> : null}
      </div>
  )
}
