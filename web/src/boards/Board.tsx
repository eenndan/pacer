// Who is where (WEB-217): a podium of three, then rows of 60 px, for a track, a challenge and a club. A press on a row sets that lap beside the
// reader's own, which stays in sight; with no lap here, beside the leader's. Being behind is no loss, so no gap is red.
import { isLevel, placeLevel } from '../compare/level'
import { useState } from 'preact/hooks'
import './board.css'
import { gap } from '../app/format'
import { compareHref } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import type { LeaderboardEntry, User } from '../social/contracts'
import { GoalButton } from '../social/GoalButton'
import { to } from '../social/routes'
import { nth } from '../social/ui'
import { ago } from './words'

const FIRST = 40
export function Board(props: { rows: LeaderboardEntry[]; me: User | null; label: string; /** It is over: "finished", not "are". */ over?: boolean }) {
  const { rows, me } = props, [all, showAll] = useState(false), [error, say] = useState<string | null>(null)
  const at = rows.findIndex((r) => r.post.author.id === me?.id), mine = rows[at], lead = rows[0]!, slowest = Math.max(0.001, rows.at(-1)!.gapS), rest = rows.slice(3)
  const go = (e: LeaderboardEntry): { href: string; what: string } => {
    const t = `${e.post.author.name}, ${nth(e.rank)}`
    if (e === mine) return { href: to.lap(e.post.id), what: `Your lap, ${nth(e.rank)}` }
    if (mine) return { href: compareHref(mine.post.id, e.post.id), what: `${t}: compare with my lap` }
    return e === lead ? { href: to.lap(e.post.id), what: `${t}: open the lap` } : { href: compareHref(e.post.id, lead.post.id), what: `${t}: compare with the leader` }
  }
  /** By GPS level with the first, or else with the place above: the order is of the times as they were measured. */
  const near = (e: LeaderboardEntry): string => {
    if (isLevel(e.gapS, placeLevel(lead.post, e.post))) return ', level'
    const above = rows[rows.indexOf(e) - 1]
    return above && isLevel(e.post.lapTimeS - above.post.lapTimeS, placeLevel(above.post, e.post)) ? `, level with ${nth(above.rank)}` : ''
  }
  const name = (e: LeaderboardEntry) => (e === mine ? 'You' : e.post.author.name)
  const row = (e: LeaderboardEntry, i: number) => {
    const { post, rank, gapS } = e, next = rows.slice(0, i).filter((r) => r.rank < rank).at(-1), g = go(e)
    return (
      <li key={post.id} class={e === mine ? 'bd-row me' : 'bd-row'} aria-current={e === mine ? 'true' : undefined}>
        <span class="bd-pos">{rank}</span>
        <a class="bd-over" href={to.user(post.author.handle)} aria-label={`${post.author.name}'s profile`}><Avatar user={post.author} size={40} /></a>
        <span class="bd-who"><b>{name(e)}</b><span class="k-meta">{e === mine && next ? `${(post.lapTimeS - next.post.lapTimeS).toFixed(3)} s to ${nth(next.rank)}` : `${post.vehicleClass} · ${ago(post.createdAt)}`}</span></span>
        <span class="bd-fig"><LapTime s={post.lapTimeS} size="m" /><span class="k-meta bd-gap">{gapS ? `${gap(gapS)}${near(e)}` : 'Level'}</span></span>
        <span class="bd-aim bd-over">{post.goal || !mine || (e !== mine && post.vehicleClass === mine.post.vehicleClass && post.lapTimeS <= mine.post.lapTimeS) ? <GoalButton post={post} small onError={say} /> : null}</span>
        <a class="bd-go bd-to" href={g.href} aria-label={g.what} title={e === mine ? 'Open' : 'Compare'}><Icon name={e === mine ? 'caret-right' : 'arrows-left-right'} size={20} /></a>
        <span class="bd-bar" aria-hidden="true"><i style={{ width: `${(100 * gapS) / slowest}%` }} /></span>
      </li>
    )
  }
  return (
    <div role="group" aria-label={props.label}>
      <ol class="bd-podium">
        {rows.slice(0, 3).map((e, i) => {
          const g = go(e)
          return (
            <li key={e.post.id}>
              <Avatar user={e.post.author} size={i ? 56 : 72} ring={i ? undefined : 'record'} />
              <span class="bd-place">{e.rank}</span>
              <a class="bd-go bd-name" href={g.href} aria-label={e === mine ? `You, ${g.what}` : g.what}>{name(e)}</a>
              <LapTime s={e.post.lapTimeS} size="m" />
              <span class="k-meta bd-gap">{i ? (e.gapS ? `${gap(e.gapS)}${near(e)}` : 'Level') : e.post.vehicleClass}</span>
            </li>
          )
        })}
      </ol>
      {rest.length ? <ol class="bd-rows" start={4}>{rest.map((e, i) => (all || i < FIRST || e === mine ? row(e, i + 3) : null))}</ol> : null}
      {rest.length > FIRST && !all ? <button type="button" class="k-btn bd-more" onClick={() => showAll(true)}>Show all {rows.length}</button> : null}
      {error ? <p class="bd-err" role="alert">{error}</p> : null}
    </div>
  )
}
