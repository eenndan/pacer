// Search (WEB-105; anew in WEB-216): what was looked for before and who might be worth it while nothing is typed; then drivers, tracks, laps,
// clubs and collections, as it is typed.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { lapTime, metres } from '../app/format'
import { shelf } from '../community/api/collections'
import { lapsOf, reader, withLaps } from '../community/reader'
import { collection } from '../community/store'
import type { ShelfPage } from '../community/types'
import { useLive } from '../community/use'
import { Avatar } from '../kit/Avatar'
import { Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { outlineArt } from '../boards/lines'
import { TrackPic } from '../boards/TrackPic'
import { found as named } from '../boards/few'
import type { Found as Named } from '../boards/rows'
import { Shelf } from './CollectionList'
import type { Club, LapPost, Track } from './contracts'
import { DriverCard, suggested } from './Explore'
import { onGone, spared, standing } from './gone'
import { clubsPage } from './lists'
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

type Found = Named & { /** What it is the answer to. */ q: string; laps: LapPost[]; clubs: Club[]; sets: ShelfPage }
async function find(text: string): Promise<Found> {
  const [found, r, clubs, sets] = await Promise.all([named(text), import.meta.env.VITE_ONLINE && text.trim() ? reader({ text: text.trim().slice(0, 80) }) : withLaps(), clubsPage(text, null), shelf(text, null)]), hit = (...w: string[]) => Math.max(...w.map((x) => matches(x, text)))
  const laps = r.posts.filter((p) => !r.muted(p.author.id) && hit(p.caption, p.track.name, p.author.name, p.author.handle, p.vehicleClass, p.conditions) > 0).slice(0, 9), whole = await lapsOf(laps.map((p) => p.id), r)
  return { ...found, q: text, laps: laps.flatMap((p) => whole.get(p.id) ?? []), clubs: clubs.items.slice(0, 5), total: found.total + clubs.total, sets }
}

const Row = (props: { href: string; pic: ComponentChildren; title: string; line: string; keep: Omit<Recent, 'at' | 'id' | 'title' | 'line'> }) => (
  <a class="sch-row" href={props.href} onClick={() => went({ id: props.href, title: props.title, line: props.line, ...props.keep })}>{props.pic}<span><b>{props.title}</b><span class="k-meta">{props.line}</span></span></a>
)
const Line = ({ of }: { of: Track }) => <span class="sch-pic"><TrackPic track={of} line={outlineArt(of)} ratio="1:1" /></span>

function People() {
  const who = useAsync(suggested, [], 'still')
  return !who.data ? <Skeleton h={236} radius={18} /> : who.data.length ? <section aria-labelledby="sch-who"><h2 id="sch-who">Suggested for you <span class="k-chip tag">Sample drivers</span></h2><ul class="dcs">{who.data.slice(0, 12).map((s) => <DriverCard key={s.profile.user.id} of={s} />)}</ul></section> : null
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

/** It is looked for once the letters rest so long, ms: on a slow phone the answer to each was drawn between the next two, and those waited a third of a second to be seen (SRV-96). */
const REST = 200

export default function Search(props: { q: string }) {
  const [text, setText] = useState(props.q), [want, look] = useState(props.q.trim()), wrote = useRef<string | null>(null), rest = useRef(0), due = useRef<(() => void) | null>(null), [found, set] = useState<Found | null>(null), [error, say] = useState<string | null>(null), [turn, again] = useState(0), field = useRef<HTMLInputElement>(null), asked = text.trim() ? want : ''
  // The address follows the typing (one entry of the history, not one a letter), and Back the address.
  // What was put there from here comes back a moment later, when more may have been typed: that is no Back, and took the last letter away.
  useEffect(() => { if (props.q === wrote.current) return; wrote.current = null; if (props.q !== text.trim()) { clearTimeout(rest.current); due.current = null; setText(props.q); look(props.q.trim()) } }, [props.q])
  useEffect(() => () => clearTimeout(rest.current), [])
  useEffect(() => {
    let live = true
    say(null)
    if (!asked) return set(null)
    standing(() => find(asked)).then((r) => live && set(r), (e) => live && say(lineOf(e)))
    return () => void (live = false)
  }, [asked, turn])
  useLayoutEffect(() => onGone((gone) => { set((was) => was && spared(was, gone)!); again((n) => n + 1) }), [])
  useLayoutEffect(() => field.current?.focus(), [])
  const type = (v: string) => {
    setText(v)
    clearTimeout(rest.current)
    const go = (due.current = () => { due.current = null; const q = v.trim(); look(q); if (/^#\/search/.test(location.hash) && location.hash !== to.search(q)) { wrote.current = q; location.replace(to.search(q)) } })
    if (v.trim()) rest.current = window.setTimeout(go, REST); else go()
  }
  const n = found ? found.total + found.laps.length + found.sets.total : 0
  // The same drawing as long as nothing else was found: a letter draws its field alone.
  const below = useMemo(() => (
    <>
      {error ? <Failed line={error} retry={() => again((x) => x + 1)} /> : !asked ? <Before /> : !found ? <Skeleton h={200} /> : (
        <>
          <div class={`sch-found ${!(found.laps.length + found.sets.items.length) ? '' : found.drivers.length + found.tracks.length + found.clubs.length > 3 ? 'two' : 'few'}`}>
          <div class="sch-names">
          {found.drivers.length ? <section aria-labelledby="sch-d"><h2 id="sch-d">Drivers</h2>{found.drivers.map(({ user, stats, isMe }) => <Row key={user.id} href={to.user(user.handle)} title={user.name} line={`@${user.handle} · ${plural(stats.laps, 'lap')}${isMe ? ' · you' : ''}`} keep={{ seed: user.avatarSeed }} pic={<Avatar user={user} size={44} />} />)}</section> : null}
          {found.tracks.length ? <section aria-labelledby="sch-t"><h2 id="sch-t">Tracks</h2>{found.tracks.map(({ track, record, laps }) => <Row key={track.id} href={to.track(track.id)} title={track.name} line={`${metres(track.lengthM)} · ${plural(laps, 'lap')}${record ? ` · record ${lapTime(record.lapTimeS)}` : ''}`} keep={{}} pic={<Line of={track} />} />)}</section> : null}
          {found.clubs.length ? <section aria-labelledby="sch-c"><h2 id="sch-c">Clubs</h2>{found.clubs.map((c) => <Row key={c.id} href={to.club(c.id)} title={c.name} line={plural(c.members, 'member')} keep={{}} pic={<span class="sch-pic icon"><Icon name="users" /></span>} />)}</section> : null}
          </div>
          <div class="sch-pics">
          {found.laps.length ? <section aria-labelledby="sch-l"><h2 id="sch-l">Laps</h2><Grid label="Laps">{found.laps.map((p) => <Tile key={p.id} post={p} by />)}</Grid></section> : null}
          <Shelf key={found.q} id="sch-s" q={found.q} first={found.sets} />
          </div>
          </div>
          {n ? <p class="soc-sr" role="status">{plural(n, 'result')}</p> : <div role="status"><Empty icon="magnifying-glass" title={`Nothing found for “${found.q}”`} /></div>}
          {n ? null : <People />}
        </>
      )}
    </>
  ), [asked, found, error])
  // Something is pressed before they rest: the address has all the letters, for Back.
  const now = () => { clearTimeout(rest.current); due.current?.() }
  return (
    <div class="sch" onClickCapture={now}>
      <Heading title="Search" class="soc-sr" />
      <div class="sch-field"><Icon name="magnifying-glass" size={20} /><input ref={field} type="search" aria-label="Search drivers, tracks and laps" placeholder="Drivers, tracks, laps" value={text} onInput={(e) => type(e.currentTarget.value)} autocomplete="off" spellcheck={false} />
        {text ? <button type="button" class="k-icon-btn" aria-label="Clear" onClick={() => { type(''); field.current?.focus() }}><Icon name="x" size={18} /></button> : null}</div>
      {below}
    </div>
  )
}
