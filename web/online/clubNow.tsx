// What a club's page says first, to who is in it (SRV-98): what is next with who comes to it, then what was last, then what else was said, then what one can drive for. Each stood there twice, and the next day
// under yesterday's result. All of it is shown in one step: whichever answer came last pushed the rest from under the thumb.
import { useEffect, useState } from 'preact/hooks'
import type { Day, Here } from '../src/clubs/data'
import { Skeleton } from '../src/kit/controls'
import { ChallengeList } from '../src/social/ChallengeList'
import type { Challenge, ClubTop, User } from '../src/social/contracts'
import { Races } from './races'
import { Told } from './told'

/** So long it is waited for, and not for ever: for a part that did not load, or an answer that does not come. */
const LONG = 6e3
export function ClubNow({ club, me, q, is, wrong, again, on }: { club: ClubTop; me: User | null; q?: string; is: { h: Here; days: Day[] } | null; wrong?: string | null; again: () => void; /** Challenges that run or are to come. */ on: Challenge[] }) {
  const [days, daysIn] = useState(false), [news, newsIn] = useState(false), [late, lose] = useState(false), up = late || (days && news)
  useEffect(() => { const end = setTimeout(() => lose(true), LONG); return () => clearTimeout(end) }, [])
  return <>
    {up ? null : <Skeleton h={230} radius={18} />}
    <div style={{ display: up ? 'contents' : 'none' }}>
      <Told club={club} me={me} q={q} up={up} drawn={days} there={() => newsIn(true)}>{(next, asked) => <Races club={club} me={me?.id ?? ''} is={is} now wrong={wrong} again={again} next={next} asked={asked} there={() => daysIn(true)} />}</Told>
      {on.length ? <section aria-labelledby="cl-on"><h2 id="cl-on">Challenges</h2><ChallengeList list={on} lines /></section> : null}
    </div>
  </>
}
