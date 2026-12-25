// The two halves (WEB-221): each driver in the picture of the lap they have, or their helmet while they have none, and the figure that counts.
import type { Duel } from '../community/types'
import { Shot, useLaps } from '../community/Shot'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { to } from '../social/routes'
import { leadOf, leftOf, otherOf, scoreText } from './words'
import './duels.css'

export function Arena(props: { duel: Duel; small?: boolean }) {
  const { duel: d, small } = props, left = leftOf(d), lead = leadOf(d), done = d.state === 'finished', laps = useLaps(d.from.lap?.id, d.to.lap?.id)
  return (
    <div class={`du-arena ${small ? 'small' : ''} ${done ? 'done' : ''}`} data-theme="dark">
      {([left, otherOf(left)] as const).map((w, i) => {
        const s = d[w], ahead = lead?.who === w, name = <b class="du-name">{d.me === w ? 'You' : s.user.name}</b>
        return (
          <div key={w} class={`du-half s${i} ${ahead ? 'ahead' : lead?.who ? 'behind' : ''}`}>
            <div class="du-shot"><Shot post={s.lap ? laps.get(s.lap.id) : null} who={s.user} ratio="1:1" /></div>
            <div class="du-half-in">
              <span class="du-who">{s.lap || (ahead && done) ? <span class="du-face">{s.lap ? <Avatar user={s.user} size={small ? 28 : 44} /> : null}{ahead && done ? <Icon name="crown" size={small ? 20 : 28} fill label="Won" /> : null}</span> : null}{small ? name : <a href={to.user(s.user.handle)}>{name}</a>}</span>
              {d.format === 'corners' && s.score !== null ? <><span class="du-big tnum">{scoreText(d, s)}</span><span class="du-sub"><LapTime s={s.lap?.lapTimeS} /></span></>
                : d.format === 'improved' && s.score !== null ? <><span class="du-big time tnum">{scoreText(d, s)}</span><span class="du-sub"><LapTime s={s.lap?.lapTimeS} />{s.startBestS !== null ? <> from <LapTime s={s.startBestS} /></> : null}</span></>
                  : s.lap ? <LapTime s={s.lap.lapTimeS} class="du-big time" /> : <span class="du-sub">No lap in it</span>}
            </div>
          </div>
        )
      })}
      <span class="du-vs" aria-hidden="true"><i>VS</i></span>
    </div>
  )
}
