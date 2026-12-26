// The critical path (WEB-PLAN §3.1): the drop screen's behaviour. No framework here — the
// session view and everything heavy are lazy chunks, fetched on idle after first paint.

import type { ChapterFile, Session } from './contracts'
import { mark, markInteractive } from './perf'
import { hideAck, showAck } from './ack'
import type { BootOptions } from './store/keep'
import { LOST } from './demux/lost'
import { afterExport, exporting } from './exporting'
import demoUrl from './demo/demo.bin?url'

// Not yet in TypeScript's DOM lib (Chromium-only APIs).
interface HandleItem extends DataTransferItem {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>
}
declare global {
  interface Window {
    /** Set by `?fixture` before boot runs (src/fixtures/session.ts). */
    __fixtureSession?: Session
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>
    showOpenFilePicker?: (opts?: {
      multiple?: boolean
      types?: { description?: string; accept: Record<string, string[]> }[]
    }) => Promise<FileSystemFileHandle[]>
    /** WEB-116: lap files dropped before the navigation, which opens them (social/openFile.ts), was there. */
    __laps?: File[]
    /** `?perf` only: opens OPFS files as if picked, so a script can test the reopen (journey.mjs). */
    __pacerOpenOpfs?: (names: string[]) => Promise<void>
  }
}

// A browser whose text is set larger than usual (index.html looks): text wraps, and what holds it grows (WEB-278).
if (document.documentElement.dataset.big !== undefined) void import('./kit/bigText.css').catch(() => {})

const root = document.getElementById('app') as HTMLElement
const msg = document.getElementById('msg') as HTMLElement
msg.onclick = () => (msg.textContent = '')
addEventListener('hashchange', () => (msg.textContent = ''))
const input = document.getElementById('file') as HTMLInputElement
/** WEB-102: an opened recording is at #/analyse, so Back leads to Home and the laps still loading there stop. */
const toAnalysis = (): void => void (location.hash = '#/analyse')
const asked = new URLSearchParams(location.search)
/** The boot chunk: asked for in one place, so the import is written once. */
const theApp = () => import('./app/boot')
/** The last file seen that is no recording: the one to name when nothing else came (WEB-151). */
let other = ''
/** A GoPro's, or another logger's (WEB-285). */
const isMp4 = (name: string) => /\.(mp4|mov|m4v|vbo|csv|gpx)$/i.test(name) || !(other = ` (${name})`)
let busy = false

/** What a pick or drop gives: the files, and the folder's handle when one folder was chosen. */
type Collected = { files: ChapterFile[] } & BootOptions

// ---- collecting files ------------------------------------------------------------------

/** WEB-151: a file that cannot be had (deleted, the card pulled out) goes on by its name, for the scan to say so and
 *  open the others: no bytes, and a type no file has (demux/lost.ts). */
const lost = (name: string) => () => new File([], name, { type: LOST })

/** `dir`: the folder path the handle was found under ('' at the top of the pick or drop). */
async function fromHandle(h: FileSystemHandle, out: ChapterFile[], dir = ''): Promise<void> {
  if (h.kind === 'file') {
    if (!isMp4(h.name)) return
    const fh = h as FileSystemFileHandle
    out.push({ file: await fh.getFile().catch(lost(h.name)), name: h.name, handle: fh, dir })
  } else {
    const jobs: Promise<void>[] = []
    for await (const child of (h as FileSystemDirectoryHandle).values()) jobs.push(fromHandle(child, out, `${dir}/${h.name}`))
    await Promise.all(jobs)
  }
}

function readAllEntries(dir: FileSystemDirectoryEntry): Promise<FileSystemEntry[]> {
  const reader = dir.createReader()
  const all: FileSystemEntry[] = []
  return new Promise((resolve, reject) => {
    // readEntries returns at most ~100 per call; read until it returns none.
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(all)
        all.push(...batch)
        next()
      }, reject)
    next()
  })
}

async function fromEntry(e: FileSystemEntry, out: ChapterFile[]): Promise<void> {
  if (e.isFile) {
    if (!isMp4(e.name)) return
    const file = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej)).catch(lost(e.name))
    out.push({ file, name: e.name, dir: e.fullPath.slice(0, -e.name.length - 1) })
  } else if (e.isDirectory) {
    const kids = await readAllEntries(e as FileSystemDirectoryEntry)
    await Promise.all(kids.map((k) => fromEntry(k, out)))
  }
}

/** Every DataTransferItem accessor must be called synchronously inside the drop event. */
function collectDrop(dt: DataTransfer): Promise<Collected> {
  const out: ChapterFile[] = []
  // The plain list too, read now: a DataTransfer built by a page (no handles, no entries) has only it.
  const plain = fromFileList(dt.files)
  const items = [...dt.items].filter((i) => i.kind === 'file') as HandleItem[]
  if (items.length && items[0]?.getAsFileSystemHandle) {
    const hs = items.map((i) => i.getAsFileSystemHandle!().catch(() => null))
    return Promise.all(hs).then(async (handles) => {
      await Promise.all(handles.map((h) => (h ? fromHandle(h, out) : undefined)))
      if (!handles.some((h) => h)) return { files: plain }
      // One folder dropped: keep its handle, so a reopen asks one permission for every chapter.
      const only = handles.length === 1 ? handles[0] : null
      return { files: out, dir: only?.kind === 'directory' ? (only as FileSystemDirectoryHandle) : undefined }
    })
  }
  const entries = items.map((i) => i.webkitGetAsEntry())
  if (entries.some((e) => e)) {
    return Promise.all(entries.map((e) => (e ? fromEntry(e, out) : undefined))).then(() => ({ files: out }))
  }
  return Promise.resolve({ files: plain })
}

function fromFileList(list: FileList | null): ChapterFile[] {
  return [...(list ?? [])].filter((f) => isMp4(f.name)).map((file) => (
    { file, name: file.name, dir: (file.webkitRelativePath ?? '').slice(0, -file.name.length - 1) }
  ))
}

/** What was picked or dropped, in the order of the names, and what to say if that is nothing. */
async function gather(collect: Promise<Collected>): Promise<Collected & { none: string }> {
  const c = await collect.catch((): Collected => ({ files: [] }))
  c.files.sort((a, b) => a.name.localeCompare(b.name))
  const none = /\.[xd]r[kz]\)$/i.test(other) ? `AiM's own files can't be read here${other}: export the session as CSV in Race Studio, and open that.`
    : `No video in what you chose${other} — drop the GoPro video or its folder, or a .vbo, .csv or .gpx of another logger.`
  other = ''
  return { ...c, none }
}

// ---- the hand-off ----------------------------------------------------------------------

async function start(collect: Promise<Collected>): Promise<void> {
  if (busy) return
  busy = true
  msg.textContent = ''
  const { files, none, ...opts } = await gather(collect)
  if (!files.length) {
    busy = false
    msg.textContent = none
    return
  }
  showAck(
    files.map((f) => f.name),
    files.reduce((s, f) => s + f.file.size, 0),
  )
  // Mark once the acknowledgement has been painted, not merely scheduled.
  requestAnimationFrame(() => mark('ack'))
  toAnalysis()
  try {
    const { boot } = await theApp()
    await boot(files, root, opts)
  } catch (err) {
    console.error(err)
    hideAck()
    busy = false
    msg.textContent = 'Something went wrong loading the app — reload the page and try again.'
  }
}

// ---- wiring ----------------------------------------------------------------------------

// A drop anywhere on the window counts.
let depth = 0
addEventListener('dragenter', (e) => {
  e.preventDefault()
  if (++depth === 1 && e.dataTransfer?.types.includes('Files')) document.body.classList.add('over')
})
addEventListener('dragleave', () => {
  if (--depth <= 0) {
    depth = 0
    document.body.classList.remove('over')
  }
})
addEventListener('dragover', (e) => {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
})
let held: Promise<Collected> | null = null
/** A drop on an open session: the old view torn down, the new recording scanned. */
function reopenWith(collect: Promise<Collected>): Promise<void> {
  return theApp().then(async (m) => {
    if (!m.booted()) return // still loading the first: that one wins, as before
    const { files, none, ...opts } = await gather(collect)
    toAnalysis()
    if (!files.length) return m.say(none)
    mark('drop')
    await m.reboot(files, opts)
  })
}
/** What was picked or dropped. WEB-41: on an open session it opens the new recording, as "Open another" then a drop would — but never
 *  under a running export (it would lose the export): one line, and it opens when the export ends; a later one replaces it (WEB-69). */
function take(collect: Promise<Collected>): void {
  if (!busy) {
    mark('drop')
    return void start(collect)
  }
  if (exporting()) {
    held = collect
    afterExport(() => { if (held === collect) { held = null; void reopenWith(collect) } })
    void theApp().then((m) => m.say('Export in progress — the new recording opens when it finishes or you cancel.'))
    return
  }
  held = null
  void reopenWith(collect)
}
addEventListener('drop', (e) => {
  e.preventDefault()
  depth = 0
  document.body.classList.remove('over')
  if (!e.dataTransfer?.types.includes('Files')) return   // or a lap dragged inside the page (WEB-230)
  // Once the navigation is there it takes such a drop before this listener (social/openFile.ts).
  const { files } = e.dataTransfer, laps = [...files].filter(isLap)
  if (laps[0] && !fromFileList(files)[0]) {
    window.__laps = laps
    msg.textContent = 'Opening the lap…'
    return
  }
  take(collectDrop(e.dataTransfer))
})

// The file picker gives handles (kept for a one-click reopen, WEB-20) where it exists; the
// <input> elsewhere (Safari, Firefox), whose Files carry no handle.
/** A friend's lap, not a recording: social/dropped.ts opens it. */
const isLap = (f: { name: string }): boolean => /\.pacerlap$/i.test(f.name), lapsGo = (laps: File[]): void => void dispatchEvent(new CustomEvent('pacer:laps', { detail: laps }))
async function pick(): Promise<void> {
  if (!window.showOpenFilePicker) return input.click()
  let picked: FileSystemFileHandle[]
  try {
    picked = await window.showOpenFilePicker({
      multiple: true,
      types: [{ description: 'Video, or a log', accept: { 'video/mp4': ['.mp4', '.MP4'], 'video/quicktime': ['.mov', '.MOV'], 'video/x-m4v': ['.m4v'], 'text/csv': ['.csv', '.CSV'], 'text/plain': ['.vbo', '.VBO'], 'application/gpx+xml': ['.gpx', '.GPX'], 'application/octet-stream': ['.pacerlap'] } }],
    })
  } catch (e) {
    // Cancelled; anything else (a policy block, say) falls back to the plain input.
    if ((e as DOMException)?.name !== 'AbortError') input.click()
    return
  }
  if (picked.every(isLap)) return lapsGo(await Promise.all(picked.map((h) => h.getFile())))
  const out: ChapterFile[] = []
  take(Promise.all(picked.map((h) => fromHandle(h, out))).then(() => ({ files: out })))
}
document.getElementById('choose')!.addEventListener('click', () => void pick())
// "Add video" of the Create sheet (social/nav.ts), from any page and over an open recording too.
addEventListener('pacer:add', () => void pick())
input.addEventListener('change', () => {
  if (!input.files?.length) return
  const all = [...input.files], files = fromFileList(input.files)
  input.value = ''
  if (all.every(isLap)) return lapsGo(all)
  take(Promise.resolve({ files }))
})

const dirButton = document.getElementById('choose-dir') as HTMLButtonElement
if (window.showDirectoryPicker) {
  dirButton.addEventListener('click', async () => {
    let dir: FileSystemDirectoryHandle
    try {
      dir = await window.showDirectoryPicker!({ mode: 'read' })
    } catch {
      return // cancelled
    }
    mark('drop')
    const out: ChapterFile[] = []
    void start(fromHandle(dir, out).then(() => ({ files: out, dir })))
  })
}

// ---- the demo (WEB-22): a synthetic session through the real pipeline ---------------------
// Nothing of it is on the critical path: its ~50 KB (gz) of telemetry is fetched at the click (or
// prefetched on idle below), the scan worker and core.wasm are the ones a drop uses.

async function startDemo(): Promise<void> {
  if (busy) return
  busy = true
  mark('drop')
  msg.textContent = ''
  const data = fetch(demoUrl).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.arrayBuffer()
  })
  data.catch(() => {}) // surfaced through bootDemo
  showAck(['Synthetic demo'], 0)
  ;(document.getElementById('ack-size') as HTMLElement).textContent = 'generated, not filmed'
  requestAnimationFrame(() => mark('ack'))
  toAnalysis()
  try {
    const { bootDemo } = await theApp()
    await bootDemo(root, data)
  } catch (err) {
    console.error(err)
    hideAck()
    busy = false
    msg.textContent = "The demo didn't load — check the connection and try again."
  }
}
const demoButton = document.getElementById('demo') as HTMLButtonElement
demoButton.disabled = false
demoButton.removeAttribute('title')
demoButton.addEventListener('click', () => void startDemo())
if (asked.has('demo')) void startDemo()

// ---- the navigation and the pages (WEB-203): at once, asked for by nothing that waits for a frame ----------------
// They hung on an animation frame and then on idle time: a background tab has neither, and Home stayed empty in it.

// What Home and the other pages are made of, side by side with the navigation and not after it (WEB-228).
if (location.hash !== '#/analyse') void import('./social/SocialApp').then((m) => m.warm(document.body.dataset.page === 'home'), () => {})
void import('./social/nav').catch(() => {})   // boot.ts asks once more on idle, and says so if that fails too
/** After the first paint, or without one where none is coming. */
function painted(fn: () => void): void {
  let done = false
  const go = () => { if (!done) { done = true; fn() } }
  requestAnimationFrame(go)
  setTimeout(go, 300)
}

// ---- the Recent list (WEB-20): a lazy chunk, right after first paint ----------------------

const recentBox = document.getElementById('recent') as HTMLElement
let kept = 1
try {
  kept = Number(localStorage.getItem('pacer.recent') ?? 0)
} catch {
  /* storage unreadable: look anyway */
}
if (kept > 0) {
  painted(() =>
    setTimeout(() => {
      void import('./store/recent')
        .then((m) =>
          m.mountRecent(
            recentBox,
            (line) => (msg.textContent = line),
            (files, opts) => void start(Promise.resolve({ files, ...opts })),
          ),
        )
        .catch(() => (recentBox.hidden = true))
    }),
  )
}

if (asked.has('perf')) {
  // Inert unless a script calls it: OPFS handles stand in for picked ones (a picker can't be scripted).
  window.__pacerOpenOpfs = async (names) => {
    const dir = await navigator.storage.getDirectory()
    mark('drop')
    const out: ChapterFile[] = []
    await start(Promise.all(names.map((n) => dir.getFileHandle(n).then((h) => fromHandle(h, out)))).then(() => ({ files: out })))
  }
}

// ---- dev fixture: ?fixture boots the stub view on a synthetic session -------------------

if (asked.has('fixture')) {
  void import('./fixtures/session').then(async ({ makeFixtureSession }) => {
    const s = makeFixtureSession()
    window.__fixtureSession = s
    toAnalysis()
    const { boot } = await theApp()
    await boot([], root)
  })
}

/** The demo's telemetry is small (~50 KB gz): warm it with the rest on idle. */
function prefetchDemo(): void {
  const l = document.createElement('link')
  l.rel = 'prefetch'
  l.href = demoUrl
  document.head.append(l)
}

// ---- idle prefetch of the lazy chunks, after first paint ---------------------------------

const idle = (fn: () => void) =>
  'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 200)
// Over the pages it waits until their first pictures are there: on a slow line its 300 KB came before them (WEB-228).
painted(() =>
  setTimeout(() => idle(() => {
    // The video and export panels load as their own chunks (boot.prefetchPanels). The boot chunk warms the scan
    // worker and core.wasm; it is loaded already when a drop beat the idle callback.
    void theApp()
      .then((m) => {
        m.prefetchScan()
        m.prefetchPanels()
        prefetchDemo()
      })
      .catch(() => {})
  }), document.body.classList.contains('social') || document.body.classList.contains('home') ? 5000 : 0),
)

// ---- interactive, then the service worker (WEB-21) -------------------------------------

markInteractive()
// Registered on idle after first paint, so precaching never competes with the drop screen.
// Production only (the dev server's modules aren't the precached files), and only where a
// service worker may run: https, or a loopback host.
if (import.meta.env.PROD && 'serviceWorker' in navigator && (location.protocol === 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))) {
  painted(() => idle(() => void navigator.serviceWorker.register('./sw.js').catch(() => {})))
}
