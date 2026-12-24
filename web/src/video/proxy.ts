// The page side of the proxy: starts proxy.worker.ts on the recording's chapters, the selected
// lap first, and hands each finished file back as an alternate source for VideoSync. The worker —
// and mediabunny with it — is fetched only when a proxy is needed.

import type { ChapterFile, Lap, Session } from '../contracts'
import { chapterAt } from './mediaClock'
import type { ProxyChapter, ProxyFromWorker, ProxySource, ProxyToWorker } from './proxy.protocol'

export type { ProxySource } from './proxy.protocol'

export interface ProxyProgress {
  phase: 'lap' | 'chapter'
  fraction: number // 0..1 of the current file
  etaS: number
}

export interface ProxyCallbacks {
  onSource(src: ProxySource, info: { reused: boolean; wallS: number; mediaS: number }): void
  onProgress(p: ProxyProgress): void
  onDone(encoder: string): void
  /** `quota`: the browser's storage ran out (the line is PROXY_QUOTA_LINE); finished proxies stay. */
  onError(line: string, quota?: boolean): void
}

export interface ProxyHandle {
  cancel(): void
}

/** One folder per recording: its chapters' names, sizes and mtimes, hashed (FNV-1a, 32 bit). */
export function proxyKey(files: ChapterFile[]): string {
  const s = files.map((f) => `${f.file.name}:${f.file.size}:${f.file.lastModified}`).join('|')
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  const base = (files[0]?.file.name ?? 'rec').replace(/\.[^.]*$/, '').replace(/[^\w-]/g, '_')
  return `${base}-${h.toString(16).padStart(8, '0')}`
}

/** True when the page asked for the proxy whatever the probe says (`?proxy=1`). */
export const proxyForced = (): boolean => new URLSearchParams(location.search).get('proxy') === '1'

export function startProxy(files: ChapterFile[], session: Session, lap: Lap | null, cb: ProxyCallbacks): ProxyHandle {
  const starts = session.raw.chapterMediaStartS
  const durs = session.raw.chapterDurationS
  const chapters: ProxyChapter[] = files.map((f, k) => ({
    file: f.file,
    mediaStartS: starts[k] ?? 0,
    durationS: durs[k] ?? Infinity,
  }))
  let lapSpan: Extract<ProxyToWorker, { type: 'make' }>['lap'] = null
  if (lap) {
    const pos = chapterAt({ starts, durations: durs }, lap.startMediaT)
    const ch = Math.min(pos.chapter, files.length - 1)
    // Clipped to the chapter the lap starts in: past the seam playback rolls on to the next source.
    lapSpan = { n: lap.n, chapter: ch, fromLocal: pos.localT, toLocal: lap.endMediaT - (starts[ch] ?? 0) }
  }
  const w = new Worker(new URL('../export/media.worker.ts', import.meta.url), { type: 'module', name: 'proxy' })
  let over = false
  const end = () => {
    over = true
    w.terminate()
  }
  w.onmessage = (ev: MessageEvent<ProxyFromWorker>) => {
    const m = ev.data
    if (over) return
    if (m.type === 'ready') cb.onSource(m.source, { reused: m.reused, wallS: m.wallS, mediaS: m.mediaS })
    else if (m.type === 'progress') cb.onProgress({ phase: m.phase, fraction: m.total ? m.done / m.total : 0, etaS: m.etaS })
    else if (m.type === 'done') { cb.onDone(m.encoder); end() }
    else if (m.type === 'error') { cb.onError(m.line, m.quota); end() }
    else if (m.type === 'cancelled') end()
  }
  w.onerror = (e) => {
    if (!over) cb.onError(`Proxy failed: ${e.message || 'worker error'}`)
    end()
  }
  const msg: ProxyToWorker = { type: 'make', key: proxyKey(files), chapters, lap: lapSpan }
  w.postMessage(msg)
  return {
    cancel() {
      if (over) return
      w.postMessage({ type: 'cancel' } satisfies ProxyToWorker)
      // The worker aborts its writable on cancel; give it a moment, then stop it regardless.
      setTimeout(end, 2000)
    },
  }
}
