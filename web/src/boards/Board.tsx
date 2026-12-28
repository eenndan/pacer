// Who is where (WEB-217): a podium of three, then rows of 60 px, for a track, a challenge and a club. A press on a row sets that lap beside the
// reader's own, which stays in sight; with no lap here, beside the leader's. Being behind is no loss, so no gap is red.
import { onward } from './onward'
import { isLevel, placeLevel } from '../compare/level'
import { useState } from 'preact/hooks'
import './board.css'
import { gap } from '../app/format'
import { compareHref } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import type { LeaderboardFilters, User } from '../social/contracts'
import { GoalButton } from '../social/GoalButton'
import { to } from '../social/routes'
import { type Pages, Rest, usePages } from '../social/pages'
import { nth } from '../social/ui'
import { boardPage } from './places'
import type { BoardPage, Placed } from './rows'
import { ago, NEAR } from './words'
import { whoSaid } from '../social/quicker'

/** So many at first. `WHOLE`: so many places are all there at once, of more PAGE at a time (server/src/domains/tracks.ts). */
const FIRST = 40, WHOLE = 100, PAGE = 60
/** Of a long one a page at a time (SRV-75). `name`: whose board, and of what. */
export const useBoard = (name: string, trackId: string, filters: LeaderboardFilters): Pages<BoardPage> => usePages<Placed, BoardPage>(`board ${name}`, (cursor) => boardPage(trackId, filters, cursor), (e) => e.post.id)
export function PagedBoard(props: { of: Pages<BoardPage>; me: User | null; label: string; /** Their quickest lap is not in it: who is ahead of the one that is here is not ahead of them (SRV-102). */ other?: boolean }) {
  const { of, me, label } = props, { items, own, total, slowestS } = of.data!, there = new Set(items.map((e) => e.post.id))
  return <Board rows={[...items, ...own.filter((e) => !there.has(e.post.id))]} rest={{ of, total, slowestS, upTo: items.length }} me={me} label={label} other={props.other} />
}
export function Board(props: { rows: readonly Placed[]; /** More of it comes: of the rows `upTo` are one after another, then the reader's own, and whoever is just ahead of it. */ rest?: { of: Pages<BoardPage>; total: number; slowestS: number; upTo: number }; me: User | null; label: string; other?: boolean; /** It is over: "finished", not "are". */ over?: boolean }) {
  // More than one page of it is there: it was looked through, and is come back to.
  const { rows, me } = props, { of, total, slowestS, upTo } = props.rest ?? { total: props.rows.length, slowestS: props.rows.at(-1)!.gapS, upTo: props.rows.length }, [all, showAll] = useState(() => upTo > PAGE && (total > upTo || total > WHOLE)), [error, say] = useState<string | null>(null)
  const at = rows.findIndex((r) => r.post.author.id === me?.id), mine = rows[at], lead = rows[0]!, slowest = Math.max(0.001, slowestS), rest = rows.slice(3)
  /** A row is its driver's lap: a press on Leo opened a comparison with oneself, and four of four who looked for Leo's lap stopped there (SRV-97.12). What it is held against has the arrows at its end. */
  const go = (e: Placed): { href: string; what: string } => ({ href: to.lap(e.post.id), what: e === mine ? `Your lap, ${nth(e.rank)}` : `${e.post.author.name}, ${nth(e.rank)}: open the lap` })
  const beside = (e: Placed): { href: string; what: string } | null => (e === mine ? null : mine ? { href: compareHref(mine.post.id, e.post.id), what: `${e.post.author.name}: compare with my lap` } : e === lead ? null : { href: compareHref(e.post.id, lead.post.id), what: `${e.post.author.name}: compare with the leader` })
  const name = (e: Placed) => (e === mine ? 'You' : e.post.author.name)
  /** Too near for GPS to the first, or to the place above: the order is of the times as they were measured. Said once under the list (SRV-101.26): "Level with …" beside nearly every name was read twice, or for "as quick as", by every organiser who walked. */
  const near = (e: Placed): boolean => {
    if (isLevel(e.gapS, placeLevel(lead.post, e.post, e.lined?.[0] ?? 0))) return e !== lead
    const above = rows[rows.indexOf(e) - 1]
    return !!above && isLevel(e.post.lapTimeS - above.post.lapTimeS, placeLevel(above.post, e.post, e.lined?.[1] ?? 0))
  }
  const row = (e: Placed, i: number) => {
    const { post, rank, gapS } = e, next = rows.slice(0, i).filter((r) => r.rank < rank).at(-1), g = go(e), two = beside(e)
    return (
      <li key={post.id} class={e === mine ? 'bd-row me' : 'bd-row'} aria-current={e === mine ? 'true' : undefined}>
        <span class="bd-pos">{rank}</span>
        <a class="bd-over" href={to.user(post.author.handle)} aria-label={`${post.author.name}'s profile`}><Avatar user={post.author} size={40} /></a>
        <span class="bd-who"><a class="bd-go" href={g.href} aria-label={g.what}><b>{name(e)}</b></a><span class="k-meta">{e === mine && next ? `${(post.lapTimeS - next.post.lapTimeS).toFixed(3)} s ${near(e) /* level: not said to be behind */ ? 'from' : 'behind'} ${next.post.author.name}` : `${post.vehicleClass} · ${ago(post.createdAt)}`}</span></span>
        <span class="bd-fig"><LapTime s={post.lapTimeS} size="m" /><span class="k-meta bd-gap">{gapS ? gap(gapS) : 'Same time'}</span></span>
        <span class="bd-aim bd-over">{post.goal || !mine || (e !== mine && post.vehicleClass === mine.post.vehicleClass && post.lapTimeS <= mine.post.lapTimeS) ? <GoalButton post={post} small onError={say} /> : null}</span>
        {two ? <a class="bd-to bd-over" href={two.href} aria-label={two.what} title="Compare"><Icon name="arrows-left-right" size={20} /></a> : <span class="bd-to" aria-hidden="true"><Icon name="caret-right" size={20} /></span>}
        <span class="bd-bar" aria-hidden="true"><i style={{ width: `${(100 * gapS) / slowest}%` }} /></span>
      </li>
    )
  }
  return (
    <div role="group" aria-label={props.label}>
      <ol class="bd-podium">
        {rows.slice(0, 3).map((e, i) => {
          const g = go(e), two = beside(e)
          return (
            <li key={e.post.id}>
              <Avatar user={e.post.author} size={i ? 56 : 72} ring={i ? undefined : 'record'} />
              <span class="bd-place">{e.rank}</span>
              <a class="bd-go bd-name" href={g.href} aria-label={e === mine ? `You, ${g.what}` : g.what}>{name(e)}</a>
              <LapTime s={e.post.lapTimeS} size="m" />
              <span class="k-meta bd-gap">{i ? (e.gapS ? gap(e.gapS) : 'Same time') : e.post.vehicleClass}</span>
              {two ? <a class="bd-two bd-over" href={two.href} aria-label={two.what} title="Compare"><Icon name="arrows-left-right" size={20} /></a> : null}
            </li>
          )
        })}
      </ol>
      {/* The column is the gap to the first; who is right ahead of the reader is what they look for (SRV-97.6). */}
      {mine && !props.other && rows.indexOf(mine) > 0 && rows.indexOf(mine) < 3 ? <p class="k-meta bd-near">{whoSaid(name(rows[rows.indexOf(mine) - 1]!), 'you', rows[rows.indexOf(mine) - 1]!.post.lapTimeS - mine.post.lapTimeS, near(mine) ? Infinity : 0.0005)}.</p> : null}
      {rest.length ? <ol class="bd-rows" start={4}>{rest.map((e, i) => ((i + 3 < upTo ? all || i < FIRST || e === mine : e === mine) ? row(e, i + 3) : null))}</ol> : null}
      {rest.length > FIRST && !all ? <button type="button" class="k-btn bd-more" onClick={(e) => onward(e, () => showAll(true))}>Show all {total}</button> : null}
      {all && of ? <Rest of={of} /> : null}
      {rows.slice(0, all ? undefined : FIRST).some(near) ? <p class="k-meta bd-near">{NEAR}</p> : null}
      {error ? <p class="bd-err" role="alert">{error}</p> : null}
    </div>
  )
}
