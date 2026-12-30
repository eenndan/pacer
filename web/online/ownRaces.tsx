// One's own races on one's own page, for oneself alone (SRV-101, web/docs/walks/2026-12-29-first-evening.md): two who drove in a race without a camera said "That is me", and their page, their Progress and the bell went on as if they had never driven.
import type { OwnRace } from '../src/clubs/race'
import { cameOn } from '../src/clubs/race'
import { daysText } from '../src/clubs/words'
import { useLive } from '../src/community/use'
import { nth } from '../src/social/maths'
import { Icon } from '../src/kit/Icon'
import { timeText } from './raceText'
import { ask } from './wire'
import './race.css'

export default function OwnRaces() {
  const all = useLive(() => ask<OwnRace[]>('more/races/mine'), [], ['races']).data
  return all?.length ? (
    <section class="rd-on rd-own-all" aria-labelledby="rd-mine">
      <div class="bd-top"><h2 id="rd-mine">Your races</h2><span class="k-meta">Only you see this here</span></div>
      <ul class="rd-old">{all.map((r) => { const came = cameOn(r.heats); return (
        <li key={r.id}><a href={`#/race/${encodeURIComponent(r.id)}`}><Icon name="flag-checkered" size={20} /><span>
          <b>{nth(r.place)} of {r.of}{r.final ? '' : ' so far'}</b>
          <span class="tnum">{r.heats.map((h) => timeText(h.ms)).join(' · ')}</span>
          {came ? <span>{came}</span> : null}
          <span class="k-meta">{[r.title, r.club, daysText(r.on, r.on)].join(' · ')}</span>
        </span><Icon name="caret-right" size={18} /></a></li>) })}</ul>
    </section>
  ) : null
}
