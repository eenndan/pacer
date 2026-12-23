// "Whose lap to learn from" (WEB-131), on Me and at the end of a lap's page: up to three laps, the nearest quicker than the reader's
// own, each a way into "Learn this lap" beside it; or one plain line, where there is none.

import { lapTime } from '../app/format'
import type { LearnFrom } from './contracts'
import { to } from './routes'
import './standing.css'
import { Avatar, plural } from './ui'

export function Teachers(props: { found: LearnFrom }) {
  const { track, vehicleClass, mine, laps } = props.found
  return (
    <section class="soc-panel soc-teachers" aria-labelledby="soc-teach">
      <h2 id="soc-teach">Whose lap to learn from</h2>
      {laps.length ? (
        <>
          <p class="note">The nearest quicker than my {lapTime(mine.lapTimeS)}, {vehicleClass} at <a href={to.track(track.id)}>{track.name}</a>.</p>
          <ul>
            {laps.map(({ post, byS, notes }) => (
              <li key={post.id}>
                <a href={to.learn(post.id, mine.id)}><Avatar user={post.author} />
                  <span><b>{post.author.name}</b> <span class="tnum">{lapTime(post.lapTimeS)}</span>
                    <span class="note">{[`${byS.toFixed(3)} s quicker`, post.media?.state === 'ready' && 'video', notes && plural(notes, 'corner note')].filter(Boolean).join(' · ')}</span></span></a>
              </li>
            ))}
          </ul>
        </>
      ) : <p class="note">Nobody else has a public {vehicleClass} lap at {track.name} quicker than my {lapTime(mine.lapTimeS)}.</p>}
    </section>
  )
}
