// Who is where (WEB-126), in a challenge and in a club's leaderboard, with "beat this lap" (WEB-119) on every other driver's lap that is not slower than one's own.

import { useState } from 'preact/hooks'
import './groups.css'
import { gap, lapTime } from '../app/format'
import type { LeaderboardEntry, User } from './contracts'
import { GoalButton } from './GoalButton'
import { to } from './routes'
import { Avatar, day } from './ui'

export function Standings(props: { rows: LeaderboardEntry[]; me: User | null; label: string }) {
  const { rows, me } = props, [error, say] = useState<string | null>(null), mine = rows.find((r) => r.post.author.id === me?.id)
  return (
    <>
      <div class="soc-scroll">
        <table class="soc-table soc-board soc-stand" aria-label={props.label}>
          <thead><tr><th scope="col">#</th><th scope="col">Driver</th><th scope="col">Time</th><th scope="col">Gap</th><th scope="col" class="wide">Shared</th><th scope="col"><span class="soc-sr">Goal</span></th></tr></thead>
          <tbody>
            {rows.map(({ rank, gapS, post }) => (
              <tr key={post.id} class={post === mine?.post ? 'mine' : undefined}>
                <td class="tnum">{rank}</td>
                <th scope="row"><a class="soc-who" href={to.user(post.author.handle)}><Avatar user={post.author} /><span>{post.author.name}</span></a></th>
                <td><a class="tnum" href={to.lap(post.id)}>{lapTime(post.lapTimeS)}</a></td>
                <td class={gapS ? 'slower' : 'faster'}>{gapS ? gap(gapS) : 'best'}</td>
                <td class="wide">{day(post.createdAt)}</td>
                <td class="aim">{post.goal || !mine || post !== mine.post && post.lapTimeS <= mine.post.lapTimeS ? <GoalButton key={post.id} post={post} small onError={say} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </>
  )
}
