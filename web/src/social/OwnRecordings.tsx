// WEB-289: my recordings where the social pages speak of me. They are in this browser and nobody else sees them, which is said once, with a lock: the last
// session on Home, all of them on my page, and how they went at each track under Progress. The library has everything else (Library.tsx).
import { bestOne, bothWays, wayWord } from '../analysis/pbChart'
import { onShared, tokenOf } from './mine'
import { drivenAt, type Kept, kept, look, pbOf } from './libraryWork'
import { artOf, Poster } from './LibraryCard'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { toast } from '../kit/toast'
import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { nameOf, trackAt, type SessionRecord, unsure } from '../store/sessions'
import { usePlace, useStore } from '../app/store'
import { ago } from '../kit/time'
import './ownRecordings.css'
import { to } from './routes'
import { day, Later, lineOf, plural, useAsync } from './ui'

const logbook = () => import('./Logbook')
const timed = (k: Kept): boolean => k.rec.fastestN !== null && !k.rec.driver
const newest = (a: Kept, b: Kept): number => drivenAt(b.rec) - drivenAt(a.rec)
const lapsIn = (all: readonly Kept[]): number => all.reduce((n, k) => n + k.rec.lapCount, 0)
/** Asked again when a recording opened here has been kept, or a lap of one was shared. */
const useKept = () => { const pb = useStore((x) => x.pb), late = useStore((x) => x.late), [out, count] = useState(0); useEffect(() => { let on = true; const again = () => { if (on && !document.hidden) count((n) => n + 1) }; onShared(again); document.addEventListener('visibilitychange', again); return () => { on = false; document.removeEventListener('visibilitychange', again) } }, []); return useAsync(async () => (await kept()).sort(newest), [pb, late, out], 'still') }
const Mine = () => <span class="own-only" title="In this browser alone: nobody sees them until you share a lap"><Icon name="lock-simple" size={14} />Only you</span>

/** Its best lap beside the one there is most to say about: a quicker driver here, my best before it, my usual lap. */
async function against(k: Kept): Promise<string> {
  const key = `rec:${k.token}.${k.rec.fastestN}`, { besides, slotOf } = await import('../compare/storeLaps'), x = await slotOf(key)
  if (!x) return to.compare(key)
  const pair = x.post.track.id ? await besides(x) : [x]
  if (pair.length > 1) return to.compare(...pair.map((p) => p.key))
  const one = (await (await import('../friends/choose')).choicesFor(x))[0]?.slot
  return !one ? to.compare(key) : one.post.lapTimeS <= x.post.lapTimeS ? to.compare(one.key, key) : to.compare(key, one.key)
}

/** SRV-100: a recording that was pressed opens; it led to the library, where it had to be pressed once more. */
const openIt = (rec: SessionRecord): Promise<unknown> => import('./Library').then((m) => m.openKept(rec, (line) => { if (line) toast(line, { bad: true }) })).catch((e) => { console.error(e); toast(`${nameOf(rec)} didn't open. Try again`, { bad: true }) })
/** The open recording where it is one of them, else the last one driven. `none`: with nothing kept. */
export function LastSession(props: { none: ComponentChildren }) {
  const { data } = useKept(), [busy, hold] = useState(false), [opening, setOpening] = useState(false), up = useStore((x) => (x.demo ? null : x.session)), open = up && data?.find((x) => timed(x) && x.token === tokenOf(up)), k = open ?? data?.find(timed), place = usePlace(up)
  // Its line is read off the recording once, after the card is there.
  useAsync(async () => { if (k && !artOf(k.rec)) { await look(k.rec); return true } return false }, [k?.rec.id, k?.rec.savedAt], 'still')
  if (!k || (up && !open)) return <>{data ? props.none : null}</>   // one that is open and not kept has the way back to it
  const { rec } = k, at = trackAt(rec) ?? (open ? place : 'My track'), href = open ? '#/analyse' : '#/library', opens = (e: MouseEvent) => { if (open || e.ctrlKey || e.metaKey) return; e.preventDefault(); if (!opening) { setOpening(true); void openIt(rec).finally(() => setOpening(false)) } }, art = artOf(rec), go = () => { hold(true); void against(k).then((h) => (location.hash = h), (e) => toast(lineOf(e), { bad: true })).finally(() => hold(false)) }
  return (
    <section class="own-last" aria-labelledby="own-last">
      <a class="own-art" data-theme="dark" href={href} onClick={opens} tabIndex={-1} aria-hidden="true">{art ? <TrackArt line={art} /> : <Icon name="flag-checkered" size={28} />}</a>
      <div class="own-what"><h2 id="own-last"><a class="own-open-it" href={href} onClick={opens} aria-busy={opening}>{opening ? 'Opening…' : 'Your last recording'}</a></h2><p class="own-time"><LapTime s={rec.fastestS} size="m" /></p>
        <p class="k-meta">{[at, plural(rec.lapCount, 'lap'), ago(drivenAt(rec))].join(' · ')}</p>{k.shared.length ? <span class="own-only"><Icon name="share-network" size={14} />{plural(k.shared.length, 'lap')} shared</span> : <Mine />}</div>
      <button type="button" class="k-btn small primary" disabled={busy} onClick={go}><Icon name="square-split-horizontal" size={18} />Compare<Icon name="caret-right" size={16} /></button>
    </section>
  )
}

/** On my page, over what I shared. */
export function OwnRecordings() {
  const { data: all } = useKept()
  useAsync(async () => { for (const k of (all ?? []).slice(0, 4)) if (!artOf(k.rec)) await look(k.rec); return all?.length ?? 0 }, [all], 'still')
  if (!all?.length) return null
  return (
    <section class="own-recs" aria-labelledby="own-h">
      <h2 class="k-head" id="own-h">Your recordings<Mine /><a class="k-btn small" href="#/library">Library</a></h2>
      <p class="k-meta">{plural(all.length, 'recording')} · {plural(lapsIn(all), 'lap')}</p>
      <ul>{all.slice(0, 4).map((k) => <li key={k.rec.id}><a class="lib-poster" href="#/library" onClick={(e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); void openIt(k.rec) }} aria-label={`Open ${nameOf(k.rec)}, best lap ${k.rec.fastestS?.toFixed(3) ?? 'none'}`}><Poster rec={k.rec} /></a></li>)}</ul>
    </section>
  )
}
/** Under Progress: each track that my recordings know by its name, the best of each session there. */
export default function OwnProgress(props: { /** Nothing is shared: what to say with no recording either. */ alone: boolean; none: () => ComponentChildren }) {
  const { data: all } = useKept()
  if (!all) return null
  const good = all.filter((k) => timed(k) && !unsure(k.rec) && k.rec.track), by = new Map<string, SessionRecord[]>()
  for (const { rec } of good) by.set(rec.track!, [...(by.get(rec.track!) ?? []), rec])
  const open = all.filter((k) => timed(k) && !by.has(k.rec.track ?? '')), at = [...new Set(open.map((k) => trackAt(k.rec)))]
  if (!by.size && !open.length) return <>{props.alone ? props.none() : null}</>
  return (
    <section class="own-recs" aria-labelledby="own-p">
      <h2 class="k-head" id="own-p">From your recordings<Mine /></h2>
      {[...by].map(([track, recs]) => <OnTrack key={track} track={track} recs={recs} all={all} />)}
      {open.length ? <p class="own-open"><span>{open.length === 1 ? 'One session is' : `${open.length} sessions are`} {at.length === 1 && at[0] ? `at ${at[0]}, timed by a start line that Pacer guessed. Confirm the line on the recording and it counts here.` : 'on a track with no name yet. Name it and it counts here.'}</span>{at.length === 1 && at[0] ? <a class="k-btn small" href="#/library">Library</a> : <button type="button" class="k-btn small" onClick={() => void import('../app/nameIt').then((m) => m.nameIt(open.sort(newest)[0]!.rec)).catch(console.error)}>Name it</button>}</p> : null}
    </section>
  )
}
function OnTrack(props: { track: string; recs: SessionRecord[]; all: Kept[]; way?: number }) {
  // Each way round is a track of its own, and only a lap whose time can be trusted is a best: the library's own rules.
  const [whole, setWhole] = useState(false)
  const { track } = props, pbs = props.recs.map(pbOf), way = props.way ?? 0
  if (!way && bothWays(pbs, track)) return <>{[1, -1].map((w) => <OnTrack key={w} {...props} way={w} recs={props.recs.filter((_, i) => pbs[i]!.way === w)} />)}</>
  const recs = props.recs, top = bestOne(pbs)?.id, best = recs.find((r) => r.id === top), key = (r: SessionRecord) => { const k = props.all.find((x) => x.rec === r)!; return `${k.token}.${r.fastestN}` }
  return (
    <div class="own-track">
      {recs.length > 1 ? null : <h3>{track}{way ? `, ${wayWord(way)}` : ''}</h3>}{/* the chart says it */}
      {recs.length > 1 ? <Later key={recs.length} load={logbook} with={{ what: 'chart' as const, recs, track, onDone: () => {} }} /> : null}
      <ul class="own-rows">{recs.slice(0, whole ? undefined : 12).map((r) => (
        <li key={r.id}><button type="button" class="own-open-it" aria-label={`Open ${day(drivenAt(r))}, ${plural(r.lapCount, 'lap')}`} onClick={() => void openIt(r)}><b>{day(drivenAt(r))}</b><small>{plural(r.lapCount, 'lap')}</small></button><LapTime s={r.fastestS} />
          {recs.length < 2 ? null : !best || r === best ? <span class="own-best">{best ? 'Best' : ''}</span> : !r.cached || !best.cached ? null : <a class="k-btn small" href={to.mine(key(best), key(r))} aria-label={`Compare ${day(drivenAt(r))} with your best`}>Compare</a>}</li>
      ))}</ul>
      {recs.length > 12 && !whole ? <button type="button" class="k-btn small" onClick={() => setWhole(true)}>All {recs.length} runs</button> : null}
      {recs.length > 1 ? null : <p class="k-meta">Drive here again and this shows what changed.</p>}
    </div>
  )
}
