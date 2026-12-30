// WEB-161: the driver's own marks on the open recording: B, the editor, and where they are kept. A lazy chunk, fetched once
// the page is idle after the first frame (VideoPanel.tsx), or by the band (video/marksBand.ts) or the Marks page
// (Marks.tsx), which both draw what is here.
//
// They are kept in the recording's own record in IndexedDB (store/sessions.ts `marks`), changed there in one transaction by
// id, so that two tabs lose nothing of one another's. Never on the Session: what is shared or exported is made from that.

import { focusBack } from '../kit/back'
import { modal } from '../kit/modal'
import './marks.css'
import { anchor, cap, clockOf, COLOURS, extended, newMark, normMark, type OwnMark, typeColour, TYPES } from '../analysis/ownMarks'
import { change, getAll } from '../store/db'
import { homeOf, refsOf, sessionId, wholeOf, type SessionRecord } from '../store/sessions'
import { fmtClock } from '../video/qualityTip'
import type { PassSync } from './pass'
import { pickedRef, store } from './store'

type Sync = PassSync & { pause(): void }
const DEMO = 'demo', STATUS_MS = 6000

let id = ''                               // the open recording's record
let marks: OwnMark[] = []
let home = new Map<string, string>()      // a mark's record, where that is not `id`: the same card opened with other chapters
let ready: Promise<void> = Promise.resolve()
let there: Promise<void> | null = null   // the recording's record is written
let sync: Sync | null = null
let picked = '', said = '', timer = 0, box: HTMLElement | null = null
let undo: OwnMark | null = null
const subs = new Set<() => void>()
const tell = (): void => subs.forEach((f) => f())

export const now = () => ({ marks, picked, said, undo, drives: !!sync })
export function subscribe(f: () => void): () => void {
  subs.add(f)
  return () => void subs.delete(f)
}

async function load(own: string, key: string, files: { name: string; size: number; lastModified: number }[]): Promise<void> {
  const all = await getAll<SessionRecord>('sessions').catch(() => [])
  if (id !== own) return
  const same = (r: SessionRecord): boolean => r.key === key && r.chapters.some((c) => files.some((f) => f.name === c.name && f.size === c.size && f.lastModified === c.lastModified))
  const got = new Map(marks.map((m) => [m.id, m]))
  for (const r of all.filter((r) => r.id === own || same(r)).sort((a) => (a.id === own ? -1 : 1))) {
    for (const raw of r.marks ?? []) {
      const m = normMark(raw)
      if (!m || got.has(m.id)) continue
      got.set(m.id, m)
      if (r.id !== own) home.set(m.id, r.id)
    }
  }
  marks = [...got.values()]
  tell()
}
function opened(): void {
  const { session, files, demo } = store.get(), first = wholeOf(files)[0]?.file
  const next = !session ? '' : demo ? DEMO : first ? sessionId(session.key, first) : ''
  if (next === id) return
  id = next
  marks = []
  home = new Map()
  there = undo = null
  picked = said = ''
  ready = session && next && next !== DEMO ? load(next, session.key, refsOf(files)) : Promise.resolve()
  tell()
}
store.subscribe(opened)
globalThis.addEventListener?.('pacer-marks', () => { id = ''; opened() })   // a backup was restored
opened()

/** What was just done, over the foot of the picture and on the Marks page. */
export function say(text: string): void {
  said = text
  if (box) { box.textContent = text; box.style.opacity = text ? '1' : '0' }
  clearTimeout(timer)
  if (text) timer = window.setTimeout(() => say(''), STATUS_MS)
  tell()
}

/** WEB-177: a recording just opened has its record a moment later (`remember`), which would then have none of a mark made before it. */
async function recorded(own: string, key: string, files: SessionRecord['chapters']): Promise<void> {
  for (let k = 0; k < 50; k++) {
    const all = await getAll<SessionRecord>('sessions')
    if (all.some((r) => r.id === own) || homeOf(all, key, files)) return
    await new Promise((ok) => setTimeout(ok, 200))
  }
}

/** One mark put (or, with null, taken out), here and in its record; then said. `from`: as it stood before it was changed here: what another tab changed of it since stays (SRV-97.39). */
async function save(mid: string, m: OwnMark | null, text: string, from?: OwnMark): Promise<void> {
  const own = id
  await ready
  if (id !== own) return
  const without = (l: readonly OwnMark[]): OwnMark[] => l.filter((x) => x.id !== mid)
  marks = [...without(marks), ...(m ? [m] : [])]
  picked = m ? mid : ''
  tell()
  let lost = ''
  if (own !== DEMO) {
    const { session, files } = store.get()
    // One wait for all that is changed meanwhile, so that it is written in the order it was done.
    await (there ??= recorded(own, session!.key, refsOf(files))).then(() => change(['sessions'], [['sessions', null]], (all: SessionRecord[]) => {
      // WEB-172: one chapter opened alone has no record of its own beside the fuller recording's.
      const r = all.find((x) => x.id === (home.get(mid) ?? own)) ?? homeOf(all, session!.key, refsOf(files))
      if (!r) throw new Error('not kept')
      const there = from && r.marks?.find((x) => x.id === mid)
      if (m && there) m = { ...there, ...Object.fromEntries(Object.entries(m).filter(([k, v]) => v !== from[k as keyof OwnMark])) }
      return [{ store: 'sessions', put: { ...r, marks: [...without(r.marks ?? []), ...(m ? [m] : [])] } }]
    })).catch(() => { lost = ' — but this browser could not save that: it is gone when this page is closed' })
  }
  if (id === own) say(text + lost)
}

const at = (): number => sync!.aimT
export async function add(): Promise<void> {
  const { session } = store.get()
  if (!sync || !session) return
  sync.pause()
  const own = id, m = await ask(newMark(...anchor(clockOf(session), at())), 'Add a mark', at())
  if (m && id === own) await save(m.id, m, 'mark added')
}
export async function edit(m: OwnMark, t: number | null): Promise<void> {
  const own = id, to = await ask(m, 'Edit mark', t)
  if (to && id === own) await save(m.id, to, 'mark saved', m)
}
export async function extend(m: OwnMark): Promise<void> {
  const { session } = store.get()
  if (!sync || !session) return
  const [text, end] = extended(clockOf(session), m, at())
  if (end === null) say(text)
  else await save(m.id, { ...m, t_end: end }, text, m)
}
export async function remove(m: OwnMark): Promise<void> {
  undo = m
  await save(m.id, null, 'mark deleted')
}
export async function putBack(): Promise<void> {
  const m = undo
  undo = null
  if (m) await save(m.id, m, 'mark put back')
}

export function select(key: string): void {
  if (key === picked) return
  picked = key
  tell()
}
/** To a mark at `t`, in its words (`StudioWindow._jump_to_mark`), which the Marks page selects. */
export function goTo(t: number, words: string, key: string): void {
  if (!sync) return
  const st = store.get(), { session, selectedLapN: a, cross } = st, ref = pickedRef(st)
  let ended = ''
  if (a !== null && (cross || (ref !== null && ref !== a))) {
    // leave_compare_for_seek: inside lap A it is pane A's own seek; elsewhere the compare ends, on the
    // lap the mark is in where that is a valid one
    const lap = session?.laps.find((l) => l.valid && l.startMediaT <= t && t < l.endMediaT)
    if (!lap || lap.n !== a) {
      ended = 'compare ended; '
      if (lap) sync.lapN = lap.n // the pick shows the mark, not the lap's first frame
      store.set({ refLapN: null, cross: false, ...(lap ? { selectedLapN: lap.n } : {}) })
    }
  }
  sync.seek(t)
  picked = key
  say(ended + words)
}

/** `MarkDialog`: the mark as he left it, or null where he did not say OK. */
function ask(m: OwnMark, title: string, t: number | null): Promise<OwnMark | null> {
  if (document.querySelector('dialog[open]')) return Promise.resolve(null)
  const from = document.activeElement as HTMLElement | null, d = document.createElement('dialog')
  const options = (of: string[]): string => of.map((x) => `<option value="${x}">${cap(x)}</option>`).join('')
  d.className = 'mark-dialog'
  d.setAttribute('aria-labelledby', 'mark-h')
  d.innerHTML = `<form method="dialog"><h2 id="mark-h"></h2><p>At <b class="tnum"></b></p><label>Type<select name="type">${options(TYPES)}</select></label>` +
    `<label>Colour<span><i class="mark-dot"></i><select name="colour">${options(COLOURS)}</select></span></label>` +
    '<label class="full">Note<input name="note" autocomplete="off" placeholder="What happened here?" autofocus></label>' +
    '<div class="mark-acts"><button value="ok" class="primary">OK</button><button value="" type="button">Cancel</button></div></form>'
  const q = <E extends HTMLElement>(s: string): E => d.querySelector<E>(s)!
  const type = q<HTMLSelectElement>('[name=type]'), colour = q<HTMLSelectElement>('[name=colour]'), note = q<HTMLInputElement>('input'), dot = q('.mark-dot')
  q('h2').textContent = title
  q('b').textContent = whenText(m, t)
  type.value = m.type
  if (!COLOURS.includes(m.colour)) colour.add(new Option(cap(m.colour), m.colour))
  colour.value = m.colour
  note.value = m.note
  let was = m.type
  const paint = (): void => void (dot.dataset.c = colour.value)
  // a colour he chose stays; the last type's own goes with it
  type.onchange = () => { if (colour.value === typeColour(was)) colour.value = typeColour(type.value); was = type.value; paint() }
  colour.onchange = paint
  paint()
  d.addEventListener('keydown', (e) => e.stopPropagation())
  const cancel = (): void => d.close('')
  q('[type=button]').onclick = cancel
  addEventListener('hashchange', cancel) // Back, to another page: it is not that one's (WEB-177)
  document.body.append(d)
  modal(d)
  note.focus()
  return new Promise((ok) => d.addEventListener('close', () => {
    removeEventListener('hashchange', cancel)
    d.remove()
    focusBack(from, null, {})
    ok(d.returnValue === 'ok' ? { ...m, type: type.value, colour: colour.value, note: note.value.trim() } : null)
  }))
}
const whenText = (m: OwnMark, t: number | null): string => (t === null ? `in ${m.chapter}` : fmtClock(t) + (m.t_end === null ? '' : `–${fmtClock(t + m.t_end - m.t)}`))

/** The player is up: B, and what is said over it. Returns what takes them off. */
export function attach(to: Sync): () => void {
  const el = box = document.createElement('div')
  el.className = 'player-status mark-status'
  el.setAttribute('role', 'status')
  el.dataset.markStatus = ''
  document.querySelector('.slot-video .player')?.append(el)
  const key = (e: KeyboardEvent): void => {
    const on = e.target as HTMLElement | null
    if ((e.key !== 'b' && e.key !== 'B') || e.repeat || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey ||
      on?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(on?.tagName ?? '') || !document.querySelector('.slot-video .player')?.getClientRects().length) return
    e.preventDefault()
    void add()
  }
  addEventListener('keydown', key)
  sync = to
  tell()
  return () => {
    removeEventListener('keydown', key)
    el.remove()
    if (box === el) box = null
    if (sync === to) sync = null
    tell()
  }
}
