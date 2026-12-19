// The critical path (WEB-PLAN §3.1): the drop screen's behaviour. No framework here — the
// session view and everything heavy are lazy chunks, fetched on idle after first paint.

import type { ChapterFile, Session } from './contracts'
import { mark } from './perf'
import { hideAck, showAck } from './ack'

// Not yet in TypeScript's DOM lib (Chromium-only APIs).
interface HandleItem extends DataTransferItem {
  getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>
}
declare global {
  interface Window {
    /** Set by `?fixture` before boot runs (src/fixtures/session.ts). */
    __fixtureSession?: Session
    showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>
  }
}

const root = document.getElementById('app') as HTMLElement
const msg = document.getElementById('msg') as HTMLElement
const input = document.getElementById('file') as HTMLInputElement
const isMp4 = (name: string) => /\.mp4$/i.test(name)
let busy = false

// ---- collecting files ------------------------------------------------------------------

async function fromHandle(h: FileSystemHandle, out: ChapterFile[]): Promise<void> {
  if (h.kind === 'file') {
    if (!isMp4(h.name)) return
    const fh = h as FileSystemFileHandle
    out.push({ file: await fh.getFile(), name: h.name, handle: fh })
  } else {
    const jobs: Promise<void>[] = []
    for await (const child of (h as FileSystemDirectoryHandle).values()) jobs.push(fromHandle(child, out))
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
    const file = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej))
    out.push({ file, name: e.name })
  } else if (e.isDirectory) {
    const kids = await readAllEntries(e as FileSystemDirectoryEntry)
    await Promise.all(kids.map((k) => fromEntry(k, out)))
  }
}

/** Every DataTransferItem accessor must be called synchronously inside the drop event. */
function collectDrop(dt: DataTransfer): Promise<ChapterFile[]> {
  const out: ChapterFile[] = []
  const items = [...dt.items].filter((i) => i.kind === 'file') as HandleItem[]
  if (items.length && items[0]?.getAsFileSystemHandle) {
    const hs = items.map((i) => i.getAsFileSystemHandle!())
    return Promise.all(hs).then(async (handles) => {
      await Promise.all(handles.map((h) => (h ? fromHandle(h, out) : undefined)))
      return out
    })
  }
  const entries = items.map((i) => i.webkitGetAsEntry())
  if (entries.some((e) => e)) {
    return Promise.all(entries.map((e) => (e ? fromEntry(e, out) : undefined))).then(() => out)
  }
  return Promise.resolve(fromFileList(dt.files))
}

function fromFileList(list: FileList | null): ChapterFile[] {
  return [...(list ?? [])].filter((f) => isMp4(f.name)).map((file) => ({ file, name: file.name }))
}

// ---- the hand-off ----------------------------------------------------------------------

async function start(collect: Promise<ChapterFile[]>): Promise<void> {
  if (busy) return
  busy = true
  msg.textContent = ''
  let files: ChapterFile[]
  try {
    files = await collect
  } catch {
    files = []
  }
  if (!files.length) {
    busy = false
    msg.textContent = 'No .MP4 file in what you chose — drop the GoPro video or its folder.'
    return
  }
  files.sort((a, b) => a.name.localeCompare(b.name))
  showAck(
    files.map((f) => f.name),
    files.reduce((s, f) => s + f.file.size, 0),
  )
  // Mark once the acknowledgement has been painted, not merely scheduled.
  requestAnimationFrame(() => mark('ack'))
  try {
    const { boot } = await import('./app/boot')
    await boot(files, root)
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
  if (++depth === 1) document.body.classList.add('over')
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
addEventListener('drop', (e) => {
  e.preventDefault()
  depth = 0
  document.body.classList.remove('over')
  if (!e.dataTransfer || busy) return
  mark('drop')
  void start(collectDrop(e.dataTransfer))
})

document.getElementById('choose')!.addEventListener('click', () => input.click())
input.addEventListener('change', () => {
  if (!input.files?.length) return
  mark('drop')
  const files = fromFileList(input.files)
  input.value = ''
  void start(Promise.resolve(files))
})

const dirButton = document.getElementById('choose-dir') as HTMLButtonElement
if (window.showDirectoryPicker) {
  dirButton.hidden = false
  dirButton.addEventListener('click', async () => {
    let dir: FileSystemDirectoryHandle
    try {
      dir = await window.showDirectoryPicker!({ mode: 'read' })
    } catch {
      return // cancelled
    }
    mark('drop')
    const out: ChapterFile[] = []
    void start(fromHandle(dir, out).then(() => out))
  })
}

// ---- dev fixture: ?fixture boots the stub view on a synthetic session -------------------

if (new URLSearchParams(location.search).has('fixture')) {
  void import('./fixtures/session').then(async ({ makeFixtureSession }) => {
    const s = makeFixtureSession()
    window.__fixtureSession = s
    const { boot } = await import('./app/boot')
    await boot([], root)
  })
}

// ---- idle prefetch of the lazy chunks, after first paint ---------------------------------

const idle = (fn: () => void) =>
  'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 200)
requestAnimationFrame(() =>
  idle(() => {
    // The video and export panels load as their own chunks (boot.prefetchPanels). The boot chunk warms the scan
    // worker and core.wasm; it is loaded already when a drop beat the idle callback.
    void import('./app/boot')
      .then((m) => {
        m.prefetchScan()
        m.prefetchPanels()
      })
      .catch(() => {})
  }),
)
