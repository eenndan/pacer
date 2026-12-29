// The way in with nothing chosen (WEB-212): my best against the record, who is just ahead of me, what I compared last, the closest fights here.
import { useEffect, useLayoutEffect } from 'preact/hooks'
import { lapLevel } from './level'
import { lapsOf } from '../community/reader'
import { lapTime } from '../app/format'
import { store } from '../app/store'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { Skeleton } from '../kit/controls'
import { DeltaPill, LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { isSample } from '../world/poster'
import { usePoster } from '../world/WorldPoster'
import { api } from '../social/api'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'
import { Later, useAsync } from '../social/ui'
import { nameOf } from './names'
import { openOne, openTwo, openVideo } from './pick'
import { clearest } from '../community/facts'
import { recents } from './storeLaps'
import { bestOfEach, friendLaps } from '../friends/letters'
import { myBestBeside, fromPost } from './storeLaps'
import { CardLink } from './PickCorner'
import { soon } from '../kit/soon'
import { goesOn } from './plainKept'
import Choices from '../friends/Choices'
import Ways from '../friends/Ways'
import './CompareStart.css'

/** Where every card here leads. */
soon(() => import('../pages/ComparePage'))

const drivers = () => import('../drivers/Way'), olds = () => import('./OldFilms')
interface Pair { ref: LapPost; own: LapPost }
const flat = <T,>(a: readonly (T | null | undefined)[]): T[] => a.filter((x): x is T => x != null)

async function pairs(): Promise<{ mine: Pair[]; ahead: Pair[]; last: Pair[]; close: Pair[]; friends: Pair[] }> {
  const me = await api.me(), [pages, book, learn] = await Promise.all([me ? api.trackPages() : Promise.resolve([]), api.recordBook(), me ? api.learnFrom().catch(() => null) : null])
  const mine = flat(await Promise.all(pages.map(async (t): Promise<Pair | null> => {
    const [own] = await api.myLaps(t.track.id, { limit: 1 }).catch(() => [])
    if (!own) return null
    const board = await api.leaderboard(t.track.id, { vehicleClass: own.vehicleClass }), ref = board.find((e) => e.post.author.id !== own.author.id)?.post
    return ref ? { ref, own } : null
  }))).sort((a, b) => b.own.createdAt - a.own.createdAt)
  const best = learn ? await api.post(learn.mine.id).catch(() => null) : null
  const ahead = learn && best ? learn.laps.filter((l) => l.post.id !== mine[0]?.ref.id || learn.laps.length === 1).map((l): Pair => ({ ref: l.post, own: best })) : []
  const kept = recents().filter((r) => !r.ids.some((i) => /^(open-|rec:)/.test(i))).slice(0, 6), found = await lapsOf(kept.flatMap((r) => r.ids.slice(0, 2)))
  const last = flat(kept.map((r): Pair | null => { const [ref, own] = r.ids.map((i) => found.get(i)); return ref && own ? { ref, own } : null })).filter((p, i, all) => all.findIndex((x) => x.ref.id === p.ref.id && x.own.id === p.own.id) === i)
  const tight = book.flatMap((t) => t.classes.flatMap((c) => (c.marginS !== null && c.marginS >= 0.15 ? [{ id: t.track.id, c }] : []))).sort((a, b) => a.c.marginS! - b.c.marginS!).slice(0, 7)
  const close = flat(await Promise.all(tight.map(async ({ id, c }): Promise<Pair | null> => { const [a, b] = await api.leaderboard(id, { vehicleClass: c.vehicleClass }); return a && b ? { ref: a.post, own: b.post } : null })))
  // What friends sent (WEB-229), each against my best there, shared or not.
  const friends = flat(await Promise.all(bestOfEach(await friendLaps()).sort((a, b) => b.createdAt - a.createdAt).slice(0, 8).map(async (ref): Promise<Pair | null> => { const own = await myBestBeside(fromPost(ref)); return own ? { ref, own: own.post } : null })))
  // With no lap of the reader's own the page opens on the first of these: one with an answer.
  if (!mine.length && !friends.length) {
    const far = close.filter((p) => p.own.lapTimeS - p.ref.lapTimeS >= 0.4), first = await clearest([...far, ...close.filter((p) => !far.includes(p))].map((p) => [p.own, p.ref] as const), close.length).catch(() => null), i = close.findIndex((p) => p.own === first?.[0])
    if (i > 0) close.unshift(...close.splice(i, 1))
  }
  const both = (p: Pair) => [p.ref.id, p.own.id].sort().join(' '), shown = new Set([...mine, ...ahead].map(both))
  return { friends, mine, ahead, last, close: close.filter((p) => !shown.has(both(p))) }
}

function Half(props: { post: LapPost; slot: 0 | 1 }) {
  const { post, slot } = props, drawn = usePoster(post, '1:1'), poster = post.media?.posterUrl ?? drawn
  return <span class="cv-half" data-slot={slot}>{poster ? <img src={poster} alt="" loading="lazy" decoding="async" /> : <TrackArt line={post.trace} zoom={1.1} />}</span>
}
function PairCard(props: { pair: Pair; big?: boolean }) {
  const { pair: { ref, own }, big } = props, name = `${nameOf(own)} and ${nameOf(ref)} at ${ref.track.name}`
  const side = (p: LapPost, slot: 0 | 1) => <span class="cv-side" data-slot={slot}><Avatar user={p.author} size={big ? 40 : 28} /><span><b>{nameOf(p)}</b><LapTime s={p.lapTimeS} /></span></span>
  return (
    <a class={`cv-card ${big ? 'big' : ''}`} href={to.compare(ref.id, own.id)} aria-label={`Compare ${name}${isSample(ref) || isSample(own) ? ', sample' : ''}`}>
      <span class="cv-pic" data-theme="dark"><Half post={ref} slot={0} /><Half post={own} slot={1} /><span class="cv-scrim" />{side(ref, 0)}{side(own, 1)}<DeltaPill s={own.lapTimeS - ref.lapTimeS} level={lapLevel(own, ref)} size={big ? 'l' : 'm'} class="cv-gap" /></span>
      <span class="cv-foot"><b>{ref.track.name}</b><small>{ref.vehicleClass === own.vehicleClass ? ref.vehicleClass : `${own.vehicleClass} v ${ref.vehicleClass}`}{/* On the card it is of: beside the title it was asked whose laps are made up (SRV-101) */}{isSample(ref) || isSample(own) ? ' · Sample' : ''}</small></span>
    </a>
  )
}
export default function CompareStart() {
  useLayoutEffect(() => { document.title = 'Compare — Pacer'; document.querySelector<HTMLElement>('.cv h1')?.focus({ preventScroll: true }) }, [])
  // A video without telemetry that was opened as a recording (WEB-307).
  useEffect(() => { const { session, files, plain = [] } = store.get(); if (session?.videoOnly && location.hash.endsWith('?video')) openOne((x) => openVideo(x, [...files, ...plain].map((f) => f.file))) }, [])
  const got = useAsync(pairs, []), d = got.data, hero = d ? d.friends[0] ?? d.mine[0] ?? d.close[0] : null
  const row = (title: string, all: Pair[]) => (all.length ? <section class="cv-row"><h2 class="k-head">{title}</h2><div class="cv-strip">{all.map((p) => <PairCard key={`${p.ref.id} ${p.own.id}`} pair={p} />)}</div></section> : null)
  return (
    <div class="k-page cv">
      <header class="k-top">
        <h1 class="k-title" tabIndex={-1}>Compare</h1>
        <span class="cv-do"><CardLink /><button type="button" class="k-btn primary" onClick={() => openTwo((a, b) => { location.hash = to.compare(...(a.post.lapTimeS <= b.post.lapTimeS ? [a.key, b.key] : [b.key, a.key])) })}><Icon name="plus" size={20} />Pick two laps</button></span>
      </header>
      <Later quiet load={drivers} with={{ at: undefined }} />
      {goesOn().length ? <Later quiet load={olds} with={{}} /> : null}
      <Ways />
      {got.error ? <p class="k-meta">{got.error} <button type="button" class="k-btn small" onClick={got.retry}>Try again</button></p> : null}
      {!d ? <><Skeleton ratio="16 / 7" radius={18} /><div class="cv-strip">{[0, 1, 2, 3].map((i) => <span key={i} class="cv-card"><Skeleton ratio="4 / 3" radius={18} /></span>)}</div></> : <>
        {d.mine[0] || d.friends[0] ? null : <Choices few={4} lone bare head={(x) => <h2 class="k-head">Your {lapTime(x.post.lapTimeS)}{x.local ? '' : ` at ${x.post.track.name}`}</h2>} />}
        {hero ? <section class="cv-hero"><h2 class="k-head">{hero === d.friends[0] ? `You and ${hero.ref.author.name}` : d.mine[0] ? (hero.ref.lapTimeS <= hero.own.lapTimeS ? 'You against the record' : 'You and who is next') : 'The record and who is after it'}</h2><PairCard pair={hero} big /></section> : null}
        {row('Friends', d.friends.slice(1))}
        {hero === d.friends[0] ? row('You against the record', d.mine.slice(0, 1)) : null}
        {row('Just ahead of you', d.ahead)}
        {row('Your last comparisons', d.last)}
        {row('Your other tracks', d.mine.slice(1))}
        {row('Close fights', d.close.filter((p) => p !== hero))}
      </>}
    </div>
  )
}
