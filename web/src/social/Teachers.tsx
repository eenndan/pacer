// "Whose lap to learn from" (WEB-131), on Me and on a lap's page: up to three laps, the nearest quicker than the reader's
// own, each a way into "Learn this lap" beside it. Where there is none, nothing (WEB-178).

import { lapTime } from '../app/format'
import { lapLevel } from '../compare/level'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { TrackArt } from '../kit/TrackArt'
import { api } from './api'
import type { LearnFrom } from './contracts'
import { to } from './routes'
import './teachers.css'
import { plural, useAsync } from './ui'
import { thanSaid } from './quicker'

/** The same on Me: beside one's own best (WEB-230). */
export default function MyTeachers() {
  const found = useAsync(() => api.learnFrom(), [])
  return found.data ? <Teachers found={found.data} /> : null
}

export function Teachers(props: { found: LearnFrom }) {
  const { mine, laps } = props.found
  if (!laps.length) return null
  return (
    <section class="tch" aria-labelledby="soc-teach">
      <h2 id="soc-teach">Whose lap to learn from</h2>
      <p class="k-meta">Beside your best here, {lapTime(mine.lapTimeS)}</p>
      <ul>
        {laps.map(({ post, byS, notes }) => (
          <li key={post.id}><a href={to.learn(post.id, mine.id)}>
            <span class="tch-art" data-theme="dark">{post.media?.posterUrl ? <img src={post.media.posterUrl} alt="" loading="lazy" /> : <TrackArt line={post.trace} />}{post.media?.state === 'ready' ? <Icon name="play" fill size={18} /> : null}</span>
            <span class="tch-who"><Avatar user={post.author} size={24} /><b>{post.author.name}</b></span>
            <LapTime s={post.lapTimeS} size="m" />
            <span class="k-meta">{[thanSaid(-byS, lapLevel(post, mine)), notes && plural(notes, 'corner note')].filter(Boolean).join(' · ')}</span></a></li>
        ))}
      </ul>
    </section>
  )
}
