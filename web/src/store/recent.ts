// The start screen's Recent list (WEB-20, journey step 7). A lazy chunk, loaded by main.ts after
// first paint into the space index.html reserved for it; plain DOM, no framework. One click
// reopens an entry through its stored handles — at most one permission prompt, asked inside the
// click — and, when the files are unchanged, the cached Session shows before they are re-read.

import './recent.css'
import type { ChapterFile } from '../contracts'
import { lapTime } from '../app/format'
import { mark } from '../perf'
import type { BootOptions } from './keep'
import { forget, hasHandles, listSessions, type SessionRecord } from './sessions'

type Open = (files: ChapterFile[], opts: BootOptions) => void

// Chromium's permission methods, not yet in TypeScript's DOM lib.
interface PermHandle extends FileSystemHandle {
  queryPermission?: (o: { mode: 'read' }) => Promise<PermissionState>
  requestPermission?: (o: { mode: 'read' }) => Promise<PermissionState>
}

class Unreachable extends Error {}

async function granted(h: FileSystemHandle): Promise<boolean> {
  const p = h as PermHandle
  if (!p.queryPermission) return true // no permission model: getFile() is the test
  if ((await p.queryPermission({ mode: 'read' })) === 'granted') return true
  return (await p.requestPermission?.({ mode: 'read' })) === 'granted'
}

/** The chapters' Files again, through the folder's handle or each file's. */
async function reacquire(rec: SessionRecord): Promise<ChapterFile[]> {
  const first = rec.chapters[0]?.name ?? 'the file'
  if (rec.dir && !(await granted(rec.dir))) {
    throw new Unreachable(`No permission to read the folder ${rec.dir.name} — drop ${first} again to reopen.`)
  }
  const out: ChapterFile[] = []
  for (const c of rec.chapters) {
    let handle: FileSystemFileHandle | undefined
    try {
      handle = rec.dir ? await rec.dir.getFileHandle(c.name) : c.handle
      if (!handle) throw new Error('no handle')
      if (!rec.dir && !(await granted(handle))) {
        throw new Unreachable(`No permission to read ${c.name} — drop it again to reopen.`)
      }
      out.push({ file: await handle.getFile(), name: c.name, handle })
    } catch (e) {
      if (e instanceof Unreachable) throw e
      throw new Unreachable(`Can't find ${c.name} — drop it again to reopen.`)
    }
  }
  return out
}

const dateOf = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

export async function mountRecent(box: HTMLElement, say: (line: string) => void, open: Open): Promise<void> {
  let list = await listSessions()
  let busy = false

  async function reopen(rec: SessionRecord): Promise<void> {
    if (busy) return
    mark('reopen')
    say('')
    if (!hasHandles(rec)) {
      say(`Choose ${rec.chapters[0]?.name ?? 'the file'} again to reopen — this browser keeps no link to it.`)
      document.getElementById('choose')!.click()   // while the press still counts: a phone has nothing to drop (WEB-123)
      return
    }
    busy = true
    try {
      const files = await reacquire(rec)
      const unchanged = files.every(
        (f, i) => f.file.size === rec.chapters[i]?.size && f.file.lastModified === rec.chapters[i]?.lastModified,
      )
      open(files, { dir: rec.dir, cachedId: unchanged && rec.cached ? rec.id : undefined })
    } catch (e) {
      say(e instanceof Unreachable ? e.message : `Couldn't reopen ${rec.name} — drop it again.`)
    } finally {
      busy = false
    }
  }

  function draw(): void {
    box.textContent = ''
    box.hidden = !list.length
    if (!list.length) {
      box.style.minHeight = ''
      return
    }
    box.append(el('h2', 'recent-h', 'Recent'))
    const ul = el('ul', 'recent-list')
    for (const rec of list) {
      const li = el('li', 'recent-row')
      const b = el('button', 'recent-open')
      b.type = 'button'
      b.dataset.id = rec.id
      b.append(
        el('span', 'r-name', rec.name),
        el('span', 'r-track', rec.track ?? 'Unknown track'),
        el('span', 'r-date', dateOf(rec.date)),
        el('span', 'r-laps', `${rec.lapCount} lap${rec.lapCount === 1 ? '' : 's'}`),
        el('span', 'r-best', rec.fastestS === null ? '—' : lapTime(rec.fastestS)),
      )
      b.title = `Reopen ${rec.name}`
      b.addEventListener('click', () => void reopen(rec))
      const x = el('button', 'recent-x', '×')
      x.type = 'button'
      x.setAttribute('aria-label', `Forget ${rec.name}`)
      x.title = 'Forget this session (the video files are not touched)'
      x.addEventListener('click', async () => {
        list = list.filter((r) => r.id !== rec.id)
        draw()
        await forget(rec.id).catch(() => {})
      })
      li.append(b, x)
      ul.append(li)
    }
    box.append(ul)
  }
  draw()
}
