// The start screen's Recent list (WEB-20, journey step 7). A lazy chunk, loaded by main.ts after
// first paint into the space index.html reserved for it; plain DOM, no framework. One click
// reopens an entry through its stored handles — at most one permission prompt, asked inside the
// click — and, when the files are unchanged, the cached Session shows before they are re-read.

import { LANG } from '../kit/lang'
import './recent.css'
import type { ChapterFile } from '../contracts'
import { lapTime } from '../app/format'
import { mark } from '../perf'
import type { BootOptions } from './keep'
import { ownFilm } from './ownFilm'
import { MAX_RECENT, hasHandles, listSessions, loadCached, nameOf, trackAt, setCount, type SessionRecord, unsure } from './sessions'

type Open = (files: ChapterFile[], opts: BootOptions) => void

// Chromium's permission methods, not yet in TypeScript's DOM lib.
interface PermHandle extends FileSystemHandle {
  queryPermission?: (o: { mode: 'read' }) => Promise<PermissionState>
  requestPermission?: (o: { mode: 'read' }) => Promise<PermissionState>
}

class Unreachable extends Error {}

/** main.ts's way in, for the library (WEB-127): it is where a first recording of the page goes. */
export let opener: Open | null = null

async function granted(h: FileSystemHandle): Promise<boolean> {
  const p = h as PermHandle
  if (!p.queryPermission) return true // no permission model: getFile() is the test
  if ((await p.queryPermission({ mode: 'read' })) === 'granted') return true
  return (await p.requestPermission?.({ mode: 'read' })) === 'granted'
}

/** A copy of a file by the name and the date of the one that was read: the recording is known by them. The bytes are not touched. */
export const asRead = (file: File, c: { name: string; lastModified: number }): ChapterFile => ({ name: c.name, file: new File([file], c.name, { type: file.type, lastModified: c.lastModified }) })
/** The chapters' Files again, through the folder's handle or each file's. */
export async function reacquire(rec: SessionRecord): Promise<ChapterFile[]> {
  const own = hasHandles(rec) ? null : await ownFilm(rec.chapters).catch(() => null)   // SRV-100: the driver had it kept here
  if (own) return own
  const first = rec.chapters[0]?.name ?? 'the file'
  if (rec.dir && !(await granted(rec.dir))) {
    throw new Unreachable(`No permission to read the folder ${rec.dir.name} — drop ${first} again to reopen.`)
  }
  const out: ChapterFile[] = []
  for (const c of rec.chapters) {
    let handle: FileSystemFileHandle | undefined
    try {
      // A film put beside a log came from anywhere.
      const own = !rec.dir || (c !== rec.chapters[0] && !!rec.film && !!c.handle)
      handle = own ? c.handle : await rec.dir!.getFileHandle(c.name)
      if (!handle) throw new Error('no handle')
      if (own && !(await granted(handle))) {
        throw new Unreachable(`No permission to read ${c.name} — drop it again to reopen.`)
      }
      const file = await handle.getFile()
      out.push(c.fileDate === file.lastModified && c.size === file.size ? { ...asRead(file, c), handle, fileDate: c.fileDate } : { file, name: c.name, handle })
    } catch (e) {
      if (rec.film && out.length) break   // the laps are in the log: they open without it
      if (e instanceof Unreachable) throw e
      throw new Unreachable(`Can't find ${c.name} — drop it again to reopen.`)
    }
  }
  return out
}

const dateOf = (ms: number) =>
  new Date(ms).toLocaleDateString(LANG, { day: 'numeric', month: 'short', year: 'numeric' })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

let busy = false
/** At the click on a recording kept here, in the list or in the library: its files again, handed to `open`. */
export async function reopen(rec: SessionRecord, say: (line: string) => void, open: Open): Promise<void> {
  if (busy) return
  mark('reopen')
  say('')
  // SRV-100: its laps are kept here, whatever became of its files: a phone, which never keeps a link to one, asked for the film before it showed any of them.
  const without = async (): Promise<boolean> => {
    const kept = rec.cached ? await loadCached(rec.id, true) : undefined, parts = kept?.session.raw
    if (!kept || ((parts!.chapterNames?.length ?? 0) > 1 && (await import('../demux/seams')).wasMixed(parts!))) return false
    open([], { dir: rec.dir, without: { kept, rec } })
    return true
  }
  busy = true
  try {
    if (!hasHandles(rec)) {
      // SRV-100: the driver had the film kept here.
      const own = await ownFilm(rec.chapters).catch(() => null)
      if (own) return open(own, { cachedId: rec.cached ? rec.id : undefined })
      if (await without()) return
      const n = rec.chapters.length   // one chapter of three opens as another recording (WEB-233)
      say(`Only its times are kept here, not its laps. Choose ${n > 1 ? `all ${n} files, ${rec.chapters.map((c) => c.name).join(', ')},` : rec.chapters[0]?.name ?? 'the file'} to read them again.`)
      document.getElementById('choose')!.click()   // while the press still counts: a phone has nothing to drop (WEB-123)
      return
    }
    const files = await reacquire(rec)
    const unchanged = files.every(
      (f, i) => f.file.size === rec.chapters[i]?.size && f.file.lastModified === rec.chapters[i]?.lastModified,
    )
    open(files, { dir: rec.dir, cachedId: unchanged && rec.cached ? rec.id : undefined })
  } catch (e) {
    if (await without().catch(() => false)) return
    say(e instanceof Unreachable ? e.message : `Couldn't reopen ${nameOf(rec)} — drop it again.`)
  } finally {
    busy = false
  }
}

export async function mountRecent(box: HTMLElement, say: (line: string) => void, open: Open): Promise<void> {
  opener = open
  let list = await listSessions()

  function draw(): void {
    box.textContent = ''
    box.hidden = !list.length
    if (!list.length) {
      box.style.minHeight = ''
      return
    }
    // WEB-127: the way to all of them, in the heading's own line: the room index.html keeps does not change.
    const h = el('h2', 'recent-h', 'Recent'), all = el('a', 'recent-all', `Library (${list.length})`)
    all.href = '#/library'
    h.append(all)
    box.append(h)
    const ul = el('ul', 'recent-list')
    for (const rec of list.slice(0, MAX_RECENT)) {
      const name = nameOf(rec)
      const li = el('li', 'recent-row')
      const b = el('button', 'recent-open')
      b.type = 'button'
      b.dataset.id = rec.id
      const best = el('span', 'r-best', rec.fastestS === null ? '—' : lapTime(rec.fastestS))
      if (unsure(rec)) best.append(el('small', '', 'provisional'))
      b.append(
        el('span', 'r-name', name),
        el('span', 'r-track', trackAt(rec) ?? 'My track'),
        el('span', 'r-date', dateOf(rec.wall || rec.lib?.wall || rec.date)),
        el('span', 'r-laps', `${rec.lapCount} lap${rec.lapCount === 1 ? '' : 's'}`),
        best,
      )
      b.title = `Reopen ${name}`
      b.addEventListener('click', () => void reopen(rec, say, open))
      const x = el('button', 'recent-x', '×')
      x.type = 'button'
      x.setAttribute('aria-label', `Forget ${name}`)
      x.title = 'Forget this session (the video files are not touched)'
      x.addEventListener('click', async () => {
        list = list.filter((r) => r.id !== rec.id)
        draw()
        // With it go the marks and the session record, typed by hand: it can be taken back, as in the library (WEB-261).
        const [{ remove, putBack }, { toast }] = await Promise.all([import('../social/libraryWork'), import('../kit/toast')])
        const again = async () => { list = await listSessions(); setCount(list.length); if (box.isConnected) draw() }
        await remove(rec).then((r) => toast(`Removed ${name}. Its video files are untouched`, { ms: 10000, action: { label: 'Undo', run: () => void putBack(r).catch(() => toast(`${name} couldn't be put back: open its files again`, { bad: true })).then(again) } }), () => toast(`${name} couldn't be removed`, { bad: true }))
        await again()
      })
      li.append(b, x)
      ul.append(li)
    }
    box.append(ul)
  }
  draw()
  // WEB-165: brought back, from behind another tab or out of the browser's history, it shows what is kept by now.
  const look = async () => {
    if (document.hidden || busy) return
    const now = await listSessions(), as = (l: SessionRecord[]) => l.map((r) => `${r.id} ${r.savedAt} ${nameOf(r)}`).join('\n')
    if (!box.isConnected || as(now) === as(list)) return
    const at = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#recent button')?.dataset.id
    list = now
    draw()
    if (at) box.querySelector<HTMLElement>(`[data-id="${CSS.escape(at)}"]`)?.focus()
  }
  document.addEventListener('visibilitychange', () => void look())
  addEventListener('pageshow', () => void look())
}
