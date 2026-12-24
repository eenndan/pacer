// The library (WEB-127): every recording opened in this browser, found again, named, opened, compared or taken out. The Recent
// list on the drop screen is its newest few. Its words are the desktop's (studio/library_dialog.py) where both have one.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import './library.css'
import { gap, lapTime } from '../app/format'
import { store } from '../app/store'
import { likeForLike, summaryLine, TAG_LABELS, TAGS } from '../analysis/diary'
import { bestOne, bothWays, oneWay } from '../analysis/pbChart'
import { type SessionRecord, homeOf, nameOf, refsOf, unsure } from '../store/sessions'
import { opener, reopen } from '../store/recent'
import { More } from './grow'
import { dropHandles } from './installed'
import { layouts } from './layouts'
import { type Files, type Kept, type Removed, TITLE_MAX, drivenAt, figures, filesOf, kept, known, look, pbOf, putBack, remove, rename } from './libraryWork'
import { to } from './routes'
import { Failed, Heading, Later, day, plural, useAsync } from './ui'

const UNKNOWN = 'Unknown track'
const FILES: Record<Files, [said: string, more: string]> = {
  here: ['Files here', 'The video files are where they were.'],
  ask: ['Files linked', 'The browser asks before it reads the files again.'],
  gone: ['Files not found', 'Moved, renamed, deleted, or on a drive that is not connected.'],
  changed: ['Files changed', 'Not the bytes that were read: opening it reads them anew.'],
  none: ['Files not linked', 'This browser keeps no link to them: drop them again to open it.'],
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

const trackOf = (r: SessionRecord): string => r.track ?? UNKNOWN
export const size = (n: number): string => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e7 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e6).toFixed(1)} MB`)

// As it was left, for as long as the page is open: Back from a recording leads to the same list.
// `rows`: so many are drawn (WEB-148).
const ROWS = 40
const view: { text: string; track: string; sky: string; order: Order; rows: number; tracks: boolean } = { text: '', track: '', sky: '', order: 'newest', rows: ROWS, tracks: false }
/** WEB-172: the conditions filter's last (library_dialog._NO_RECORD). */
const NO_RECORD = 'none'
const logbook = () => import('./Logbook')
/** The recording that is open, if all of it is: one chapter alone is not the recording in the list (WEB-172). */
const openOne = (all: SessionRecord[]): string => {
  const { session: s, files } = store.get(), r = s && files[0] ? homeOf(all, s.key, refsOf(files)) : undefined
  return r?.chapters.length === files.length ? r.id : ''
}

/** Opens it as the drop screen's Recent list does; over an open session as a drop does. */
async function openKept(rec: SessionRecord, say: (line: string) => void): Promise<void> {
  if (openOne([rec])) return void (location.hash = '#/analyse')
  const m = await import('../app/boot')
  await reopen(rec, say, (chapters, opts) => {
    if (!m.booted() && opener) return opener(chapters, opts)
    if (m.booted() && !document.querySelector('[data-export=running]')) {
      location.hash = '#/analyse'
      return void m.reboot(chapters, opts)
    }
    location.hash = '#/analyse'
    dropHandles(opts.dir ? [opts.dir] : chapters.map((c) => c.handle!))
  })
}

const TRUST: Record<string, string> = { provisional: 'Its start/finish line is not confirmed', estimated: 'Its lap times are estimated: the GPS clock could not be read whole. It counts for no best', dropout: 'The GPS dropped out during its best lap. It counts for no best' }
const IDEAL = 'The quickest time through each corner and each straight, stitched into one lap. It falls as a session gets longer: two recordings are comparable by it only if their laps are.'
interface RowProps { k: Kept; files?: Files; open: boolean; behind: string; many: boolean; like: string; onGone: (r: Removed) => void; onNamed: (title: string) => void }
function Row(props: RowProps) {
  const { rec, token, shared } = props.k, name = nameOf(rec)
  const [doing, set] = useState<'name' | 'remove' | null>(null), [line, say] = useState(''), [busy, setBusy] = useState(false)
  const box = useRef<HTMLLIElement>(null)
  const back = (which: string) => { set(null); requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-do=${which}]`)?.focus()) }
  const failed = (e: unknown) => { console.error(e); setBusy(false); say("That wasn't kept: this browser's store refused it. Try again.") }
  const open = () => { say(''); openKept(rec, say).catch((e) => { console.error(e); say(`Couldn't reopen ${name}. Try again.`) }) }
  const save = (e: SubmitEvent) => {
    e.preventDefault()
    const typed = String(new FormData(e.currentTarget as HTMLFormElement).get('title')).replace(/\s+/g, ' ').trim(), title = typed === rec.name ? '' : typed
    rename(rec.id, title).then(() => { props.onNamed(title); back('name') }, failed)
  }
  const record = (b: HTMLElement) => { say(''); import('../app/diaryDialog').then((m) => m.editDiary(b, rec.id)).catch((e) => { console.error(e); say("The session record didn't open — try again.") }) }
  // library_dialog._ideal_cell: nothing where it is the best lap itself.
  const sum = figures(rec), ideal = sum?.idealS ?? null, same = ideal !== null && rec.fastestS !== null && Math.abs(ideal - rec.fastestS) < 5e-4, trust = unsure(rec) ? 'provisional' : sum?.trust ?? ''
  const written = summaryLine(rec.diary), note = rec.diary?.notes
  const [said, more] = props.files ? FILES[props.files] : ['Files …', '']
  return (
    <li ref={box} data-id={rec.id}>
      <div class="lib-what">
        {doing === 'name' ? (
          <form class="lib-name" onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape') back('name') }}>
            <input name="title" aria-label={`Name of ${rec.name}`} maxLength={TITLE_MAX} defaultValue={name} autocomplete="off" ref={(i) => { if (i && !i.dataset.on) { i.dataset.on = '1'; i.focus(); i.select() } }} />
            <button type="submit" class="primary">Save</button>
            <button type="button" onClick={() => back('name')}>Cancel</button>
          </form>
        ) : <button type="button" class="link lib-open" onClick={open}>{name}</button>}
        <p class="note">{day(drivenAt(rec))} · {trackOf(rec)} · {plural(rec.lapCount, 'lap')}{rec.title ? ` · ${rec.name}` : ''}</p>
        <p class="note"><span class={props.files === 'gone' || props.files === 'changed' ? 'lib-warn' : undefined} data-files={props.files} title={more}>{said}</span>
          {shared.length ? <> · Shared: {shared.map((s, i) => <>{i ? ', ' : ''}<a class="soc-link" href={s.href}>{s.label}</a></>)}</> : null}{props.open ? <> · <span class="accent">Open now</span></> : null}</p>
        {written || note ? <div class="note lib-diary">{written ? <p>{written}</p> : null}{note ? <p title={note}>“{note.replace(/\s+/g, ' ')}”</p> : null}</div> : null}
        {props.like ? <p class="note lib-like">{props.like}</p> : null}
      </div>
      <p class="lib-best tnum"><b class={unsure(rec) ? 'prov' : undefined}>{lapTime(rec.fastestS)}</b>{trust ? <span class="note" title={TRUST[trust]}>{trust}</span> : null}
        {sum || rec.cached ? <span class="note lib-ideal" title={ideal === null ? 'Ideal lap: none for this recording.' : same ? 'Ideal lap: same as the best lap for this recording.' : IDEAL}>ideal {ideal === null || same ? '—' : lapTime(ideal)}</span>
          : rec.fastestS !== null ? <span class="note lib-ideal" title="An older version of the app did not keep the ideal lap of this recording. Open it once and it is kept.">ideal: open it once</span> : null}{props.behind ? <span class="note">{props.behind}</span> : null}</p>
      <div class="soc-acts">
        {rec.cached && rec.fastestN !== null && props.many ? <a class="soc-act" href={to.mine(`${token}.${rec.fastestN}`)} aria-label={`Compare laps of ${name}`}>Compare</a> : null}
        {rec.cached && rec.fastestN !== null ? <a class="soc-act" href={to.recap(`r.${token}`)} aria-label={`Recap of ${name}`}>Recap</a> : null}
        <button type="button" class="soc-act" data-do="record" title={written || note ? undefined : 'No session record — nothing written down about the conditions, the tyres or the kart.'} aria-label={`Session record of ${name}`} onClick={(e) => record(e.currentTarget)}>Session record…</button>
        <button type="button" class="soc-act" data-do="name" aria-label={`Rename ${name}`} onClick={() => { say(''); set('name') }}>Rename</button>
        <button type="button" class="soc-act" data-do="remove" aria-expanded={doing === 'remove'} aria-label={`Remove ${name}`} onClick={() => { say(''); set(doing === 'remove' ? null : 'remove') }}>Remove</button>
      </div>
      {doing === 'remove' ? (
        <div class="lib-remove" role="group" aria-label={`Remove ${name}?`}>
          <p><b>Goes:</b> its laps and telemetry in this browser{known(rec) ? ` (${size(rec.lib!.bytes)})` : ''}, its name and sector lines, {rec.diary ? 'its session record, ' : ''}and the link to its files.</p>
          <p><b>Stays:</b> the video files themselves{shared.length ? `, what you shared from it (${shared.length})` : ''}{rec.track ? `, and your best time at ${rec.track}` : ''}.</p>
          <div class="soc-acts">
            <button type="button" class="primary" disabled={busy} ref={(b) => { if (b && !b.dataset.on) { b.dataset.on = '1'; b.focus({ preventScroll: true }) } }} onClick={() => { setBusy(true); remove(rec).then(props.onGone, failed) }}>Remove it</button>
            <button type="button" onClick={() => back('remove')}>Keep it</button>
          </div>
        </div>
      ) : null}
      {line ? <p class="soc-err lib-line" role="alert">{line}</p> : null}
    </li>
  )
}

/** WEB-157: the two sheets, fetched at the press; and when the last backup was made (backup.ts), one line and never more than that. Said to be missing
 *  only where much would be lost. */
const MUCH = { recordings: 10, shared: 3 }
const lastBackup = (): number => { try { return Number(localStorage.getItem('pacer.backup')) || 0 } catch { return 0 } }
function Keep(props: { all: Kept[]; onDone: () => void; tracks: boolean; onTracks: () => void }) {
  const last = lastBackup(), { all } = props, [line, say] = useState('')
  // A backup that was dropped on the page (openFile.ts).
  useEffect(() => { addEventListener('pacer-restored', props.onDone); return () => removeEventListener('pacer-restored', props.onDone) }, [props.onDone])
  const press = (what: 'openBackup' | 'openRestore') => (e: MouseEvent) => { const b = e.currentTarget as HTMLElement; say(''); import('./BackupSheets').then((m) => m[what](b, props.onDone)).catch((err) => { console.error(err); say("This didn't load — check the connection and try again.") }) }
  return (
    <div class="lib-keep">
      <button type="button" aria-expanded={props.tracks} onClick={props.onTracks}>Your tracks…</button>
      <button type="button" onClick={press('openBackup')}>Back up…</button><button type="button" onClick={press('openRestore')}>Restore…</button>
      <span class="note">{last ? `Last backup: ${day(last)}.` : all.length >= MUCH.recordings || all.reduce((n, k) => n + k.shared.length, 0) >= MUCH.shared ? 'No backup yet: all of this is in this browser only, and a browser may clear it.' : ''}</span>
      {line ? <p class="soc-err" role="alert">{line}</p> : null}
    </div>
  )
}

/** The page's storage as the browser counts it: the app and the shared videos with it. */
const usage = () => navigator.storage?.estimate?.().then((e) => e.usage ?? 0, () => 0) ?? Promise.resolve(0)

export default function Library() {
  const page = useAsync(async () => {
    const all = await kept()
    // What an older build kept says only in its Session when it was driven: read before the list is ordered by it, once.
    for (const { rec } of all) if (rec.wall === undefined) await look(rec)
    return all
  }, [], 'still')
  const all = page.data
  const [files, setFiles] = useState<Record<string, Files>>({}), [used, setUsed] = useState(0), [, draw] = useState(0)
  const [gone, setGone] = useState<Removed | null>(null), [line, say] = useState('')
  const [v, setView] = useState({ ...view })
  const pick = (p: Partial<typeof view>) => { Object.assign(view, { rows: ROWS }, p); setView({ ...view }) }
  const undo = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!all) return
    let live = true
    void (async () => {
      for (const { rec } of all) { if (!live) return; await look(rec) }
      const n = await usage()
      if (live) { setUsed(n); draw((x) => x + 1) }
    })()
    return () => void (live = false)
  }, [all])
  // Another tab may have opened, named or removed one meanwhile.
  useEffect(() => {
    const on = () => { if (!document.hidden && !document.querySelector('.lib-name, .lib-remove')) void kept().then(page.set, () => {}) }
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  const seen = useRef(() => {})
  seen.current = () => void kept().then(page.set, () => {})
  useEffect(() => { const on = () => seen.current(); addEventListener('pacer-diary', on); return () => removeEventListener('pacer-diary', on) }, [])
  useEffect(() => { if (gone && !document.activeElement?.matches('input, select')) undo.current?.focus({ preventScroll: true }) }, [gone])

  const tracks = useMemo(() => [...new Set((all ?? []).map((k) => trackOf(k.rec)))].sort((a, b) => +(a === UNKNOWN) - +(b === UNKNOWN) || a.localeCompare(b)), [all])
  const track = tracks.includes(v.track) ? v.track : ''
  const words = v.text.toLowerCase().split(/\s+/).filter(Boolean)
  const has = ({ rec: r, shared }: Kept) => { const t = [nameOf(r), r.name, trackOf(r), day(drivenAt(r)), ...r.chapters.map((c) => c.name), summaryLine(r.diary), r.diary?.notes ?? '', shared.length ? 'shared' : ''].join(' ').toLowerCase(); return words.every((w) => t.includes(w)) }
  const rows = (all ?? []).filter((k) => (!track || trackOf(k.rec) === track) && (!v.sky || (v.sky === NO_RECORD ? !k.rec.diary : k.rec.diary?.conditions === v.sky)) && has(k)).sort(ORDERS[v.order][1])
  // One track's best laps are ranked among those of one layout and one way round, and only by those that count (WEB-172: the desktop's rule,
  // analysis/pbChart.ts); an unnamed track is many, so its laps are held to nothing.
  const named = track && track !== UNKNOWN ? track : '', here = named ? (all ?? []).filter((k) => k.rec.track === named) : [], pbs = here.map((k) => pbOf(k.rec))
  const bestFor = (r: SessionRecord): SessionRecord | undefined => { const id = bestOne(oneWay(pbs, named, pbOf(r).way)[0])?.id; return here.find((k) => k.rec.id === id)?.rec }
  const behind = ({ rec: r }: Kept): string => {
    const first = named && r.track === named && !pbOf(r).trust && r.fastestS !== null && here.length > 1 ? bestFor(r) : undefined
    if (!first) return ''
    if (r.id === first.id) return bothWays(pbs, named) && pbOf(r).way ? 'best this way' : 'best here'
    const s = known(r) ? r.lib!.shape : null, form = known(first) ? first.lib!.shape : null
    return s && form ? (layouts(form, s) === 'same' ? gap(r.fastestS! - first.fastestS!) : 'another layout') : ''
  }
  const like = ({ rec: r }: Kept): string => { const first = named && r.diary ? bestFor(r) : undefined; return first?.diary && first !== r ? likeForLike(r.diary, first.diary, pbOf(first).date) : '' }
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
  const bytes = (all ?? []).reduce((n, { rec: r }) => n + (r.cached && known(r) ? r.lib!.bytes : 0), 0)
  const again = () => kept().then(page.set, page.retry)
  return (
    <div class="soc-library">
      <header class="soc-head">
        <Heading title="Library" />
        <p class="note">Every recording you opened in this browser. Your video files are not copied or sent anywhere.</p>
      </header>
      {!all ? <div class="soc-skel map" aria-busy="true" aria-label="Loading your recordings" /> : (
        <>
          {all.length ? (
            <div class="soc-bar1 lib-bar">
              <input type="search" aria-label="Search recordings" placeholder="Search: name, track, day, file" value={v.text} onInput={(e) => pick({ text: e.currentTarget.value })} />
              <select aria-label="Track" value={track} onChange={(e) => pick({ track: e.currentTarget.value })}>
                <option value="">All tracks</option>
                {tracks.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <select aria-label="Conditions" value={v.sky} title="Only recordings you wrote down as this kind of day, or the ones with no session record yet. Pacer never looks the weather up." onChange={(e) => pick({ sky: e.currentTarget.value })}>
                <option value="">All conditions</option>
                {TAGS.map((t) => <option key={t} value={t}>{TAG_LABELS[t]}</option>)}
                <option value={NO_RECORD}>No record</option>
              </select>
              <select aria-label="Order" value={v.order} onChange={(e) => pick({ order: e.currentTarget.value as Order })}>
                {Object.entries(ORDERS).map(([k, [t]]) => <option key={k} value={k}>{t}</option>)}
              </select>
            </div>
          ) : null}
          <Keep all={all} onDone={() => void again()} tracks={v.tracks} onTracks={() => pick({ tracks: !v.tracks })} />
          {v.tracks ? <Later load={logbook} with={{ what: 'tracks' as const, recs: all.map((k) => k.rec), track: '', onDone: () => void again() }} /> : null}
          <div role="status">
            {gone ? (
              <p class="lib-gone">Removed {nameOf(gone.rec)}. Its video files are untouched.
                <button type="button" ref={undo} onClick={() => { putBack(gone).then(() => { say(''); setGone(null); void again() }, () => { setGone(null); say(`${nameOf(gone.rec)} couldn't be put back: open its files again.`); void again() }) }}>Undo</button></p>
            ) : line ? <p class="soc-err">{line}</p> : null}
          </div>
          {all.length ? (
            <p class="note lib-count"><b class="tnum">{rows.length < all.length ? `${rows.length} of ${plural(all.length, 'recording')}` : plural(all.length, 'recording')}</b>{bytes ? ` · ${size(bytes)} of laps and telemetry kept` : ''}{used ? ` · ${size(used)} used by Pacer in all, with the app and shared videos` : ''}</p>
          ) : (
            <div class="soc-empty"><p>No recordings here yet. Each one you open is listed, with its laps, its best lap and what you shared from it.</p><p><a class="soc-btn primary" href="#/analyse">Open a recording</a></p></div>
          )}
          {named ? <div class="lib-chart"><Later load={logbook} with={{ what: 'chart' as const, recs: here.map((k) => k.rec), track: named, onDone: () => void again() }} /></div> : null}
          {rows.length ? (
            <ul class="lib-list soc-panel" aria-label="Recordings">
              {drawn.map((k) => (
                <Row key={k.rec.id} k={k} files={files[k.rec.id]} open={k.rec.id === openId} behind={behind(k)} like={like(k)} many={all.length > 1}
                  onGone={(r) => { say(''); setGone(r); page.set(all.filter((x) => x.rec.id !== k.rec.id)); void kept() }}
                  onNamed={(title) => page.set(all.map((x) => { if (x !== k) return x; const { title: _t, ...rec } = x.rec; return { ...x, rec: title ? { ...rec, title } : rec } }))} />
              ))}
            </ul>
          ) : all.length ? <div class="soc-empty"><p>No recordings match{v.text.trim() ? ` “${v.text.trim()}”` : ''}{track ? ` at ${track}` : ''}{v.sky ? ` ${v.sky === NO_RECORD ? 'without a session record' : `written down as ${TAG_LABELS[v.sky]}`}` : ''}.</p><p><button type="button" onClick={() => pick({ text: '', track: '', sky: '' })}>Show all</button></p></div> : null}
          {drawn.length < rows.length ? <More more={() => pick({ rows: v.rows + ROWS })} /> : null}
        </>
      )}
    </div>
  )
}
