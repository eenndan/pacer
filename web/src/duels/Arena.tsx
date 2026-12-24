// The two halves (WEB-221): the drivers in their colours, helmets nose to nose, and what each has.
import type { Duel } from '../community/types'
import { LapTime } from '../kit/marks'
import { to } from '../social/routes'
import { Helmet } from './Helmet'
import { leadOf, leftOf, otherOf, scoreText } from './words'
import './duels.css'

export function Arena(props: { duel: Duel; small?: boolean }) {
  const { duel: d, small } = props, left = leftOf(d), lead = leadOf(d), done = d.state === 'finished'
  return (
    <div class={`du-arena ${small ? 'small' : ''} ${done ? 'done' : ''}`} data-theme="dark">
      {([left, otherOf(left)] as const).map((w, i) => {
        const s = d[w], ahead = lead?.who === w, name = <b class="du-name">{s.user.name}</b>
        return (
          <div key={w} class={`du-half s${i} ${ahead ? 'ahead' : lead?.who ? 'behind' : ''}`}>
            <div class="du-half-in">
              <Helmet user={s.user} side={i as 0 | 1} left={!!i} />
              {small ? name : <a href={to.user(s.user.handle)}>{name}</a>}
              {d.format === 'corners' ? <><span class="du-big tnum">{scoreText(d, s)}</span><span class="du-sub"><LapTime s={s.lap?.lapTimeS} /></span></>
                : d.format === 'improved' ? <><span class="du-big time tnum">{scoreText(d, s)}</span><span class="du-sub"><LapTime s={s.lap?.lapTimeS} />{s.startBestS !== null ? <> from <LapTime s={s.startBestS} /></> : null}</span></>
                  : <LapTime s={s.lap?.lapTimeS} class="du-big time" />}
              {!s.lap && !small ? <span class="du-sub">No lap yet</span> : null}
              {d.me === w && !small && s.user.name !== 'You' ? <span class="du-you">You</span> : null}
            </div>
          </div>
        )
      })}
      <span class="du-vs" aria-hidden="true"><i>VS</i></span>
    </div>
  )
}
