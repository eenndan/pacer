// Search (WEB-105; anew in WEB-216): what was looked for before and who might be worth it while nothing is typed; then drivers, tracks, laps,
// clubs and collections, as it is typed.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { lapTime, metres } from '../app/format'
import { collections } from '../community/api/collections'
import { lapsOf, reader } from '../community/reader'
import { collection } from '../community/store'
import type { Collection } from '../community/types'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { outlineArt } from '../boards/lines'
import { TrackPic } from '../boards/TrackPic'
import { api } from './api'
import { CollectionCard } from './CollectionList'
import type { Club, LapPost, SearchResults, Track } from './contracts'
import { DriverCard, suggested } from './Explore'
import { onGone, spared, standing } from './gone'
import { matches } from './maths'
import { to } from './routes'
import './search.css'
import { Grid, Tile } from './Tile'
import { Failed, Heading, lineOf, plural, useAsync } from './ui'

interface Recent { id: string; title: string; line: string; at: number; seed?: number }
/** This browser's own note, in no backup. */
const recent = collection<Recent>('~recent')
const KEEP = 8
const went = (r: Omit<Recent, 'at'>): void => void recent.put({ ...r, at: Date.now() }).then(() => recent.list()).then((all) => recent.remove(...all.sort((a, b) => b.at - a.at).slice(KEEP).map((x) => x.id))).catch(() => {})

type Found = SearchResults & { laps: LapPost[]; clubs: Club[]; sets: Collection[] }
async function find(text: string): Promise<Found> {
  const [found, r, clubs, sets] = await Promise.all([api.search(text), import.meta.env.VITE_ONLINE && text.trim() ? reader({ text: text.trim().slice(0, 80) }) : reader(), api.clubs(), collections()]), hit = (...w: string[]) => Math.max(...w.map((x) => matches(x, text)))
  const laps = r.posts.filter((p) => !r.muted(p.author.id) && hit(p.caption, p.track.name, p.author.name, p.vehicleClass, p.conditions) > 0).slice(0, 9), whole = await lapsOf(laps.map((p) => p.id), r)
  return { ...found, laps: laps.flatMap((p) => whole.get(p.id) ?? []), clubs: clubs.filter((c) => hit(c.name) > 0), sets: sets.filter((c) => hit(c.title, c.about) > 0) }
}

const Row = (props: { href: string; pic: ComponentChildren; title: string; line: string; keep: Omit<Recent, 'at' | 'id' | 'title' | 'line'> }) => (
  <a class="sch-row" href={props.href} onClick={() => went({ id: props.href, title: props.title, line: props.line, ...props.keep })}>{props.pic}<span><b>{props.title}</b><span class="k-meta">{props.line}</span></span></a>
)
const Line = ({ of }: { of: Track }) => <span class="sch-pic"><TrackPic track={of} line={outlineArt(of)} ratio="1:1" /></span>

function People() {
  const who = useAsync(suggested, [], 'still')
  return !who.data ? <Skeleton h={236} radius={18} /> : who.data.length ? <section aria-labelledby="sch-who"><h2 id="sch-who">Suggested for you {import.meta.env.VITE_ONLINE ? null : <span class="k-chip tag">Sample drivers</span>}</h2><ul class="dcs">{who.data.slice(0, 12).map((s) => <DriverCard key={s.profile.user.id} of={s} />)}</ul></section> : null
}
function Before() {
  const old = useLive(() => recent.list().then((all) => all.sort((a, b) => b.at - a.at)), [], ['~recent'])
  return (
    <>
      {old.data?.length ? (
        <section aria-labelledby="sch-old"><h2 id="sch-old">Recent<button type="button" class="k-btn small" onClick={() => void recent.remove(...old.data!.map((r) => r.id))}>Clear</button></h2>
          {old.data.map((r) => <div key={r.id} class="sch-old"><Row href={r.id} title={r.title} line={r.line} keep={r.seed === undefined ? {} : { seed: r.seed }} pic={r.seed === undefined ? <span class="sch-pic icon"><Icon name="clock" /></span> : <Avatar user={{ name: r.title, avatarSeed: r.seed }} size={44} />} />
            <button type="button" class="k-icon-btn" aria-label={`Forget ${r.title}`} onClick={() => void recent.remove(r.id)}><Icon name="x" size={18} /></button></div>)}</section>
      ) : null}
      <People />
    </>
  )
}

export default function Search(props: { q: string }) {
  const [text, setText] = useState(props.q), [found, set] = useState<Found | null>(null), [error, say] = useState<string | null>(null), [turn, again] = useState(0), field = useRef<HTMLInputElement>(null), asked = text.trim()
  // The address follows the typing (one entry of the history, not one a letter), and Back the address.
  useEffect(() => { if (props.q !== text.trim()) setText(props.q) }, [props.q])
  useEffect(() => {
    let live = true
    say(null)
    if (!asked) return set(null)
    standing(() => find(asked)).then((r) => live && set(r), (e) => live && say(lineOf(e)))
    return () => void (live = false)
  }, [asked, turn])
  useLayoutEffect(() => onGone((gone) => { set((was) => was && spared(was, gone)!); again((n) => n + 1) }), [])
  useEffect(() => field.current?.focus(), [])
  const type = (v: string) => { setText(v); location.replace(to.search(v.trim())) }
  const n = found ? found.drivers.length + found.tracks.length + found.laps.length + found.clubs.length + found.sets.length : 0
  return (
    <div class="sch">
      <Heading title="Search" class="soc-sr" />
      <div class="sch-field"><Icon name="magnifying-glass" size={20} /><input ref={field} type="search" aria-label="Search drivers, tracks and laps" placeholder="Drivers, tracks, laps" value={text} onInput={(e) => type(e.currentTarget.value)} autocomplete="off" spellcheck={false} />
        {text ? <button type="button" class="k-icon-btn" aria-label="Clear" onClick={() => { type(''); field.current?.focus() }}><Icon name="x" size={18} /></button> : null}</div>
      {error ? <Failed line={error} retry={() => again((x) => x + 1)} /> : !asked ? <Before /> : !found ? <Skeleton h={200} /> : (
        <>
          <div class={`sch-found ${!(found.laps.length + found.sets.length) ? '' : found.drivers.length + found.tracks.length + found.clubs.length > 3 ? 'two' : 'few'}`}>
          <div class="sch-names">
          {found.drivers.length ? <section aria-labelledby="sch-d"><h2 id="sch-d">Drivers</h2>{found.drivers.slice(0, 6).map(({ user, stats, isMe }) => <Row key={user.id} href={to.user(user.handle)} title={user.name} line={`@${user.handle} · ${plural(stats.laps, 'lap')}${isMe ? ' · you' : ''}`} keep={{ seed: user.avatarSeed }} pic={<Avatar user={user} size={44} />} />)}</section> : null}
          {found.tracks.length ? <section aria-labelledby="sch-t"><h2 id="sch-t">Tracks</h2>{found.tracks.slice(0, 6).map(({ track, record, laps }) => <Row key={track.id} href={to.track(track.id)} title={track.name} line={`${metres(track.lengthM)} · ${plural(laps, 'lap')}${record ? ` · record ${lapTime(record.lapTimeS)}` : ''}`} keep={{}} pic={<Line of={track} />} />)}</section> : null}
          {found.clubs.length ? <section aria-labelledby="sch-c"><h2 id="sch-c">Clubs</h2>{found.clubs.slice(0, 5).map((c) => <Row key={c.id} href={to.club(c.id)} title={c.name} line={plural(c.members, 'member')} keep={{}} pic={<span class="sch-pic icon"><Icon name="users" /></span>} />)}</section> : null}
          </div>
          <div class="sch-pics">
          {found.laps.length ? <section aria-labelledby="sch-l"><h2 id="sch-l">Laps</h2><Grid label="Laps">{found.laps.map((p) => <Tile key={p.id} post={p} by />)}</Grid></section> : null}
          {found.sets.length ? <section aria-labelledby="sch-s"><h2 id="sch-s">Collections</h2><div class="col-shelf">{found.sets.map((c) => <CollectionCard key={c.id} of={c} by />)}</div></section> : null}
          </div>
          </div>
          {n ? <p class="soc-sr" role="status">{plural(n, 'result')}</p> : <div role="status"><Empty icon="magnifying-glass" title={`Nothing found for “${asked}”`} /></div>}
          {n ? null : <People />}
        </>
      )}
    </div>
  )
}
