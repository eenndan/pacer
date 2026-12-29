// WEB-208: everything that can be exported, in one dialog: what, in which look, shape and size, with the real picture beside the
// choices. One press on Export does it with what was chosen last. A chunk of its own, fetched when the Export button is on the page.
import { focusBack } from '../kit/back'
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { modal } from '../kit/modal'
import type { ChapterFile, Lap, Session } from '../contracts'
import { comparable } from '../analysis/compare'
import { label } from '../analysis/pass'
import { lapTime } from '../app/format'
import { looping, subject } from '../app/pass'
import { pickedRef, useStore } from '../app/store'
import { chaptersOf } from './chapters'
import { expectPair, pairExport, passPair, type Pair } from './compareOptions'
import { covers, filmAway, filmless } from '../analysis/beside'
import { costOf, filmFrom, footageS, roomLine, roomNow } from './estimate'
import { noGhost } from './extras'
import { startExport } from './index'
import { cancelJob, clearJob, failed, leftOf, startJob, useJob } from './job'
import { Preview, tileExtras, type Clock, type Scene } from './preview'
import { passOf, telemetryOf, type Pass } from './scopes'
import { startScope } from './scopesRun'
import { keep as keepFile, stemOf } from './saveTo'
import { EXTRAS, factsOf, isCopy, keep, kept, LOOKS, optionsOf, scopeOf, secondsOf, SHAPES, SIZES, WHATS, type About, type Choices, type DataKind, type Extra, type What } from './studio'
import { sweepTemp } from './tempFile'
import './exportDialog.css'

export interface OpenWith { what?: What; lap?: number; pass?: Pass; from?: HTMLElement | null }

const DATA: [DataKind, string, string][] = [['report', 'Session report', 'HTML page'], ['laps', 'Lap times', 'CSV'], ['channels', 'Channels', 'CSV, with GPS'], ['summary', 'Summary', 'Copy as text']]
const clock = (s: number): string => { const r = Math.max(0, Math.floor(s)); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` }

const Chip = ({ on, no, children, onClick, name }: { on: boolean; no?: string; children: ComponentChildren; onClick(): void; name?: string }) => (
  <button type="button" class="xp-chip" aria-pressed={on} disabled={!!no} title={no || undefined} data-chip={name} onClick={onClick}>{children}</button>
)
/** One of a few, side by side. */
function Seg<T extends string | number>({ label: name, of, at, set, no }: { label: string; of: readonly (readonly [T, ComponentChildren, string?])[]; at: T; set(v: T): void; no?: boolean }) {
  return (
    <div class="xp-seg" role="group" aria-label={name}>
      {of.map(([v, text, why]) => <button key={v} type="button" aria-pressed={v === at} disabled={no || !!why} title={why || undefined} data-seg={`${name} ${v}`} onClick={() => set(v)}>{text}</button>)}
    </div>
  )
}
const Row = ({ name, children }: { name: string; children: ComponentChildren }) => <section class="xp-row"><h3>{name}</h3>{children}</section>
/** A ref told of its element once, however often the row is drawn again, as soon as it has a size. */
const seen = new WeakSet<HTMLElement>()
const once = (f: (e: HTMLElement) => void) => (e: HTMLElement | null): void => { if (e && !seen.has(e)) { seen.add(e); new ResizeObserver((_, o) => { if (e.clientWidth) { o.disconnect(); f(e) } }).observe(e) } }
const Glyph = ({ w, h }: { w: number; h: number }) => <i class="xp-glyph" style={{ width: w, height: h }} aria-hidden="true" />

export function ExportDialog({ session: s, files, open, onClose }: { session: Session; files: ChapterFile[]; open: OpenWith; onClose(): void }) {
  const dlg = useRef<HTMLDialogElement>(null), canvas = useRef<HTMLCanvasElement>(null), view = useRef<Preview | null>(null), tiles = useRef<(HTMLCanvasElement | null)[]>([])
  const demo = useStore((x) => !!x.demo), video = useStore((x) => x.video), ref = useStore((x) => x.reference) ?? null
  const other = useStore((x) => (x.cross && x.reference?.pair) || null), refN = useStore(pickedRef)
  const laps = useMemo(() => { const all = s.laps.filter((l) => l.valid), has = filmless(s) ? all : all.filter((l) => covers(s, l)); return has.length ? has : all }, [s, s.raw]), best = laps.find((l) => l.n === s.summary.fastestN) ?? laps[0]!
  const now = useMemo(() => open.pass ?? (looping() ? subject() : null), [])   // SRV-100: of a corner looked at a while ago, and of another lap than the best, nobody wants a film: three of three nearly saved it
  const [c, setC] = useState<Choices>(() => ({ ...kept(), ...(open.what ? { what: open.what } : now && passOf(s, now) ? { what: 'pass' as const } : refN !== null || other ? { what: 'compare' as const } : {}), ...(filmless(s) ? { what: 'data' as const } : {}) }))
  const [lapN, setLapN] = useState(() => { const n = open.lap ?? now?.lapN ?? best.n; return laps.some((l) => l.n === n) ? n! : best.n })
  const keys = useMemo(() => [...(s.corners?.list.map((k) => k.n) ?? []), ...(s.stats?.sectorGuides?.d.length ? Array.from({ length: s.stats.sectorGuides.d.length + 1 }, (_, i) => -i - 1) : [])], [s])
  const [key, setKey] = useState(() => now?.key ?? keys[0] ?? 0)
  const [png, setPng] = useState(false)
  const [picked, setB] = useState(refN)
  // against the lap picked, else the best one, else the next best
  const bN = picked !== null && picked !== lapN ? picked : best.n !== lapN ? best.n : [...laps].sort((a, b) => Number(b.clean) - Number(a.clean) || a.timeS - b.timeS).find((l) => l.n !== lapN)?.n ?? lapN
  const [whole, setWhole] = useState(false)
  const [time, setTime] = useState<Clock>({ at: 0, length: 0, playing: false })
  const [text, setText] = useState('')
  const [said, setSaid] = useState('')
  const [room, setRoom] = useState<number | null>(window.showSaveFilePicker ? null : Infinity)
  const job = useJob()

  const set = (p: Partial<Choices>): void => { clearJob(); setSaid(''); setC((x) => { const n = { ...x, ...p }; if (!filmless(s)) keep(n); return n }) }
  const pick = (f: () => void): void => { clearJob(); setSaid(''); f() }

  useEffect(() => {
    const d = dlg.current!, back = open.from ?? document.activeElement as HTMLElement | null
    for (const v of document.querySelectorAll('video')) if (!d.contains(v)) v.pause()
    modal(d)
    view.current = new Preview(canvas.current!, setTime)
    if (!window.showSaveFilePicker) void sweepTemp().then(roomNow).then(setRoom, () => {})
    return () => { view.current?.close(); view.current = null; focusBack(back, d, {}) }
  }, [])

  const lap: Lap = laps.find((l) => l.n === lapN) ?? best
  const pass: Pass | null = c.what === 'pass' && key && passOf(s, { lapN: lap.n, key }) ? { lapN: lap.n, key } : null
  const about: About = useMemo(() => ({ session: s, demo, ref, video, source: files.reduce((n, f) => n + f.file.size, 0) }), [s, demo, ref, video, files])
  const film = c.what === 'lap' || c.what === 'pass' || c.what === 'laps' || c.what === 'session', still = c.what === 'picture', looks = film || still
  const frames = png && film && c.what !== 'laps' && c.look !== 'none'
  const opts = useMemo(() => optionsOf(c, about, frames), [c, about, frames])

  // the comparison's pair
  const at = useStore((x) => (x.at?.a === lap.n && x.at.b === bN && !x.cross ? x.at : null)), atPass = passPair(s, at)
  const b = other ? other.n : bN, paired = other ? lap.valid : comparable(s, lap.n, b)
  const config = { layout: c.layout, short: c.short, quality: c.quality }
  const pair: Pair | null = c.what === 'compare' && paired ? { session: s, files, a: lap.n, b, pass: atPass && !whole ? atPass : null, other } : null

  // the picture
  const what = c.what === 'session' ? null : c.what === 'pass' ? pass : lap
  useEffect(() => {
    if (!looks || (c.what === 'pass' && !pass)) return
    const t = telemetryOf(s, what, { ...opts, extras: opts.extrasOf!(what) }), from = t.cut?.from ?? t.lap.startMediaT, to = t.cut?.to ?? t.lap.endMediaT
    view.current?.show({ kind: 'lap', job: t, from, to, chapters: chaptersOf(s, files, from, to), frame: opts.frame, alone: frames }, c.what === 'session' && best ? (best.startMediaT + 5 - filmFrom(s)) / (footageS(s) - filmFrom(s)) : c.what === 'pass' ? 0.6 : undefined)
    view.current?.setTiles(LOOKS.slice(0, 3).flatMap(([l], i) => (tiles.current[i] ? [[tiles.current[i]!, tileExtras(t.extras, l, s.corners?.list)] as [HTMLCanvasElement, ReturnType<typeof tileExtras>]] : [])))
  }, [looks, opts, what && 'key' in what ? `${what.lapN} ${what.key}` : what?.n, c.what])
  const pairKey = pair && [pair.a, pair.b, pair.pass ? 1 : 0, c.layout].join(' ')
  useEffect(() => {
    if (!pair) return
    let live = true
    void Promise.all([import('./comparePlan'), import('./compareOverlay')]).then(([P, O]) => {
      if (!live) return
      const { job: j } = pairExport(pair, config, video), fps = P.compareFps(video?.[0]?.fps || 30)
      const plan = j.pass ? P.passPlan(j.session, j.a, j.b, j.pass, fps) : P.comparePlan(j.session, j.a, j.b, fps, j.other)
      const scene: Scene = { kind: 'pair', plan, config, chapters: [j.chapters, j.other?.chapters ?? j.chapters], geo: P.compareGeometry, painter: O.comparePainter }
      view.current?.show(scene)
    }).catch(failed)
    return () => { live = false }
  }, [pairKey])
  useEffect(() => {
    if (c.what !== 'data') return
    view.current?.pause()
    let live = true
    void (async () => {
      const [R, L, H] = await Promise.all([import('../analysis/report'), import('../analysis/lapsCsv'), import('../analysis/channelsCsv')])
      const i = R.reportInput(s, demo)
      const t = c.data === 'laps' ? L.lapsCsv(s, i) : c.data === 'channels' ? H.channelsCsv(s, demo, lap.n) : i && R.summaryText(i)
      if (live) setText((t ?? 'Nothing to show for this recording.').slice(0, 6000))
    })().catch(() => live && setText('Nothing to show for this recording.'))
    return () => { live = false }
  }, [c.what, c.data, lap.n])

  // what it comes to
  let facts: string[] = [], bytes = 0
  if (film && (c.what !== 'pass' || pass)) {
    const secs = secondsOf(c, s, lap, pass)
    ;[facts, bytes] = factsOf(c, about, secs, costOf(s, secs, demo ? null : about.source, { asked: opts.asked!, makeS: 0 })[1], frames)
    if (c.what === 'laps') facts = [`${laps.length} files`, ...facts]
  } else if (pair) {
    const [l, n] = expectPair(pair, config, video, demo), m = /^(\d+ × \d+).*?\. (.+) of video: (about|at most) (.+), about (.+) to make/.exec(l)
    facts = m ? [m[2]!, m[1]!, `${m[3]} ${m[4]}`, `about ${m[5]}`] : [l]
    bytes = n
  } else if (still) facts = ['PNG', time.length ? `at ${clock(time.at)}` : '']
  const full = film || pair ? roomLine(bytes, room, 'pick a smaller size') : ''

  const running = job.kind === 'running', wrong = c.what === 'pass' && !pass ? 'This lap has no timed pass there' : c.what === 'compare' && !pair ? 'Pick two different laps' : ''
  const file = files[0]?.name ?? s.name
  const go = (): void => {
    if (running || wrong) return
    clearJob()
    view.current?.pause()
    if (film) startJob(c.what === 'session' ? 'Whole recording' : c.what === 'laps' ? 'All laps' : pass ? `${label(pass.key)}, lap ${lap.n}` : `Lap ${lap.n}`, (tell, say) => startScope(s, files, scopeOf(c.what), lap, pass, opts, tell, say))
    else if (pair) {
      const p = pairExport(pair, config, video)
      startJob(`Lap ${pair.a} vs ${pair.b}`, (tell) => startExport({ files, session: s, lap, mode: 'compare', pair: p, ref, onProgress: tell }))
    } else if (still) void picture()
    else void data()
  }
  const picture = async (): Promise<void> => {
    const name = `${stemOf(file)}_lap${lap.n}_${clock(time.at).replace(':', '.')}.png`
    try {
      const to = await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'pictures', types: [{ description: 'PNG picture', accept: { 'image/png': ['.png'] } }] }) ?? null
      await keepFile(view.current!.still(), name, to)
      setSaid('Saved')
    } catch (e) { if ((e as Error).name !== 'AbortError') failed(e) }
  }
  const data = async (): Promise<void> => {
    const stem = demo ? 'pacer-synthetic-demo' : stemOf(s.raw.chapterNames?.[0] ?? s.name)
    try {
      if (c.data === 'summary') {
        const R = await import('../analysis/report'), i = R.reportInput(s, demo), t = i && R.summaryText(i)
        if (!t) throw new Error('There is no timed lap to sum up.')
        await navigator.clipboard.writeText(t)
        return setSaid('Copied')
      }
      const html = c.data === 'report', name = `${stem}${html ? '_report.html' : c.data === 'laps' ? '_laps.csv' : `_lap${lap.n}_channels.csv`}`
      const to = await window.showSaveFilePicker?.({ suggestedName: name, startIn: 'documents', types: [html ? { description: 'HTML files', accept: { 'text/html': ['.html'] } } : { description: 'CSV files', accept: { 'text/csv': ['.csv'] } }] }) ?? null
      const line = html ? await (await import('../analysis/reportPaint')).saveReport(s, demo, name, to)
        : c.data === 'laps' ? await (await import('../analysis/lapsCsv')).saveLapsCsv(s, demo, name, to) : await (await import('../analysis/channelsCsv')).saveChannelsCsv(s, demo, lap.n, name, to)
      setSaid(line.startsWith('export') && !line.startsWith('export failed') ? 'Saved' : line)
    } catch (e) { if ((e as Error).name !== 'AbortError') failed(e) }
  }
  const post = (clip: boolean) => (e: MouseEvent): void => {
    const from = open.from ?? e.currentTarget
    onClose()
    dispatchEvent(new CustomEvent('pacer:post', { cancelable: true, detail: { from, lap, clip } }))
  }

  // each row opens on what is chosen in it
  const inSight = (e: HTMLElement): void => { const c = e.querySelector<HTMLElement>('[aria-pressed=true]'); if (c) e.scrollLeft = c.offsetLeft - (e.clientWidth - c.offsetWidth) / 2 }
  const lapChips = (at: number, to: (n: number) => void, not?: number) => (
    <div class="xp-strip" ref={once(inSight)}>
      {laps.map((l) => <Chip key={l.n} on={l.n === at} no={l.n === not ? 'The other lap already' : ''} name={`lap ${l.n}`} onClick={() => pick(() => to(l.n))}><b>{l.n}</b> <span class="num">{lapTime(l.timeS)}</span>{l === best ? <span class="xp-best">Best</span> : !l.clean ? <span title="Not counted"> ⚠</span> : null}</Chip>)}
    </div>
  )
  const on = c.on[c.look], why = (e: Extra): string => (e === 'g' && !s.g ? 'No accelerometer data in this recording'
    : e === 'ghost' ? (c.what === 'pass' || c.what === 'session' ? 'Only over whole laps' : c.look === 'clean' ? 'Clean has no map' : noGhost(s, c.what === 'laps' ? null : lap, !!ref))
      : e === 'cards' ? (c.what === 'session' ? 'Only over one lap' : !s.corners?.list.length ? 'No corners were found' : pass && pass.key < 0 ? 'A sector has no corner card' : '')
        : e === 'bar' ? (c.what === 'pass' ? 'A corner shows its own time' : (c.what === 'lap' || still) && lap === best ? 'This is your best lap' : '') : '')
  const frac = running && job.p && job.p.total > 0 ? job.p.done / job.p.total : 0
  const canPng = 'showDirectoryPicker' in window, src = video?.[0]
  // the largest size the recording has pixels for; shown whole, a picture spans the frame with its long side
  const most = !src?.width || !src.height ? Infinity : looks && c.shape !== 'source' && c.fit === 'fit' ? Math.max(src.width, src.height) : Math.min(src.width, src.height)

  return (
    <dialog ref={dlg} class="xp" aria-labelledby="xp-h" onClose={onClose} onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { if (e.target === dlg.current) dlg.current!.close() }}>
      <div class="xp-in">
        <header class="xp-head"><h2 id="xp-h">Export</h2><button type="button" class="xp-x" aria-label="Close" onClick={() => dlg.current!.close()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button></header>
        <div class="xp-stage" data-kind={c.what === 'data' ? 'data' : 'film'}>
          <canvas ref={canvas} hidden={c.what === 'data'} role="img" aria-label="Preview of the export" onClick={() => view.current?.toggle()} />
          {c.what === 'data' && <pre tabIndex={0} aria-label="Preview of the file">{text}</pre>}
          {c.what !== 'data' && (
            <div class="xp-play">
              <button type="button" aria-label={time.playing ? 'Pause' : 'Play'} onClick={() => view.current?.toggle()}><svg viewBox="0 0 24 24" aria-hidden="true">{time.playing ? <path class="f" d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path class="f" d="M8 5l11 7-11 7z" />}</svg></button>
              <input type="range" aria-label="Preview position" aria-valuetext={`${time.at.toFixed(1)} of ${time.length.toFixed(1)} s`} min={0} max={time.length || 1} step={0.02} value={time.at} style={{ '--at': `${time.length ? (100 * time.at) / time.length : 0}%` }} onInput={(e) => { view.current?.pause(); view.current?.seek(Number(e.currentTarget.value)) }} />
              <span class="num">{clock(time.at)}</span>
            </div>
          )}
        </div>
        <div class="xp-side">
          <Row name="What">
            <div class="xp-wrap">{WHATS.map(([w, t]) => <Chip key={w} name={w} on={c.what === w} no={w !== 'data' && filmless(s) ? (filmAway(s) ? 'Its video is not here: choose the file on the recording' : 'No video in this recording') : w === 'pass' && !keys.length ? 'No corners were found' : w === 'compare' && !other && laps.length < 2 ? 'Needs two laps' : ''} onClick={() => set({ what: w })}>{t}</Chip>)}</div>
            {c.what === 'pass' && <div class="xp-strip" ref={once(inSight)}>{keys.map((k) => <Chip key={k} on={k === key} name={label(k)} onClick={() => pick(() => setKey(k))}>{label(k)}</Chip>)}</div>}
            {(c.what === 'lap' || c.what === 'pass' || still || (c.what === 'data' && c.data === 'channels')) && lapChips(lap.n, setLapN)}
            {c.what === 'compare' && <><div class="xp-ab"><span class="a">A</span>{lapChips(lap.n, setLapN, other ? undefined : bN)}</div>
              {other ? <div class="xp-ab"><span class="b">B</span><p>{ref?.label ?? `Lap ${b}`}</p></div> : <div class="xp-ab"><span class="b">B</span>{lapChips(bN, setB, lap.n)}</div>}</>}
            {c.what === 'data' && <div class="xp-list">{DATA.map(([d, t, k]) => <button key={d} type="button" aria-pressed={c.data === d} data-chip={d} onClick={() => set({ data: d })}><b>{t}</b><span>{k}</span></button>)}</div>}
          </Row>
          {looks && <Row name="Look">
            <div class="xp-looks">{LOOKS.slice(0, 3).map(([l, t], i) => <button key={l} type="button" aria-pressed={c.look === l} data-chip={l} onClick={() => set({ look: l })}><canvas ref={(e) => { tiles.current[i] = e }} width={384} height={216} aria-hidden="true" /><span>{t}</span></button>)}
              <button type="button" class="xp-none" aria-pressed={c.look === 'none'} data-chip="none" onClick={() => set({ look: 'none' })}><i aria-hidden="true" /><span>No overlay</span></button></div>
            {c.look !== 'none' && <div class="xp-wrap">{EXTRAS.map(([e, t]) => { const no = why(e); return <Chip key={e} name={e} on={!no && on.includes(e)} no={no} onClick={() => set({ on: { ...c.on, [c.look]: on.includes(e) ? on.filter((x) => x !== e) : [...on, e] } })}>{t}</Chip> })}</div>}
          </Row>}
          {looks && <Row name="Shape">
            <Seg label="Shape" at={c.shape} set={(shape) => set({ shape })} of={SHAPES.map(([v, t]) => [v, <><Glyph w={v === '9:16' ? 9 : v === '1:1' ? 14 : 20} h={v === '1:1' ? 14 : v === '9:16' ? 16 : 12} />{t}</>] as const)} />
            {c.shape !== 'source' && <Seg label="Picture" at={c.fit} set={(fit) => set({ fit })} of={[['crop', 'Crop to fill'], ['fit', 'Fit with bars']]} />}
          </Row>}
          {c.what === 'compare' && <Row name="Layout">
            <Seg label="Layout" at={c.layout} set={(layout) => set({ layout })} of={[['stack', <><Glyph w={18} h={14} />One above the other</>], ['side', <><Glyph w={18} h={14} />Side by side</>]]} />
            {atPass && <Seg label="Part" at={whole ? 1 : 0} set={(v) => pick(() => setWhole(!!v))} of={[[0, `Only ${label(atPass.key)}`], [1, 'Whole laps']]} />}
          </Row>}
          {(looks || c.what === 'compare') && !(film && isCopy(c)) && <Row name={c.what === 'compare' ? 'Size of each video' : 'Size'}>
            <Seg label="Size" at={c.short > most ? 99999 : c.short} set={(short) => set({ short })} of={SIZES.map(([v, t]) => [v, t, v < 9999 && v > most ? 'Larger than the recording' : ''] as const)} />
            {!still && !frames && <Seg label="Quality" at={c.quality} set={(quality) => set({ quality })} of={[['high', 'High quality'], ['standard', 'Smaller file']]} />}
          </Row>}
          {(c.what === 'lap' || c.what === 'laps') && <Row name="Before and after the lap"><Seg label="Lead" at={c.lead} set={(lead) => set({ lead })} of={[[0, 'None'], [5, '5 s'], [10, '10 s']]} /></Row>}
          {film && c.what !== 'laps' && c.look !== 'none' && <Row name="Contents"><Seg label="Contents" at={frames ? 1 : 0} set={(v) => pick(() => setPng(!!v))} of={[[0, 'Video'], [1, 'Overlay only, PNG frames', canPng ? '' : 'Needs Chrome or Edge']]} /></Row>}
          {still && <Row name="Made to post"><div class="xp-wrap"><button type="button" class="xp-chip" onClick={post(false)}>Lap card…</button><button type="button" class="xp-chip" onClick={post(true)}>Story clip…</button></div></Row>}
        </div>
        <footer class="xp-foot">
          {running ? (
            <div class="xp-run" role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 * frac)}>
              <div><b class="num">{job.p ? `${Math.round(100 * frac)}%` : 'Choose where to save'}</b><span>{job.p ? [job.name, job.p.of, leftOf(job.p)].filter(Boolean).join(' · ') : ''}</span></div>{job.p ? <small>Close this and look around: it goes on, as long as Pacer stays open.</small> : null}
              <i><i style={{ transform: `scaleX(${frac})` }} /></i>
            </div>
          ) : job.kind === 'error' ? <p class="xp-err" role="alert">{job.line}</p>
            : job.kind === 'saved' || said ? <p class="xp-ok" role="status">{said || (job as { line: string }).line}</p>
              : <p class="xp-facts num">{wrong || facts.filter(Boolean).join(' · ')}{full && <small>{full.trim()}</small>}</p>}
          {running ? <button type="button" class="xp-stop" onClick={cancelJob}>Cancel</button> : <button type="button" class="xp-go" data-export-go disabled={!!wrong} onClick={go}>{c.what === 'data' && c.data === 'summary' ? 'Copy' : 'Export'}</button>}
        </footer>
      </div>
    </dialog>
  )
}
