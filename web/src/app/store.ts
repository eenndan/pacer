// The session view's one store (WEB-PLAN §3.6): a plain object with subscribers, so the
// map, chart, video and export packages can read and set it without a framework dependency;
// `useStore` is the Preact hook over it. The API is shared with WEB-15/16/17/18 — keep it.

import { useEffect, useState } from 'preact/hooks'
import type { ChapterFile, Lap, Session } from '../contracts'
import type { ChapterVideo } from '../demux/index'
import type { PbView } from '../store/pbs'

export interface AppState {
  session: Session | null
  files: ChapterFile[]
  selectedLapN: number | null // 1-based lap number, null = none
  scan: { done: number; total: number } | null
  error: string | null // one line
  /** Per chapter of the opened recording, from its moov: codec, size, fps (WEB-18). */
  video?: ChapterVideo[]
  /** Keys of the other recordings in the drop, not opened (WEB-7 opens the newest). */
  otherRecordings?: string[]
  /** The track's personal best against this session (WEB-20); null on an unnamed track. */
  pb?: PbView | null
  /** The synthetic demo (WEB-22): no files, no video, nothing kept. */
  demo?: boolean
}

let state: AppState = { session: null, files: [], selectedLapN: null, scan: null, error: null }
const subs = new Set<(s: AppState) => void>()

export const store: {
  get(): AppState
  set(patch: Partial<AppState>): void
  subscribe(fn: (s: AppState) => void): () => void
} = {
  get: () => state,
  set(patch) {
    state = { ...state, ...patch }
    for (const fn of [...subs]) fn(state)
  },
  subscribe(fn) {
    subs.add(fn)
    return () => void subs.delete(fn)
  },
}

/** Re-renders only when the selected value changes (Object.is). */
export function useStore<T>(select: (s: AppState) => T): T {
  const [value, setValue] = useState(() => select(state))
  useEffect(() => {
    const check = (s: AppState) => setValue(() => select(s))
    check(state) // the state may have moved between render and effect
    return store.subscribe(check)
    // Subscribed once: `select` is usually an inline arrow, and the first one is kept.
  }, [])
  return value
}

export function selectedLap(s: AppState): Lap | null {
  if (!s.session || s.selectedLapN === null) return null
  return s.session.laps.find((l) => l.n === s.selectedLapN) ?? null
}
