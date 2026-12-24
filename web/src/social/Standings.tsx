// Who is where (WEB-126), in a challenge and in a club's leaderboard, with "beat this lap" (WEB-119) on every other driver's lap that is not slower than one's own.

import { useState } from 'preact/hooks'
import { gap } from '../app/format'
import { Avatar } from '../kit/Avatar'
import { LapTime } from '../kit/marks'
import type { LeaderboardEntry, User } from './contracts'
import { GoalButton } from './GoalButton'
import './groups.css'
import { to } from './routes'
import './standings.css'
import { day } from './ui'

export function Standings(props: { rows: LeaderboardEntry[]; me: User | null; label: string }) {
  const { rows, me } = props, [error, say] = useState<string | null>(null), mine = rows.find((r) => r.post.author.id === me?.id)
  return (
    <>
      <ol class="std" aria-label={props.label}>
        {rows.map(({ rank, gapS, post }) => (
          <li key={post.id} class={post === mine?.post ? 'mine' : undefined}>
            <span class={`std-n ${rank <= 3 ? `p${rank}` : ''}`}>{rank}</span>
            <a class="std-who" href={to.user(post.author.handle)}><Avatar user={post.author} size={40} /><span><b>{post === mine?.post ? 'You' : post.author.name}</b><span>{day(post.createdAt)}</span></span></a>
            <a class="std-t" href={to.lap(post.id)}><LapTime s={post.lapTimeS} size="m" /><span>{gapS ? gap(gapS) : 'Best'}</span></a>
            <span class="std-aim">{post.goal || !mine || post !== mine.post && post.lapTimeS <= mine.post.lapTimeS ? <GoalButton key={post.id} post={post} small onError={say} /> : null}</span>
          </li>
        ))}
      </ol>
      {error ? <p class="soc-err" role="alert">{error}</p> : null}
    </>
  )
}
