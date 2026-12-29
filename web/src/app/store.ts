// The session view's one store (WEB-PLAN §3.6): a plain object with subscribers, so the
// map, chart, video and export packages can read and set it without a framework dependency;
// `useStore` is the Preact hook over it. The API is shared with WEB-15/16/17/18 — keep it.

import { useEffect, useState } from 'preact/hooks'
import type { ChapterFile, Lap, Session } from '../contracts'
import type { ChapterVideo } from '../demux/index'
import type { PbView } from '../store/pbs'

export interface AppState {
  session: Session | null
  /** SRV-35: with steadier times on, the same recording by them (analysis/steadyLaps.ts), to be looked at: what is posted, saved or exported is `session`'s. */
  view?: Session | null
  files: ChapterFile[]
  selectedLapN: number | null // 1-based lap number, null = none
  scan: { done: number; total: number } | null
  error: string | null // one line
  /** Per chapter of the opened recording, from its moov: codec, size, fps (WEB-18). */
  video?: ChapterVideo[]
  /** Keys of the other recordings in the drop, not opened (WEB-7 opens the newest). */
  otherRecordings?: string[]
  /** WEB-151: which recording of a drop opened, and what was set aside and why (worker/refusals.ts). Of this drop, so
   *  never kept with the Session. */
  aside?: string
  /** SRV-103: the recordings of that drop that can be opened as well, by their names; app/boot.ts openOther. */
  others?: string[]
  /** SRV-100: the drop's recordings, all of them (app/keepOthers.ts); and what of it was no use at all. */
  beside?: import('./keepOthers').Beside | undefined
  left?: string | undefined
  /** SRV-100: who drove the open recording, where that was somebody else. */
  driver?: string | undefined
  /** SRV-103: this browser had no room for the open recording's laps, or keeps nothing of it at all. */
  unkept?: 'laps' | 'all' | undefined
  /** SRV-100: what the rules of today would make of the open recording, which was kept before them; and the laps posted from it that it has no more (app/readAgain.ts). */
  older?: import('./readAgain').Older | undefined
  stale?: import('./readAgain').Stale | undefined
  /** SRV-103: when the open one began, where one of those has its name: ", started 14:03:10". */
  began?: string
  /** WEB-313: more videos without telemetry that came with this one, by names like its own: a helmet camera's parts, it may be. */
  plain?: ChapterFile[]
  /** The track's personal best against this session (WEB-20); null on an unnamed track. */
  pb?: PbView | null
  /** The synthetic demo (WEB-22): nothing kept. Its `files` are none, then its film (WEB-176, demo/film.ts). */
  demo?: boolean
  /** WEB-35: the lap that stands beside the selected one while a pass is compared (`at`), 1-based; null/absent = the fastest lap, which the Δ, the
   *  second trace and the ghost are against. Dropped with the session. */
  refLapN?: number | null
  /** WEB-155: the selected lap is compared with a lap of another recording (app/reference.tsx). */
  cross?: boolean
  /** WEB-155: that comparison is at one pass: what drives and names it (app/atPass.ts). */
  at?: import('./atPass').AtPass | null
  /** WEB-171: the reference loaded from another recording: its name, its lap through this recording's corners, and lap `n`'s gap
   *  to it `tIn` seconds in. Another object when it is laid over new laps. */
  reference?: { label: string; corners: { timeS: number; minSpeed: number }[] | null; gap(n: number, tIn: number): number | null; curves(n: number): import('../analysis/crossRef').RefCurves | null
    /** WEB-192: the lap of it in the second pane, for the comparison's video, while the two are compared. */
    pair?: import('../export/compareOptions').OtherPane | null } | null
  /** WEB-171: what the second video shows (ComparePane.tsx), for its own g-meter: `at` its sample, `marker` told of the next. */
  paneB?: { s: Session; n: number; at(): number | null; marker: { current: ((i: number | null) => void) | null } } | null
  /** SRV-103: the laps one leaves out of the corners' table (analysis/without.ts), for as long as the recording is open. */
  out?: { of: readonly Lap[]; n: readonly number[] } | undefined
  /** WEB-161: the lap table's rows in the order it is sorted in (LapPlus.tsx); absent = lap order. */
  lapOrder?: Lap[]
  /** WEB-36: bumped when the worker's late message has added Session.g (and, rarely, re-derived
   *  brake / coast / coaching) onto the shown Session, in place. */
  late?: number
  /** WEB-54: bumped when Session.sectorLines or its SECTORS / SPLITS tables change, in place. */
  sectorsRev?: number
  /** WEB-308: the track here that `s` was driven on, by its line, where the recording has no name for it. To be read, and no more: its start line stays a guess. */
  place?: { s: Session; name: string }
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
    // A new session drops the old one's reference (its lap numbers name other laps).
    if ('session' in patch && patch.session !== state.session) patch = { refLapN: null, lapOrder: undefined, view: null, out: undefined, ...patch }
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

/** A lap left out of the corners' table, or in it again. */
export const leaveOut = (n: number): void => { const was = leftOut(state), of = state.session!.laps; store.set({ out: { of, n: was.includes(n) ? was.filter((k) => k !== n) : [...was, n] } }) }
const NONE: readonly number[] = []
/** Those that are out now: none once the laps were cut anew, for their numbers are other laps then. */
export const leftOut = (s: AppState): readonly number[] => (s.out && s.out.of === s.session?.laps ? s.out.n : NONE)
/** The Session whose laps are on the page. */
export const shown = (s: AppState): Session | null => s.view ?? s.session

/** The lap table's rows, top to bottom, which ↑/↓ walk: the timed laps, or every lap found where none is. */
export function lapRows(s: AppState): Lap[] {
  const laps = shown(s)!.laps, ok = laps.filter((l) => l.valid)
  return s.lapOrder ?? (ok.length ? ok : laps)
}

export function selectedLap(s: AppState): Lap | null {
  return shown(s)?.laps.find((l) => l.n === s.selectedLapN) ?? null
}

/** WEB-35: the lap the selected lap's Δ, second trace and map ghost are against — the picked
 *  reference when it is still a valid lap, else the fastest. Null without a session or a best. */
export function refLapOf(s: AppState): number | null {
  const r = s.refLapN
  if (r != null && s.session?.laps.some((l) => l.n === r && l.valid)) return r
  return shown(s)?.summary.fastestN ?? null
}

/** WEB-35: a reference the user picked (the fastest lap included, when picked), else null. */
export function pickedRef(s: AppState): number | null {
  return s.refLapN != null && refLapOf(s) === s.refLapN ? s.refLapN : null
}

/** SRV-73: two laps of this recording are compared where all laps are, on Compare's own page: its answer, its films, the corner that costs the most first.
 *  The quicker one is the reference, so that the page says where the other loses. A lap against itself, or one that is not timed, is no pair; nor is one
 *  while other times than the measured are on the page. */
export function besideLap(n: number | null): void {
  const s = store.get(), [x, y] = [s.selectedLapN ?? s.session?.summary.fastestN, n].flatMap((k) => s.session?.laps.find((l) => l.n === k && l.valid) ?? []).sort((p, q) => p.timeS - q.timeS)
  if (!s.view && x && y && x !== y) location.hash = `#/compare/open-${x.n}/open-${y.n}`
}
/** What the track of a recording is called: by itself, or by the friend's file or the shared lap that names it (findPlace.ts). */
export const usePlace = (s: Session | null | undefined): string => { const at = useStore((x) => (x.place && x.place.s === s ? x.place.name : null)); return s?.track.name ?? at ?? 'My track' }
