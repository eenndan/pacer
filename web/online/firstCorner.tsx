// "Where can I get quicker?" for who has a time on paper and no camera (SRV-101, web/docs/walks/2026-12-30-beginner.md): one corner of the club's home track, out of others' laps, and what is taught to everybody who begins.
// Of the reader nothing is known, and it says so. Fetched when it is asked for: thirty laps are too much for a page that stands in the pit lane.
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { placed } from '../src/boards/Kings'
import { FEW, firstCorner } from '../src/clubs/firstCorner'
import { pageArt } from '../src/boards/lines'
import { BEST, cornerTimes, type TrackCorner } from '../src/community/api/corners'
import { Said } from '../src/kit/Said'
import { Skeleton } from '../src/kit/controls'
import { type ArtLine, TrackArt, placeOf } from '../src/kit/TrackArt'
import type { TrackPage, VehicleClass } from '../src/social/contracts'
import { api } from '../src/social/api'
import { clubTop } from '../src/social/lists'
import { to } from '../src/social/routes'
import { Failed, nth, useAsync } from '../src/social/ui'
import { who } from './seen'
import '../src/boards/kings.css'
import './firstCorner.css'

interface Is { page: TrackPage | null; /** So many drivers' laps could be held against each other. */ drivers: number; /** There may be more, slower ones: a few of those asked could not be held against the rest. */ full?: boolean; cls?: VehicleClass; corner?: TrackCorner; all?: TrackCorner[]; ms?: number; last?: boolean; /** The reader has a lap among them. */ own?: boolean }
/** The track at once, for its map: it is there while the laps are still on their way. Its classes and not the club's: who types a race by hand may have nobody who ever filmed. */
const pageOf = async (club: string): Promise<{ page: TrackPage | null }> => { const c = await clubTop(club), id = c.homeTrack?.id ?? c.boards[0]?.track.id; return { page: id ? await api.track(id) : null } }
async function find({ page }: { page: TrackPage | null }): Promise<Is> {
  let is: Is = { page, drivers: 0 }
  // In the order of the classes, karts for hire first. Where too few drive in one, the next is asked.
  for (const cls of page?.classes ?? []) {
    const t = await cornerTimes(page!.track, cls), had = new Set<string>(), on = t.laps.flatMap((p, i) => (p.conditions !== 'Dry' || had.has(p.author.id) || !t.ms[i] ? [] : (had.add(p.author.id), [i])))
    if (on.length <= is.drivers) continue
    const first = firstCorner(on.map((i) => t.ms[i]!))
    is = { page, drivers: on.length, full: t.laps.length >= 0.8 * BEST, cls, own: had.has(who()), ...(first ? { corner: t.corners[first.k]!, all: t.corners, ms: first.ms, last: first.k === t.corners.length - 1 } : {}) }
    if (on.length >= FEW) break
  }
  return is
}

/** The whole track, with where the lap begins and the one corner; the others by their numbers, to count by: with that one alone two of two did not know which bends count. */
function Where({ line, c, all, name }: { line: ArtLine; c: TrackCorner; all: TrackCorner[]; name: string }) {
  const box = useRef<HTMLDivElement>(null), [size, set] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => { const ro = new ResizeObserver(([e]) => set({ w: e!.contentRect.width, h: e!.contentRect.height })); ro.observe(box.current!); return () => ro.disconnect() }, [])
  const pins = useMemo(() => (size.w ? placed(line, [{ apex: 0 }, ...all], size.w, size.h) : []), [size, line, all])
  /** Which way round it is driven: without it the corner could be counted from either side. */
  const ways = useMemo(() => {
    if (!size.w) return []
    const { px, py } = placeOf({ line }, size.w, size.h), n = px.length
    return [0.06, 0.3, 0.55, 0.8].filter((f) => Math.abs(f - c.apex) > 0.12).map((f) => { const i = Math.round(f * (n - 1)), j = Math.min(n - 1, i + Math.ceil(n / 100)); return { x: px[i]!, y: py[i]!, turn: (Math.atan2(py[j]! - py[i]!, px[j]! - px[i]!) * 180) / Math.PI } })
  }, [size, line, c])
  return (
    <div class="kg-map fc-map" ref={box} data-theme="dark" role="img" aria-label={`${name}: where the lap begins, and corner ${c.n}`}>
      <TrackArt line={line} />
      <svg class="kg-ties" aria-hidden="true">{ways.map((w, i) => <path key={`w${i}`} class="fc-way" d="M-6 -8 L5 0 L-6 8" transform={`translate(${w.x} ${w.y}) rotate(${w.turn})`} />)}{pins.map((p, i) => <g key={i}><line x1={p.ax} y1={p.ay} x2={p.x} y2={p.y} /><circle cx={p.ax} cy={p.ay} r={i && all[i - 1] === c ? 6 : 3} /></g>)}</svg>
      {pins.map((p, i) => <span key={i} class={!i ? 'fc-pin' : all[i - 1] === c ? 'fc-pin on' : 'fc-pin n'} style={{ transform: `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)` }}>{!i ? 'Start' : all[i - 1] === c ? `Corner ${c.n}` : all[i - 1]!.n}</span>)}
    </div>
  )
}

const whose = (is: Is): string => (is.full ? `${is.drivers} of the quickest drivers` : `${is.drivers} drivers`)
export default function FirstCorner({ club }: { club: string }) {
  const at = useAsync(() => pageOf(club), [club]), d = useAsync(async () => (at.data ? find(at.data) : null), [at.data]), is = d.data, page = at.data?.page, line = useMemo(() => (page ? pageArt(page) : null), [page]), wrong = at.error ? at : d.error ? d : null
  const c = is?.corner, there = page?.track.name ?? '', first = !is ? '' : c ? `Look at corner ${c.n} first.` : 'This is for every corner.'
  const more = !is ? '' : c ? `It is the ${is.last ? 'last corner before the start line' : `${nth(c.n)} corner after the start line`}, and turns ${c.left ? 'left' : 'right'}.` : !page ? 'This club has not said where it drives.' : is.drivers < FEW ? `Which one of ${there} to look at first is not known yet: it takes dry laps of ${FEW} drivers in one class, and there ${is.drivers === 1 ? 'is' : 'are'} ${is.drivers || 'none'}.` : `The laps of ${whose(is)} at ${there} do not show which one to look at first.`
  if (wrong) return <Failed line={wrong.error!} retry={wrong.retry} />
  return (
    <div class="fc" aria-busy={!is}>
      <Said text={is ? `${first} ${more}` : 'Looking at the laps of others at this track'} />
      {!is ? <><p class="k-meta">Looking at the laps of others at this track…</p><Skeleton h={260} radius={18} /></> : <>
        <p class="fc-one"><b>{first}</b> {more}</p>
        {c && line ? <Where line={line} c={c} all={is.all!} name={there} /> : null}
        <section><h3>What beginners are taught</h3>
          <ol><li>Slow down before the corner, while the kart still goes straight.</li><li>Foot off the brake, and turn.</li><li>Then gently on the gas, once you see the way out.</li></ol>
          <p class="k-meta">Karting schools say this for any corner. What the people at the track tell you comes first.</p></section>
        {c ? <section><h3>Why this corner</h3><p>Of all corners it makes the most difference for its length: between the slower and the quicker ones of {whose(is)} at {there} it is about {(is.ms! / 1000).toFixed(1)} s a lap, in the corner and on the way out of it. Worked out from their best dry laps, which they filmed or timed with an app.{is.cls === 'Rental' ? '' : ` Their class is ${is.cls}: their karts may be quicker than yours.`}</p></section> : null}
        <section><h3>What Pacer does not know</h3>{is.own && page ? <p>Whether it is so for you. You have a lap here yourself: <a href={to.track(page.track.id, `tab=corners&class=${is.cls}`)}>see it corner by corner</a>.</p> : <p>How you drive. From a time on paper nobody can tell in which corner you lose, or how much quicker this makes you.</p>}</section>
      </>}
    </div>
  )
}
