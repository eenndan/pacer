// The library (WEB-127; as posters by day since WEB-218): every recording opened in this browser, found again, named, opened, posted, compared
// or taken out. The Recent list on the drop screen is its newest few. Its words are the desktop's (studio/library_dialog.py) where both have one.

import { focusBack } from '../kit/back'
import { LANG } from '../kit/lang'
import { size } from './bytes'
import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useState } from 'preact/hooks'
import './library.css'
import { gap, lapTime } from '../app/format'
import { store } from '../app/store'
import { likeForLike, summaryLine, TAG_LABELS, TAGS } from '../analysis/diary'
import { bestOne, bothWays, oneWay } from '../analysis/pbChart'
import { Chip, Empty, Segmented, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { openSheet, SheetRow } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { canKeep, type SessionRecord, homeOf, nameOf, trackAt, refsOf, unsure, bests, MAX_CACHED } from '../store/sessions'
import { opener, reopen } from '../store/recent'
import { First } from './First'
import { More } from './grow'
import { afterExport } from '../exporting'
import { dropHandles } from './installed'
import { layouts } from './layouts'
import { Poster, artOf } from './LibraryCard'
import { type Files, type Kept, type Removed, TITLE_MAX, clear, drivenAt, figures, filesOf, finds, kept, known, look, pbOf, putAllBack, putBack, remove, removeAll, rename } from './libraryWork'
import { to } from './routes'
import { Failed, Heading, Later, day, plural, useAsync } from './ui'

/** Of the recordings on a track nobody named: a word of its own, for somebody may call a track just that. */
const UNKNOWN = '?', called = (t: string): string => (t === UNKNOWN ? 'My track' : t)
const FILES: Record<Files, [said: string, more: string]> = {
  here: ['Files here', 'The video files are where they were.'],
  ask: ['Files linked', 'The browser asks before it reads the files again.'],
  gone: ['Files not found', 'Moved, renamed, deleted, or on a drive that is not connected.'],
  changed: ['Files changed', 'Not the bytes that were read: opening it reads them anew.'],
  none: ['Files not linked', 'This browser keeps no link to a file.'],
}
const ORDERS = {
  newest: ['Newest first', (a: Kept, b: Kept) => drivenAt(b.rec) - drivenAt(a.rec)],
  opened: ['Last opened', (a: Kept, b: Kept) => b.rec.savedAt - a.rec.savedAt],
  best: ['Best lap', (a: Kept, b: Kept) => (a.rec.fastestS ?? Infinity) - (b.rec.fastestS ?? Infinity) || drivenAt(a.rec) - drivenAt(b.rec)],
  laps: ['Most laps', (a: Kept, b: Kept) => b.rec.lapCount - a.rec.lapCount],
  track: ['Track', (a: Kept, b: Kept) => trackOf(a.rec).localeCompare(trackOf(b.rec)) || drivenAt(b.rec) - drivenAt(a.rec)],
  name: ['Name', (a: Kept, b: Kept) => nameOf(a.rec).localeCompare(nameOf(b.rec), undefined, { numeric: true })],
} as const
type Order = keyof typeof ORDERS

const trackOf = (r: SessionRecord): string => trackAt(r) ?? UNKNOWN

// As it was left, for as long as the page is open: Back from a recording leads to the same list.
// `rows`: so many are drawn (WEB-148).
const ROWS = 40
/** Of more than so many a heading is a month, not a day. */
const MANY = 12
const month = (ms: number): string => new Date(ms).toLocaleDateString(LANG, { month: 'long', year: 'numeric' }), short = (ms: number): string => (new Date(ms).getFullYear() === new Date().getFullYear() ? new Date(ms).toLocaleDateString(LANG, { day: 'numeric', month: 'short' }) : day(ms))
type Tab = 'recordings' | 'tracks' | 'friends'
const view: { text: string; track: string; sky: string; order: Order; rows: number; tab: Tab } = { text: '', track: '', sky: '', order: 'newest', rows: ROWS, tab: 'recordings' }
/** WEB-172: the conditions filter's last (library_dialog._NO_RECORD). */
const NO_RECORD = 'none'
/** SRV-100: the library as it is then opened: with the runs of that day. */
export const seek = (r: SessionRecord): void => { Object.assign(view, { text: day(drivenAt(r)), track: '', sky: '', order: 'newest', rows: ROWS, tab: 'recordings' }); location.hash = '#/library' }
/** What a browser writes of a byte of laps, by its own count: less than they are when they are read. */
let share = 1
/** The room it gives back: only one whose laps are still here takes any. */
const roomOf = (r: SessionRecord): number => (r.cached && known(r) ? r.lib!.bytes * share : 0)
const longs = new Intl.DateTimeFormat(LANG, { day: 'numeric', month: 'long' }), long = (ms: number): string => longs.format(ms)
const logbook = () => import('./Logbook'), friends = () => import('../friends/Shelf')
/** One that a day can be made of (SRV-103). */
const driven = ({ rec: r }: Kept): boolean => r.cached && !!r.wall && r.fastestS !== null
/** A day is looked for by its best lap: one's own, and of one track. */
const bestToday = (of: readonly Kept[]) => { const own = of.filter((k) => k.rec.fastestS !== null && !k.rec.driver), t = own.map((k) => k.rec.fastestS!); return t.length && new Set(own.flatMap((k) => trackAt(k.rec) ?? [])).size < 2 ? <small class="k-meta">{plural(of.length, 'run')}, {of.length > own.length ? 'your ' : ''}best {lapTime(Math.min(...t))}</small> : null }
/** The recording that is open, if all of it is: one chapter alone is not the recording in the list (WEB-172). */
const openOne = (all: SessionRecord[]): string => {
  const { session: s, files, demo } = store.get(), refs = refsOf(files), r = s && !demo && refs[0] ? homeOf(all, s.key, refs) : undefined
  return r?.chapters.length === refs.length ? r.id : ''
}

/** Opens it as the drop screen's Recent list does; over an open session as a drop does. */
export async function openKept(rec: SessionRecord, say: (line: string) => void): Promise<void> {
  if (openOne([rec])) return void (location.hash = '#/analyse')
  const m = await import('../app/boot')
  await reopen(rec, say, (chapters, opts) => {
    if (!m.booted() && opener) return opener(chapters, opts)
    if (m.booted() && !document.querySelector('[data-export=running]')) {
      location.hash = '#/analyse'
      return void m.reboot(chapters, opts)
    }
    if (opts.without && m.booted()) { say('It opens when the export is done.'); return afterExport(() => { location.hash = '#/analyse'; void m.reboot(chapters, opts) }) }
    if (opts.without) return void dispatchEvent(new CustomEvent('pacer:kept', { detail: opts }))   // the first of the page: main.ts
    location.hash = '#/analyse'
    dropHandles(opts.dir ? [opts.dir] : chapters.map((c) => c.handle!))
  })
}

const TRUST: Record<string, string> = { provisional: 'Its start/finish line is not confirmed', estimated: 'Its lap times are estimated: the GPS clock could not be read whole. It counts for no best', dropout: 'The GPS dropped out during its best lap. It counts for no best' }
const IDEAL = 'The quickest time through each corner and each straight, stitched into one lap. It falls as a session gets longer: two recordings are comparable by it only if their laps are.'

/** What can be done with one recording: a sheet, its figures on top. */
interface SheetOf { k: Kept; files?: Files; behind: string; like: string; many: boolean; /** Another of its day is here. */ day: boolean; onOpen: () => void; onGone: (r: Removed) => void; onNamed: (title: string) => void; close: () => void }
function Sheet(props: SheetOf) {
  const { rec, token, shared } = props.k, name = nameOf(rec), { close } = props
  const [doing, set] = useState<'name' | 'driver' | 'remove' | null>(null), [busy, setBusy] = useState(false)
  const failed = (e: unknown) => { console.error(e); setBusy(false); toast("That wasn't kept: this browser's store refused it. Try again", { bad: true }) }
  const save = (e: SubmitEvent) => {
    e.preventDefault()
    const typed = String(new FormData(e.currentTarget as HTMLFormElement).get('title')).replace(/\s+/g, ' ').trim(), title = typed === rec.name ? '' : typed
    ;(doing === 'driver' ? import('../store/pbs').then((m) => m.droveBy([rec], typed)) : rename(rec.id, title)).then(() => { props.onNamed(title); close() }, failed)
  }
  // The record's form is a dialog of its own: this one goes first.
  const record = () => { close(); setTimeout(() => void import('../app/diaryDialog').then((m) => m.editDiary(document.querySelector<HTMLElement>(`[data-id="${CSS.escape(rec.id)}"] .lib-dots`), rec.id)).catch((e) => { console.error(e); toast("The session record didn't open. Try again", { bad: true }) }), 260) }
  // library_dialog._ideal_cell: nothing where it is the best lap itself.
  const sum = figures(rec), ideal = sum?.idealS ?? null, same = ideal !== null && rec.fastestS !== null && Math.abs(ideal - rec.fastestS) < 5e-4, trust = unsure(rec) ? 'provisional' : sum?.trust ?? ''
  const written = summaryLine(rec.diary), note = rec.diary?.notes, [said, more] = props.files ? FILES[props.files] : ['Files …', '']
  const { session: up, demo, files: of } = store.get(), beside = up && !demo && rec.track && up.track.name === rec.track && rec.fastestN !== null && up.summary.fastestN !== null && homeOf([rec], up.key, refsOf(of)) === undefined
  if (doing === 'name' || doing === 'driver') return (
    <form class="lib-form" onSubmit={save}>
      <input name="title" aria-label={doing === 'driver' ? 'Who drove it? Empty: you' : `Name of ${rec.name}`} placeholder={doing === 'driver' ? 'You' : ''} maxLength={doing === 'driver' ? 40 : TITLE_MAX} defaultValue={doing === 'driver' ? rec.driver : name} autocomplete="off" ref={(i) => { if (i && !i.dataset.on) { i.dataset.on = '1'; i.focus(); i.select() } }} />
      <button type="submit" class="k-btn primary big">Save</button><button type="button" class="k-btn" onClick={() => set(null)}>Back</button>
    </form>
  )
  if (doing === 'remove') return (
    <div class="lib-form" role="group" aria-label={`Remove ${name}?`}>
      <p><b>Goes</b><br />Its laps and telemetry in this browser{roomOf(rec) ? ` (${size(roomOf(rec))})` : ''}, its name and sector lines, {rec.marks?.length ? 'your marks, ' : ''}{rec.diary ? 'its session record, ' : ''}and the link to its files.</p>
      <p><b>Stays</b><br />The video files themselves{shared.length ? `, what you shared from it (${shared.length})` : ''}{rec.track ? `, and your best time at ${rec.track}` : ''}.</p>
      <button type="button" class="k-btn primary big" disabled={busy} onClick={() => { setBusy(true); remove(rec).then((r) => { close(); props.onGone(r) }, failed) }}>Remove it</button><button type="button" class="k-btn" onClick={() => set(null)}>Keep it</button>
    </div>
  )
  return (
    <>
      <dl class="lib-facts">
        <div title={trust ? TRUST[trust] : undefined}><dt>Best lap</dt><dd><LapTime s={rec.fastestS} />{trust ? <small>{trust}</small> : props.behind ? <small>{props.behind}</small> : null}</dd></div>
        <div title={ideal === null || same ? undefined : IDEAL}><dt>Ideal</dt><dd>{sum || rec.cached ? ideal === null || same ? '—' : <LapTime s={ideal} /> : <small>open it once</small>}</dd></div>
        <div><dt>Laps</dt><dd>{rec.lapCount}</dd></div>
        <div title={more}><dt>Files</dt><dd class={props.files === 'gone' || props.files === 'changed' ? 'lib-warn' : ''} data-files={props.files}><small>{said.replace('Files ', '')}</small></dd></div>
      </dl>
      {trust ? <p class="k-meta">{TRUST[trust]}.</p> : null}{props.files && props.files !== 'here' ? <p class="k-meta">{more}{props.files === 'none' || props.files === 'gone' ? rec.cached ? ' Its laps open all the same; the film once you choose the file.' : ' Only its times are kept here. Choose the file again to open it.' : ''}</p> : null}
      {props.like ? <p class="k-meta">{props.like}</p> : null}
      <SheetRow icon={<Icon name="play" />} title="Open" onClick={() => { props.onOpen(); close() }} />
      {rec.cached && rec.fastestN !== null ? <SheetRow icon={<Icon name="flag-checkered" />} title="Post a lap" onClick={() => { close(); setTimeout(() => void import('./PostSource').then((m) => m.postKept(props.k)), 220) }} /> : null}
      {rec.cached && rec.fastestN !== null ? <SheetRow icon={<Icon name="images" />} title="Recap" href={to.recap(`r.${token}`)} /> : null}
      {rec.cached && rec.fastestN !== null && props.many ? <SheetRow icon={<Icon name="square-split-horizontal" />} title="Compare" href={to.mine(`${token}.${rec.fastestN}`)} /> : null}
      {props.day ? <SheetRow icon={<Icon name="flag-checkered" />} title="What the day brought" href={`#/myday/${token}`} /> : null}
      {/* WEB-254: library_dialog's "Use as reference for the open session" */}
      {beside ? <SheetRow icon={<Icon name="square-split-horizontal" />} title="Compare with the open recording" onClick={() => { close(); location.hash = '#/analyse'; void import('../app/best').then((m) => m.beside(rec)) }} /> : null}
      {shared.map((s) => <SheetRow key={s.href} icon={<Icon name="share-network" />} title={`Shared: ${s.label}`} href={s.href} />)}
      <SheetRow icon={<Icon name="sun" />} title="Session record" line={[written, note?.replace(/\s+/g, ' ')].filter(Boolean).join(' · ') || 'Weather, tyres, a note'} onClick={record} />
      <SheetRow icon={<Icon name="steering-wheel" />} title="Who drove it" line={rec.driver ?? 'You'} onClick={() => set('driver')} />
      {!rec.track && rec.fastestN !== null ? <SheetRow icon={<Icon name="map-pin" />} title="Name the track" line="Then its laps count for your best there" onClick={() => { close(); void import('../app/nameIt').then((m) => m.nameIt(rec)).catch(failed) }} /> : null}
      <SheetRow icon={<Icon name="pencil-simple" />} title="Rename" line={rec.title ? rec.name : undefined} onClick={() => set('name')} />
      <SheetRow icon={<Icon name="trash" />} title="Remove" line="Its laps and times go. Laps you posted stay" onClick={() => set('remove')} />
    </>
  )
}

/** A browser that keeps no links says so on every card's sheet, not on every card. */
const ALERT: Partial<Record<Files, string>> = { gone: 'Files not found', changed: 'Files changed' }
function Card(props: { k: Kept; files?: Files; open: boolean; /** The day, where the heading does not say it. */ on: string; behind: string; picking: '' | 'compare' | 'remove'; picked: number; onPick: () => void; onOpen: () => void; onMore: () => void }) {
  const { k: { rec, shared }, files, picking, picked } = props, name = nameOf(rec), bad = files && ALERT[files], can = picking === 'remove' || (rec.cached && rec.fastestN !== null), wet = rec.diary?.conditions
  return (
    <li data-id={rec.id} class={picked ? 'picked' : ''}>
      <button type="button" class="lib-poster" aria-pressed={picking ? !!picked : undefined} disabled={!!picking && !can} aria-label={`${picking ? 'Pick' : 'Open'} ${name}, best lap ${lapTime(rec.fastestS)}`} onClick={picking ? props.onPick : props.onOpen}>
        <Poster rec={rec} titled />
        {picking && can ? <span class="lib-pick">{picked ? picking === 'remove' ? <Icon name="check" size={18} /> : picked : null}</span> : props.open ? <span class="lib-now">Open now</span> : null}
        {bad ? <span class="lib-bad" title={FILES[files][1]}><Icon name="warning-circle" size={16} />{bad}</span> : null}
      </button>
      <div class="lib-under"><p><b>{name}</b><span class="k-meta">{[props.on, rec.driver, plural(rec.lapCount, 'lap'), wet ? TAG_LABELS[wet] : '', shared.length ? 'shared' : '', props.behind].filter(Boolean).join(' · ')}</span></p>
        <button type="button" class="k-icon-btn lib-dots" aria-label={`More for ${name}`} onClick={props.onMore}><Icon name="dots-three" /></button></div>
    </li>
  )
}

/** SRV-100: several at once. The lap that is one's best at a track is not among them unless that is said again. */
function Several({ of, top, close, onGone }: { of: Kept[]; top: Set<string>; close: () => void; onGone: (gone: Removed[]) => void }) {
  const [busy, setBusy] = useState(false), best = of.filter((k) => top.has(k.rec.id)), rest = of.filter((k) => !top.has(k.rec.id)), goes = rest.length ? rest : of, room = goes.reduce((n, k) => n + roomOf(k.rec), 0), notes = goes.filter((k) => k.rec.diary).length, marks = goes.reduce((n, k) => n + (k.rec.marks?.length ?? 0), 0), days = [...new Set(goes.map((k) => day(drivenAt(k.rec))))]
  const go = (them: Kept[]) => () => { setBusy(true); removeAll(them.map((k) => k.rec)).then((l) => { close(); onGone(l) }, (e) => { console.error(e); setBusy(false); toast("Nothing was removed: this browser's store refused it. Try again", { bad: true }) }) }
  return (
    <div class="lib-form">
      <p><b>Goes</b><br />{plural(goes.length, 'recording')} of {days.slice(0, 6).join('; ')}{days.length > 6 ? ` and ${days.length - 6} more days` : ''}, with laps, times, names and lines{room ? ` (${size(room)})` : ''}{marks ? `, ${plural(marks, 'mark')}` : ''}{notes ? `, and what you wrote down of ${notes} of them` : ''}.</p>
      <p><b>Stays</b><br />The video files themselves, and what you shared.</p>
      {best.length ? <p><b>Your best {best.map((k) => `at ${k.rec.track}, ${lapTime(k.rec.fastestS)}`).join('; ')}</b><br />Removed, that lap is seen no more; only its time is kept, to judge new ones by.</p> : null}
      {rest.length ? <button type="button" class="k-btn primary big" disabled={busy} onClick={go(rest)}>Remove {rest.length}{best.length ? `, keep the best` : ''}</button> : null}
      {best.length ? <button type="button" class={`k-btn ${rest.length ? '' : 'primary big'}`} disabled={busy} onClick={go(of)}>Remove {rest.length ? `all ${of.length}` : best.length}</button> : null}
      <button type="button" class="k-btn" onClick={close}>Keep them</button>
    </div>
  )
}

/** WEB-157: the two sheets, fetched at the press; and when the last backup was made (backup.ts). Said to be missing only where much would be lost. */
const MUCH = { recordings: 10, shared: 3 }
const lastBackup = (): number => { try { return Number(localStorage.getItem('pacer.backup')) || 0 } catch { return 0 } }
const bare = (all: Kept[]): boolean => !lastBackup() && (all.length >= MUCH.recordings || all.reduce((n, k) => n + k.shared.length, 0) >= MUCH.shared)
const from = (): HTMLElement => document.querySelector<HTMLElement>('.lib-more') ?? document.body
/** Videos without telemetry that have marks of mine (compare/plainKept.ts, which would come along with it as a file of its own). */
const markedFilms = (): number => { try { return new Set((JSON.parse(localStorage.getItem('pacer.compare.films') ?? '[]') as { name: string; size: number }[]).map((k) => `${k.name} ${k.size}`)).size } catch { return 0 } }
/** WEB-263: "Clear library" (library_dialog._on_clear_library): what goes, what stays, and only then the button. */
function Clear({ all, bytes, back, onGone }: { all: Kept[]; bytes: number; back: () => void; onGone: (gone: Removed[]) => void }) {
  const [busy, setBusy] = useState(false), n = (f: (k: Kept) => number) => all.reduce((m, k) => m + f(k), 0)
  const marks = n((k) => k.rec.marks?.length ?? 0), notes = n((k) => +!!k.rec.diary), shared = n((k) => k.shared.length), films = markedFilms(), them = all.length === 1 ? 'it' : 'them'
  return (
    <div class="lib-form lib-clear" role="group" aria-label="Clear library?">
      <p><b>Goes</b><br />{plural(all.length, 'recording')} with laps and telemetry{bytes ? ` (${size(bytes)})` : ''}, names, timing lines{marks ? `, ${plural(marks, 'mark')}` : ''}{notes ? `, ${plural(notes, 'session record')}` : ''} and the links to the files.</p>
      <p><b>Stays</b><br />The video files themselves, your posts and clips{shared ? ` (${shared} from ${them})` : ''}, saved tracks, best times and corners in focus{films ? `, and the names and marks of ${plural(films, 'video')} without telemetry` : ''}.</p>
      <button type="button" class="k-btn primary big" disabled={busy} onClick={() => { setBusy(true); clear().then(onGone, (e) => { console.error(e); setBusy(false); toast("Nothing was cleared: this browser's store refused it. Try again", { bad: true }) }) }}>Clear {plural(all.length, 'recording')}</button>
      <button type="button" class="k-btn" onClick={back}>Keep {them}</button>
    </div>
  )
}
function KeepSheet({ close, all, bytes, onDone, rows }: { close: () => void; all: Kept[]; bytes: number; onDone: () => void; rows: ComponentChildren }) {
  const [clearing, set] = useState(false)
  const gone = (was: Removed[]) => {
    close()
    onDone()
    toast(`Cleared ${plural(was.length, 'recording')}. The video files are untouched`, { ms: 15000, action: { label: 'Undo', run: () => void putAllBack(was).catch((e) => { console.error(e); toast("They couldn't be put back: open their files again", { bad: true }) }).then(onDone) } })
  }
  return clearing ? <Clear all={all} bytes={bytes} back={() => set(false)} onGone={gone} />
    : <>{rows}{all.length ? <SheetRow icon={<Icon name="trash" />} title="Clear library" line="Every recording out of this browser" onClick={() => set(true)} /> : null}</>
}
function openKeep(all: Kept[], bytes: number, used: number, onDone: () => void): void {
  const last = lastBackup(), gave = all.filter((k) => !k.rec.cached).length, press = (what: 'openBackup' | 'openRestore', close: () => void) => () => void import('./BackupSheets').then((m) => { if (what === 'openRestore') m.openRestore(from(), onDone); close(); if (what === 'openBackup') setTimeout(() => m.openBackup(from(), onDone), 220) }).catch((e) => { console.error(e); toast("That didn't load. Try again", { bad: true }) })
  void openSheet({ title: 'Your data' }, (close) => <KeepSheet close={close} all={all} bytes={bytes} onDone={onDone} rows={
    <>
      <p class="k-meta lib-count">{plural(all.length, 'recording')}{bytes ? ` · ${size(bytes)} of laps and telemetry` : ''}{used ? ` · ${size(used)} in all, with the app and shared videos` : ''}</p>
      {gave ? <p class="k-meta lib-count"><b>{gave} of the {all.length} have only their times left here.</b> This browser keeps the laps of the {MAX_CACHED} recordings opened last, fewer when it is full; your best at each track go last. Choosing the video file again brings laps back.</p> : null}
      <SheetRow icon={<Icon name="download-simple" />} title="Back up" line={last ? `Last backup ${day(last)}` : bare(all) ? 'No backup yet. All of it is in this browser alone' : 'One file, on your disk'} onClick={press('openBackup', close)} />
      <SheetRow icon={<Icon name="upload-simple" />} title="Restore" line="From a .pacerbackup file" onClick={press('openRestore', close)} />
      <SheetRow icon={<Icon name="info" />} title="About Pacer and your data" href="#/about" />
    </>
  } />)
}

/** One of a few, in a sheet. */
const choose = <T extends string>(title: string, of: readonly (readonly [T, string])[], now: T, pick: (v: T) => void): void =>
  void openSheet({ title }, (close) => <>{of.map(([v, said]) => <button key={v} type="button" class="k-row" aria-pressed={v === now} onClick={() => { pick(v); close() }}><span class="k-row-what"><b>{said}</b></span>{v === now ? <Icon name="check" size={20} /> : null}</button>)}</>)

/** The page's storage as the browser counts it: the app and the shared videos with it. */
const usage = (): Promise<[all: number, laps: number]> => navigator.storage?.estimate?.().then((e: StorageEstimate & { usageDetails?: { indexedDB?: number } }) => [e.usage ?? 0, e.usageDetails?.indexedDB ?? e.usage ?? 0] as [number, number], () => [0, 0] as [number, number]) ?? Promise.resolve([0, 0])

export default function Library() {
  const page = useAsync(async () => {
    const all = await kept()
    // What an older build kept says only in its Session when it was driven: read before the list is ordered by it, once.
    for (const { rec } of all) if (rec.wall === undefined) await look(rec)
    return all
  }, [], 'still')
  const all = page.data
  const [files, setFiles] = useState<Record<string, Files>>({}), [used, setUsed] = useState(0), [, draw] = useState(0)
  const [picks, setPicks] = useState<string[] | null>(null), [mode, setMode] = useState<'compare' | 'remove'>('compare')
  const [v, setView] = useState({ ...view })
  const pick = (p: Partial<typeof view>) => { Object.assign(view, { rows: ROWS }, p); setView({ ...view }) }

  useEffect(() => {
    if (!all) return
    let live = true
    void (async () => {
      for (const { rec } of all) { if (!live) return; await look(rec) }
      const [n, laps] = await usage(), read = all.reduce((n, { rec: r }) => n + (r.cached && known(r) ? r.lib!.bytes : 0), 0)
      if (live) { share = laps && read ? Math.min(1, laps / read) : 1; setUsed(n); draw((x) => x + 1) }
    })()
    return () => void (live = false)
  }, [all])
  const [off, setOff] = useState(false)
  useEffect(() => { if (all && !all.length) void canKeep().then((ok) => setOff(!ok)) }, [all])
  // Another tab may have opened, named or removed one meanwhile.
  useEffect(() => {
    const on = () => { if (!document.hidden && !document.querySelector('.lib-form')) void kept().then(page.set, () => {}) }
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  useEffect(() => { const on = () => void kept().then(page.set, () => {}); for (const e of ['pacer-diary', 'pacer-restored', 'pacer-kept']) addEventListener(e, on); return () => { for (const e of ['pacer-diary', 'pacer-restored', 'pacer-kept']) removeEventListener(e, on) } }, [])

  const tracks = useMemo(() => [...new Set((all ?? []).map((k) => trackOf(k.rec)))].sort((a, b) => +(a === UNKNOWN) - +(b === UNKNOWN) || a.localeCompare(b)), [all])
  const track = tracks.includes(v.track) ? v.track : ''
  const found = finds(v.text)
  const has = ({ rec: r, shared }: Kept) => { const t = [nameOf(r), r.name, r.driver ?? '', called(trackOf(r)), day(drivenAt(r)), long(drivenAt(r)), ...r.chapters.map((c) => c.name), summaryLine(r.diary), r.diary?.notes ?? '', shared.length ? 'shared' : ''].join(' '); return found(t, r.lapCount, drivenAt(r)) }
  const rows = (all ?? []).filter((k) => (!track || trackOf(k.rec) === track) && (!v.sky || (v.sky === NO_RECORD ? !k.rec.diary : k.rec.diary?.conditions === v.sky)) && has(k)).sort(ORDERS[v.order][1])
  // One track's best laps are ranked among those of one layout and one way round, and only by those that count (WEB-172: the desktop's rule,
  // analysis/pbChart.ts); an unnamed track is many, so its laps are held to nothing.
  const named = track && track !== UNKNOWN ? track : '', here = named ? (all ?? []).filter((k) => trackOf(k.rec) === named) : [], pbs = here.map((k) => pbOf(k.rec))
  const bestFor = (r: SessionRecord): SessionRecord | undefined => { const id = bestOne(oneWay(pbs, named, pbOf(r).way)[0])?.id; return here.find((k) => k.rec.id === id)?.rec }
  const behind = ({ rec: r }: Kept): string => {
    const first = named && trackOf(r) === named && !pbOf(r).trust && r.fastestS !== null && here.length > 1 ? bestFor(r) : undefined
    if (!first) return ''
    if (r.id === first.id) return bothWays(pbs, named) && pbOf(r).way ? 'best this way' : 'best here'
    const s = known(r) ? r.lib!.shape : null, form = known(first) ? first.lib!.shape : null
    return s && form ? (layouts(form, s) === 'same' ? gap(r.fastestS! - first.fastestS!) : 'another layout') : ''
  }
  const like = ({ rec: r }: Kept): string => { const first = named && r.diary ? bestFor(r) : undefined; return first?.diary && first !== r ? likeForLike(r.diary, first.diary, pbOf(first).date) : '' }
  // The first thing seen is how it goes: at the chosen track, or at the last one driven that has a best to draw.
  const lately = useMemo(() => [...(all ?? [])].sort(ORDERS.newest[1]).find((k) => k.rec.track && k.rec.fastestS !== null && !unsure(k.rec))?.rec.track ?? '', [all]), shown = track ? named : v.text || v.sky ? '' : lately
  const drawn = rows.slice(0, v.rows)
  // Whether its files are there is asked for the rows that are drawn, and told all at once (WEB-148).
  const asked = drawn.map((k) => `${k.rec.id} ${k.rec.savedAt}`).join('|')
  useEffect(() => {
    let live = true
    void Promise.all(drawn.map(async ({ rec }) => [rec.id, await filesOf(rec)] as const)).then((all) => { if (live) setFiles((was) => ({ ...was, ...Object.fromEntries(all) })) })
    return () => void (live = false)
  }, [asked, all])
  if (page.error) return <Failed line={page.error} retry={page.retry} />
  const openId = openOne((all ?? []).map((k) => k.rec))
  const bytes = (all ?? []).reduce((n, { rec }) => n + roomOf(rec), 0)
  const onDay = (r: SessionRecord) => { seek(r); setView({ ...view }); queueMicrotask(() => focusBack(document.querySelector('.lib-find .k-chip'))) }
  const again = () => void kept().then(page.set, page.retry)
  const open = (rec: SessionRecord) => openKept(rec, (line) => { if (line) toast(line, { bad: true }) }).catch((e) => { console.error(e); toast(`Couldn't reopen ${nameOf(rec)}. Try again`, { bad: true }) })
  const removed = (r: Removed) => {
    again()
    toast(`Removed ${nameOf(r.rec)}. Its video files are untouched`, { ms: 10000, action: { label: 'Undo', run: () => void putBack(r).then(again, () => { toast(`${nameOf(r.rec)} couldn't be put back: open its files again`, { bad: true }); again() }) } })
  }
  const more = (k: Kept) => void openSheet({ title: nameOf(k.rec) }, (close) => (
    <Sheet k={k} files={files[k.rec.id]} behind={behind(k)} like={like(k)} many={(all ?? []).length > 1} day={driven(k) && !!all?.some((o) => o !== k && driven(o) && day(o.rec.wall!) === day(k.rec.wall!))} close={close} onOpen={() => void open(k.rec)} onGone={removed} onNamed={again} />
  ))
  // Two of them, the first picked against the second; or as many as go.
  const pick2 = (k: Kept) => setPicks((p) => { const was = p ?? []; return was.includes(k.rec.id) ? was.filter((x) => x !== k.rec.id) : [...(mode === 'remove' ? was : was.slice(-1)), k.rec.id] })
  const some = mode === 'remove' && picks ? (all ?? []).filter((k) => picks.includes(k.rec.id)) : [], whole = rows.every((k) => picks?.includes(k.rec.id))
  const unseen = some.filter((k) => !rows.includes(k)).length, weight = some.reduce((n, k) => n + roomOf(k.rec), 0), spent = some.filter((k) => !k.rec.cached).length
  const throwOut = () => void openSheet({ title: `Remove ${plural(some.length, 'recording')}?` }, (close) => <Several of={some} top={bests(all!.map((k) => k.rec))} close={close} onGone={(gone) => {
    const room = gone.reduce((n, g) => n + (g.cache ? roomOf(g.rec) : 0), 0)
    setPicks(null); again()
    toast(`Removed ${plural(gone.length, 'recording')}${room ? `, ${size(room)}` : ''}. The video files are untouched`, { ms: 15000, action: { label: 'Undo', run: () => void putAllBack(gone).catch((e) => { console.error(e); toast("They couldn't be put back: open their files again", { bad: true }) }).then(() => { again(); toast(`${plural(gone.length, 'recording')} back in the library`); focusBack(document.querySelector('.lib-find .k-chip')) }) } })
  }} />)
  const mark = (as: typeof mode) => { setMode(as); setPicks(picks && as === mode ? null : []) }
  const two = (picks ?? []).map((id) => all?.find((k) => k.rec.id === id)).filter((k): k is Kept => !!k), at = (k: Kept) => `${k.token}.${k.rec.fastestN}`
  const skies = [...TAGS.filter((t) => all?.some((k) => k.rec.diary?.conditions === t)), ...(all?.some((k) => k.rec.diary) && all.some((k) => !k.rec.diary) ? [NO_RECORD] : [])]
  const ofDay = (d: string): number => all!.filter((k) => day(drivenAt(k.rec)) === d).length   // what a filter hides of it
  const byDays = v.order === 'newest', months = byDays && rows.length > MANY, groups: [string, Kept[]][] = []
  for (const k of drawn) { const at = drivenAt(k.rec), d = months ? month(at) : byDays ? day(at) : '', last = groups[groups.length - 1]; if (last && last[0] === d) last[1].push(k); else groups.push([d, [k]]) }
  if (!all) return <div class="soc-library" aria-busy="true" aria-label="Loading your recordings"><Skeleton h={28} w={160} /><Skeleton class="lib-wait" h={230} /><div class="lib-grid">{[1, 2, 3, 4].map((i) => <Skeleton key={i} ratio="4 / 5" />)}</div></div>
  return (
    <div class="soc-library">
      <header class="k-top">
        <Heading title="Library" />
        {all.length ? <button type="button" class="k-btn small lib-add" onClick={() => dispatchEvent(new Event('pacer:add'))}><Icon name="plus" size={18} />Add video</button> : null}
        <button type="button" class="k-icon-btn lib-more" aria-label="Back up, restore and your data" onClick={() => openKeep(all, bytes, used, again)}><Icon name="sliders-horizontal" />{bare(all) ? <i /> : null}</button>
      </header>
      <Segmented look="tabs" label="What to show" value={v.tab} onChange={(tab) => pick({ tab })} options={[{ value: 'recordings', label: 'Recordings' }, { value: 'tracks', label: 'Tracks' }, { value: 'friends', label: 'Friends' }]} />
      {v.tab === 'friends' ? <Later key="friends" load={friends} with={{ page: false }} /> : v.tab === 'tracks' ? <Later load={logbook} with={{ what: 'tracks' as const, recs: all.map((k) => k.rec), track: '', onDone: again, onDay }} /> : !all.length ? (
        <First title="Your track days" line={off ? 'This browser keeps nothing: its storage is off or full. A video you add still opens.' : 'Every video you add, lap by lap.'} />
      ) : (
        <>
          {shown ? <div class="lib-chart"><Later key={shown} load={logbook} with={{ what: 'chart' as const, recs: all.filter((k) => trackOf(k.rec) === shown).map((k) => k.rec), track: shown, onDone: again, onDay }} /></div> : null}
          <div class="lib-find">
            <label class="lib-search"><Icon name="magnifying-glass" size={20} /><input type="search" aria-label="Search recordings" placeholder="Track, 9 Aug, name, 2 laps" value={v.text} onInput={(e) => pick({ text: e.currentTarget.value })} /></label>
            <div class="k-chips" role="group" aria-label="Filters">
              {all.length > 1 ? <><Chip icon="square-split-horizontal" on={!!picks && mode === 'compare'} onClick={() => mark('compare')}>{picks && mode === 'compare' ? 'Cancel' : 'Compare'}</Chip><Chip icon="trash" on={!!picks && mode === 'remove'} onClick={() => mark('remove')}>{picks && mode === 'remove' ? 'Cancel' : 'Remove'}</Chip></> : null}
              {tracks.length > 1 ? <Chip icon="map-pin" on={!!track} onClick={() => choose('Track', [['', 'All tracks'], ...tracks.map((t) => [t, called(t)] as const)], track, (t) => pick({ track: t, ...(all.some((k) => (!t || trackOf(k.rec) === t) && has(k)) ? {} : { text: '' }) }))}>{called(track) || 'All tracks'}</Chip> : null}
              {skies.map((t) => <Chip key={t} on={v.sky === t} onClick={() => pick({ sky: v.sky === t ? '' : t })}>{TAG_LABELS[t] ?? 'No record'}</Chip>)}
              <Chip icon="sliders-horizontal" label={`Order: ${ORDERS[v.order][0]}`} onClick={() => choose('Order', Object.entries(ORDERS).map(([k, [t]]) => [k as Order, t] as const), v.order, (order) => pick({ order }))}>{ORDERS[v.order][0]}</Chip>
            </div>
          </div>
          <p class="soc-sr" role="status">{rows.length < all.length ? `${rows.length} of ${plural(all.length, 'recording')}` : plural(all.length, 'recording')}</p>
          {groups.map(([d, of]) => (
            <section key={d || 'all'} aria-label={d || 'Recordings'}>
              {d ? <h2 class="k-head lib-day">{d}{byDays && !months && of.length > 1 ? <>{of.filter(driven).length > 1 ? <a href={`#/myday/${of.find(driven)!.token}`}>What the day brought</a> : null}{bestToday(of)}</> : null}{byDays && !months && ofDay(d) > of.length ? <button type="button" class="k-btn small" onClick={() => onDay(of[0]!.rec)}>All {ofDay(d)} of the day</button> : null}</h2> : null}
              <ul class="lib-grid">
                {of.map((k) => <Card key={k.rec.id} k={k} files={files[k.rec.id]} open={k.rec.id === openId} on={!byDays || months ? short(drivenAt(k.rec)) : driven(k) ? new Date(k.rec.wall!).toLocaleTimeString(LANG, { hour: '2-digit', minute: '2-digit' }) : ''} behind={behind(k)} picking={picks ? mode : ''} picked={(picks?.indexOf(k.rec.id) ?? -1) + 1} onPick={() => pick2(k)} onOpen={() => void open(k.rec)} onMore={() => more(k)} />)}
              </ul>
            </section>
          ))}
          {rows.length ? null : <Empty title="Nothing matches" icon="magnifying-glass" action={{ label: 'Show all', onClick: () => pick({ text: '', track: '', sky: '' }) }} />}
          {drawn.length < rows.length ? <More more={() => pick({ rows: v.rows + ROWS })} /> : null}
          {some.length || (picks && mode === 'remove') ? (
            <div class="lib-bar" role="region" aria-label="Remove">
              <span class="lib-side"><b>{some.length ? `${some.length} picked` : 'Pick what goes'}</b>{some.length ? <span class="k-meta">{[weight && size(weight), spent && `${spent} without laps`, unseen && `${unseen} not shown`].filter(Boolean).join(', ')}</span> : null}</span>
              {rows.length ? <button type="button" class="k-btn" onClick={() => { const ids = rows.map((k) => k.rec.id); setPicks(whole ? picks!.filter((id) => !ids.includes(id)) : [...new Set([...picks!, ...ids])]) }}>{whole ? 'None' : `All ${rows.length}`}</button> : null}
              <button type="button" class="k-btn primary" disabled={!some.length} onClick={throwOut}>Remove</button>
            </div>
          ) : picks ? (
            <div class="lib-bar" role="region" aria-label="Compare">
              {[0, 1].map((i) => { const k = two[i], art = k && artOf(k.rec); return <span key={i} class={`lib-side ${i ? 'b' : 'a'}`}>{k ? <><LapTime s={k.rec.fastestS} /><span class="k-meta">{k.rec.track ?? nameOf(k.rec)}{art ? '' : ' · no line'}</span></> : <span class="k-meta">{i ? 'and another' : 'Pick a recording'}</span>}</span> })}
              <a class="k-btn primary" aria-disabled={two.length < 2} href={two.length < 2 ? undefined : to.mine(at(two[0]!), at(two[1]!))}>Compare</a>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}
