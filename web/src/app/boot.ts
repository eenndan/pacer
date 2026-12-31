// The lazy entry of the session view (WEB-PLAN §3.1): the scan and what comes of it. What shows it is View.tsx, a chunk of its own asked for at once
// (SRV-38), so that the scan does not wait for it to come over the line. While the scan runs, the ack screen of
// index.html stays up (it is already painted and costs no script), driven by `store.scan`;
// when a session arrives — `onSessionReady`, called by the scan wiring (WEB-18), or at once
// under `?fixture` — Preact takes over #app and the fastest lap is selected.

import { render } from 'preact'
import type { ChapterFile, Session } from '../contracts'
import { hideAck, setProgress } from '../ack'
import { mark } from '../perf'
import { exporting } from '../exporting'
import type { ScanRequest, ScanWorkerMessage } from '../worker/scan.worker'
import { store } from './store'
import { watch, type Watch } from './away'
import { loadExport, loadMapLine, loadSectors, loadVideo } from './slotChunks'
import { holdNone, homeOf, listSessions, loadCached, refsOf, type SessionRecord, storedSectors, unmix } from '../store/sessions'
import { bind, filmless, setAway } from '../analysis/beside'
import { cachedFor, keep, type BootOptions } from '../store/keep'
import { claim, forget } from '../friends/awaited'
// The bundled worker's URL (an ES module, vite.config's worker.format): spawned below and
// prefetched on idle by later.ts through prefetchFirst().
import scanWorkerUrl from '../worker/scan.worker?worker&url'

let root: HTMLElement | null = null
let mounted = false
let unwatchScan: (() => void) | null = null

type View = typeof import('./View')
let view: View | null = null, coming: Promise<View> | null = null
const loadView = (): Promise<View> => (coming ??= import('./View').then((m) => (view = m), (e) => { coming = null; throw e }))
void loadView().catch(() => {})   // boot() asks again, and says so if that fails too
/** Once the view is there; at once where it is. In the order they were asked. */
const there = (fn: () => void): void => { if (view) fn(); else void loadView().then(fn).catch(console.error) }

/** Fetches the video and export chunks (idle prefetch from main.ts; again at session ready). */
export function prefetchPanels(): void {
  // After the view, whose style sheet theirs go by.
  there(() => {
    void loadVideo().catch(() => {})
    void loadExport().catch(() => {})
    void loadSectors().catch(() => {})
    void loadMapLine().catch(() => {})   // WEB-59: the map line's colouring (registers on load)
  })
  // WEB-98: the navigation and the hash routes, on load. WEB-100: index.html hid the drop screen for a social
  // address; without this chunk nobody else brings it back.
  void import('../social/nav').catch(() => {
    document.body.classList.remove('social')
    // WEB-173: only the navigation opens a lap file. Without it "Opening the lap…" (main.ts, whose own listener is before this one) would
    // stay for ever: said now of one that waits, and of each dropped after.
    ;(window.ondrop = () => {
      const line = "A part of this page didn't load — reload it.", msg = document.getElementById('msg')
      if (window.__laps) msg ? msg.textContent = line : say(line)
    })()
  })
}

function mount(): void {
  if (mounted || !root || !view) return
  mounted = true
  unwatchScan?.()
  root.textContent = '' // drop the static drop/ack markup; Preact owns #app from here
  view.show(root)
}

const opened = (session: Session): void => store.set({ session, selectedLapN: session.summary.fastestN, scan: null, error: null })
/** A session has arrived, and the view is there: show it and select the fastest lap. */
export function onSessionReady(session: Session): void {
  opened(session)
  hideAck()
  mount()   // it asks for its own panels; what else there is comes once the first page stands (`settled`)
  // Preact renders synchronously here; mark once that frame has actually been painted, so
  // the numbers include layout and the canvases' first draw.
  requestAnimationFrame(() =>
    setTimeout(() => {
      mark('first-lap')
      mark('scan-done')
    }),
  )
}

let worker: Worker | null = null
/** SRV-103: everything that was handed over with the open recording, and one file of each other in it: that is opened by it. */
/** SRV-100: put into the library without being opened (app/keepOthers.ts): opened from there while this page is, they begin on the first page as any new one. */
export const unopened = new Set<string>()
let chosen = false
let dropped: ChapterFile[] = [], another: ChapterFile[][] = []
/** A recording's first page (WEB-210). */
const debrief = () => import('./Debrief')
/** The first page is seen and has come in. What it lies over is built after that and not before (SRV-96): it is a fifth of a second's work for a slow phone, and the style sheets of its panels held back that page's first frame until they had come. */
const under = (): Promise<void> => new Promise((ok) => setTimeout(ok, 350))
/** What was opened is up: the line is free for what may come later (later.ts). */
const settled = (): void => { performance.mark('pacer:settled'); prefetchPanels() }
/** SRV-96: the best lap on the page that waits, as soon as it is read (firstBest.ts). */
const firstBest = () => import('./firstBest')

/** What a recording needs up to its first page, ahead of all else that is fetched for later (SRV-96): the sample and the panels had the line before it. */
export const prefetchFirst = (): Promise<unknown> => Promise.allSettled([...prefetchScan(), firstBest(), loadView(), debrief()])

/** Warms the HTTP cache with the scan worker and core.wasm, so a drop starts without a fetch. */
function prefetchScan(): Promise<unknown>[] {
  const all: Promise<unknown>[] = []
  for (const href of [new URL(scanWorkerUrl, document.baseURI).href, coreUrl()]) {
    if (document.querySelector(`link[rel=prefetch][href="${href}"]`)) continue
    const l = document.createElement('link')
    l.rel = 'prefetch'
    l.href = href
    all.push(new Promise((ok) => (l.onload = l.onerror = ok)))
    document.head.append(l)
  }
  return all
}

/** core.wasm sits beside index.html (public/), in dev, preview and the built site alike. In a build its address has its hash
 *  (sw-plugin.mjs): a tab left open over a deploy gets the core its own code was made for (WEB-158). */
declare const __CORE__: string
export const coreUrl = (): string => new URL(__CORE__, document.baseURI).href

/** SRV-103: who sees to it that a recording is read though the phone is locked meanwhile. */
let looked: Watch | null = null
const AWAY = 'The browser stopped reading the recording while this page was away. Choose it again, and leave the page open until its laps are there.'
const fail = (line: string): void => { store.set({ error: line, scan: null }); showView(); settled() }

function startScan(files: ChapterFile[], demo?: ArrayBuffer, want?: ChapterFile, before: Watch | null = null): void {
  worker?.terminate()
  looked?.end()
  const look = looked = files[0] ? watch(files[0].name, files.length - 1, () => { if (looked === look) startScan(files, demo, want, look) }, () => { if (looked === look) { worker?.terminate(); worker = null; fail(AWAY) } }, before) : null
  const w = new Worker(scanWorkerUrl, { type: 'module' })
  worker = w
  const since = Date.now()
  if (!navigator.serviceWorker?.controller) for (const f of [firstBest, debrief]) void f().catch(() => {})   // SRV-100: over the line its files come while the recording is read, not after; and with the worker's, not once that is there (SRV-96)
  if (import.meta.env.VITE_ONLINE && !demo) void import('../reviews/said').then((x) => x.askSaid()).catch(() => {})   // whether its first page needs room for what came of it
  w.onmessage = (e: MessageEvent<ScanWorkerMessage>) => {
    const m = e.data
    // A part or a recording that was refused while the page was away is left out, and the rest shown: that is no answer yet either.
    if ((m.type === 'error' || (m.type === 'session' && m.cutOff)) && worker === w && look?.failed()) return void w.terminate()
    look?.heard(m.type === 'progress' && m.done === m.total)
    if (m.type === 'progress') {
      store.set({ scan: { done: m.done, total: m.total } })
      return
    }
    turn = turn.then(async () => {
      let is = false
      if (m.type === 'best') {
        if (worker === w && !mounted && !await hadIt(m.key, m.chapters)) await firstBest().then((x) => x.show(m, files.length > m.chapters.length ? files[m.chapters[0]!]!.name : '')).catch((e) => console.warn('[best]', e))
        return
      }
      if (m.type === 'session' && worker === w) {
        is = await hadIt(m.session.key, m.chapters, m)
        if (!is && worker === w) {
          // It opens on its debrief: the page under that, a fifth of a second's work, is not shown for a moment first.
          await Promise.race([debrief().catch(() => {}), new Promise((ok) => setTimeout(ok, 3000))])
        }
      }
      await loadView()
      if (worker === w) take(m, is)
    }).catch(console.error)
  }
  /** One after the other: the g-meter is for a session that is there. */
  let turn: Promise<unknown> = Promise.resolve()
  // WEB-210: a recording this browser did not have opens on its debrief. Asked before it is kept. The demo does so from its button, not from an address.
  const hadIt = (key: string, of: number[], opens?: { began?: string }): Promise<boolean> => {
    const chapters = of.map((k) => files[k]!)
    return demo ? Promise.resolve(new URLSearchParams(location.search).has('demo')) : (opens?.began ? unmix(key, chapters, files) : Promise.resolve()).then(listSessions).then((all) => { const r = homeOf(all, key, refsOf(chapters)); const new_ = !!r && (opens ? unopened.delete(r.id) : unopened.has(r.id)); return !!r && !new_ && !(r.first! >= since) && !(chosen && files === dropped) })   // kept by another tab while this one read it: its page came in that one alone
        // SRV-100: kept with others and never looked at is as good as new
      .catch((e) => { console.warn('[sessions]', e); return true })
  }
  const take = (m: Exclude<ScanWorkerMessage, { type: 'progress' | 'best' }>, had: boolean): void => {
    if (m.type === 'late') {
      // WEB-36: the g-meter, after the session is shown: onto the SAME Session object (a new one
      // would rebuild the player and the views), then `late` bumped for the panels that read it.
      w.terminate()
      if (worker === w) worker = null
      const s = store.get().session
      if (!s || s.key !== m.key) return
      for (const [k, v] of Object.entries(m.patch)) {
        if (v === undefined) delete (s as unknown as Record<string, unknown>)[k]
        else (s as unknown as Record<string, unknown>)[k] = v
      }
      store.set({ late: (store.get().late ?? 0) + 1 })
      requestAnimationFrame(() => setTimeout(() => mark('g-late')))
      if (!demo && !s.videoOnly) keep(s, bootOpts)
      return
    }
    if (m.type !== 'session' || !m.more) {
      w.terminate()
      if (worker === w) worker = null
    }
    look?.end()
    if (m.type === 'session') {
      // Keep only the opened recording's files, in chapter order (the video plays these).
      const chapters = m.chapters.map((k) => files[k]!)
      if (files !== dropped) chosen = false
      dropped = files
      another = (m.others ?? []).map(([, of]) => of.map((k) => files[k]!))
      store.set({ files: chapters, video: m.video, otherRecordings: m.otherRecordings, aside: m.aside, others: m.others?.map(([name]) => name), /** A film beside another logger's laps is no use lost. */ left: m.session.raw.logger ? undefined : m.left, began: m.began, plain: m.plain?.map((k) => files[k]!) })
      if (had) onSessionReady(m.session); else opened(m.session)
      // SRV-41: a video that came with another logger's file is that file's film.
      const films = m.session.raw.logger ? files.filter((f) => !TABLE.test(f.name)) : []
      if (another.length) void import('./Newer').then((k) => k.lookBeside(files, m.others!.map(([name], i) => ({ name, chapters: another[i]! })), m.session)).catch(console.warn)
      if (films.length) void loadFilm().then((x) => x.bring(m.session, films)).catch(lostFilm)
      // WEB-288: one read for a friend's lap goes to it, and lands on no page of its own before.
      void Promise.all([debrief(), toFriend(m.session, !!demo)]).then(async ([d, friend]) => {
        d.place(m.session)
        if (friend !== true && !had && d.land(m.session)) await under()
        if (!had && store.get().session === m.session) onSessionReady(m.session)
        if (friend !== true && friend) friend()
      }).catch((e) => { console.warn('[debrief]', e); if (!had && !mounted && store.get().session === m.session) onSessionReady(m.session) }).finally(() => { if (m.more && worker === w && !demo && !m.session.videoOnly && store.get().session === m.session) keep(m.session, bootOpts, true); settled() })
      // WEB-54: lines this recording was given before (its Recent record): drawn, then timed.
      if (!demo && !m.session.videoOnly) restoreSectors(m.session, chapters)
      // WEB-20: the Recent list and the PB — never for the demo, which is nobody's session, nor
      // for a recording with nothing timed (WEB-41: video only).
      // WEB-36: with a late message coming, kept as soon as its first page stands (above), and once more when that has filled in Session.g: whoever left in the seconds between had nothing kept of it.
      if (!demo && !m.session.videoOnly && !m.more) keep(m.session, bootOpts)
      // SRV-103: the worker ended before that message: it is kept without the g-meter.
      if (!demo && !m.session.videoOnly && m.more) setTimeout(() => { if (worker === w && store.get().session === m.session) keep(m.session, bootOpts) }, 60_000)
    } else if (m.type === 'error') {
      fail(look?.away() && / Couldn't read that file /.test(m.line) ? AWAY : m.line)
    }
  }
  w.onerror = () => void turn.then(() => {
    // The laps are there already, and only the g-meter was still to come: kept as they are.
    const { session } = store.get()
    if (worker === w && session && !session.videoOnly && !demo) { worker = null; return keep(session, bootOpts) }
    if (worker === w && look?.failed()) return
    look?.end()
    if (worker === w) worker = null
    fail('Something went wrong loading the app — reload the page and try again.')
  })
  // Only File objects cross: a FileSystemFileHandle is not cloneable everywhere.
  const req: ScanRequest = {
    files: files.map(({ file, name, dir }) => ({ file, name, dir })),
    coreUrl: coreUrl(),
    demo,
    ...(want ? { want: files.indexOf(want) } : {}),
  }
  w.postMessage(req, demo ? [demo] : [])
}

function restoreSectors(s: Session, chapters: ChapterFile[]): void {
  void storedSectors(s, chapters).then((l) => l && loadSectors().then((m) => m.restore(s, l)))
    .catch((e) => console.warn('[sectors] not restored:', e))
}

function toFriend(s: Session, demo = false): ReturnType<typeof claim> {
  if (demo) forget()
  return claim(s).catch((e) => { console.warn('[friend]', e); return false })
}

/** Another logger's file, by its name (demux/logger.ts isLogger). */
const TABLE = /\.(vbo|csv|gpx)$/i
const loadFilm = () => import('./filmBeside')
const lostFilm = (e: unknown): void => { console.error(e); store.set({ error: "The video didn't load beside the laps — reload the page and add it again." }) }
/** What was changed on the open recording, kept as an opening keeps it. */
export const keepNow = (s: Session): void => keep(s, bootOpts)
/** SRV-100: the open recording, from what is kept of it now. */
export async function openAgain(rec: SessionRecord): Promise<void> {
  const { files } = store.get(), kept = files.length ? undefined : await loadCached(rec.id, true)
  await reboot(files, { ...bootOpts, cachedId: rec.id, without: kept && { kept, rec } })
}
/** SRV-100: its film was found again, elsewhere than where it was. */
export const keepFound = (s: Session): void => { bootOpts = {}; keep(s, bootOpts) }

let bootOpts: BootOptions = {}
let bootedOnce = false

/** Whether boot or bootDemo has run (main.ts: a drop after that replaces the session). */
export const booted = (): boolean => bootedOnce

/** One line in the view's error slot (WEB-41: a drop refused while an export runs). */
export function say(line: string): void {
  store.set({ error: line })
  if (!mounted) showView()
}

/** WEB-41: a drop on an open session — the old view torn down (its player revokes its URLs), the
 *  store cleared, the new recording scanned as a first drop would be. */
export async function reboot(files: ChapterFile[], opts = bootOpts, want?: ChapterFile): Promise<void> {
  // SRV-41: a video without telemetry of its own, dropped on laps that have none, is their film.
  const open = store.get().session
  if (open?.raw.logger && !open.raw.logger.film && files.length && !files.some((f) => TABLE.test(f.name)) && await loadFilm().then((m) => m.takes(open, files), () => false)) return
  worker?.terminate()
  worker = null
  looked?.end()
  if (root && mounted) render(null, root)
  mounted = false
  store.set({ session: null, selectedLapN: null, scan: null, error: null, video: undefined,
    otherRecordings: undefined, aside: undefined, others: undefined, beside: undefined, left: undefined, driver: undefined, began: undefined, unkept: undefined, older: undefined, stale: undefined, plain: undefined, pb: null, demo: false })
  there(mount) // the view's own scanning state: the ack markup is gone
  await boot(files, root!, opts, want)
}
/** SRV-100: all of the drop, into the library. */
export const keepDayNow = async (): Promise<string> => (await import('./Newer')).keepDay(bootOpts.dir)
/** SRV-103: the `k`-th of the store's `others` in place of the open one, which is then one of them. */
export function openOther(k: number): void {
  if (exporting()) return say('Export in progress: open the other recording when it is done.')
  chosen = true   // from the first page to the first page, though it may be known here
  void reboot(dropped, { ...bootOpts, cachedId: undefined }, another[k]?.[0])
}

export async function boot(files: ChapterFile[], el: HTMLElement, opts: BootOptions = {}, want?: ChapterFile): Promise<void> {
  root = el
  bootedOnce = true
  // SRV-100: without its files only until some are brought.
  bootOpts = opts = files.length ? { ...opts, without: undefined } : opts
  holdNone(opts.without?.rec ?? null)
  store.set({ files })
  const fixture = window.__fixtureSession
  if (fixture) {
    await loadView()
    onSessionReady(fixture)
    return
  }
  // A reopen from the Recent list whose files are unchanged: the stored Session, at once.
  let cached = await cachedFor(opts)
  // SRV-103: one kept while two karts' files were still one recording is read again.
  if (cached && !opts.without && (cached.session.raw.chapterNames?.length ?? 0) > 1 && (await import('../demux/seams')).wasMixed(cached.session.raw)) cached = undefined
  if (cached?.part && files.length && !opts.without) cached = undefined   // left before its g-meter was there
  if (cached) {
    await loadView()
    if (opts.without && !filmless(cached.session)) setAway(cached.session, true)
    store.set({ files: opts.without ? [] : bind(files, cached.session), video: cached.video, otherRecordings: cached.otherRecordings })
    onSessionReady(cached.session)
    void debrief().then((d) => d.place(cached.session)).catch(console.warn).finally(settled)   // SRV-59: opened again it was "My track"
    void toFriend(cached.session).then((friend) => { if (typeof friend === 'function') friend() })
    keep(cached.session, opts)
    return
  }
  // The ack's bar follows the scan until the view mounts.
  unwatchScan = store.subscribe((s) => {
    if (s.scan) setProgress(s.scan.done, s.scan.total)
  })
  startScan(files, undefined, want)
  await shown()
}
/** Without the view there is nothing to scan for: main.ts says so. */
const shown = (): Promise<unknown> => loadView().catch((e) => { looked?.end(); worker?.terminate(); worker = null; throw e })

/** The demo (WEB-22): its packed telemetry, fetched at the click, through the real scan worker. */
export async function bootDemo(el: HTMLElement, data: Promise<ArrayBuffer>): Promise<void> {
  root = el
  bootedOnce = true
  bootOpts = {}
  holdNone(null)
  store.set({ files: [], demo: true })
  startScan([], await data)
  await shown()
}

/** Shows the view without a session (its own scanning state, and any error line). */
export function showView(): void {
  there(() => { hideAck(); mount() })
}
