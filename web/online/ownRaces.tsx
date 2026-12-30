// One's own races on one's own page, for oneself alone (SRV-101, web/docs/walks/2026-12-29-first-evening.md): two who drove in a race without a camera said "That is me", and their page, their Progress and the bell went on as if they had never driven.
import { useRef, useState } from 'preact/hooks'
import type { OwnRace } from '../src/clubs/race'
import { cameOn } from '../src/clubs/race'
import { daysText } from '../src/clubs/words'
import { useLive } from '../src/community/use'
import { nth } from '../src/social/maths'
import { Icon } from '../src/kit/Icon'
import { toast } from '../src/kit/toast'
import { failed } from '../src/social/ui'
import { timeText } from './raceText'
import { focusBack } from '../src/kit/back'
import { ask } from './wire'
import './race.css'

interface Some { items: OwnRace[]; next: number | null }
export default function OwnRaces() {
  const parts = useRef(1), head = useRef<HTMLHeadingElement>(null), [busy, wait] = useState(false)
  // As many as were asked for, all of them read anew when one changes.
  const { data, retry, set } = useLive(async () => {
    let all: Some = { items: [], next: 0 }
    for (let i = 0; i < parts.current && all.next !== null; i++) { const x = await ask<Some>('more/races/mine', [all.next]); all = { items: [...all.items, ...x.items], next: x.next } }
    return all
  }, [], ['races'])
  const say = (r: OwnRace, on: boolean, by: Element) => { wait(true); ask('more/races/me', [r.id, r.guess, on]).then(() => { const { guess: _, ...sure } = r; if (data) set({ ...data, items: data.items.flatMap((x) => (x !== r ? [x] : on ? [sure] : [])) }); focusBack(head.current, by.closest('.rd-guess'), {}); retry() }, (e: unknown) => toast(failed(e), { bad: true })).finally(() => wait(false)) }
  return data?.items.length ? (
    <section class="rd-on rd-own-all" aria-labelledby="rd-mine">
      <div class="bd-top"><h2 id="rd-mine" ref={head} tabIndex={-1}>Your races</h2><span class="k-meta">Only you see this here</span></div>
      <ul class="rd-old">{data.items.map((r) => { const came = cameOn(r.heats); return (
        <li key={r.id}><a href={`#/race/${encodeURIComponent(r.id)}`}><Icon name="flag-checkered" size={20} /><span>
          <b>{nth(r.place)} of {r.of}{r.final ? '' : ' so far'}</b>
          <span class="tnum">{r.heats.map((h) => timeText(h.ms)).join(' · ')}</span>
          {came ? <span>{came}</span> : null}
          <span class="k-meta"><bdi>{r.title}</bdi> · <bdi>{r.club}</bdi> · {daysText(r.on, r.on)}</span>
        </span><Icon name="caret-right" size={18} /></a>
        {/* Of two with one name the one who never came read here that they had won (SRV-98). */}
        {r.guess ? <div class="rd-guess" role="group" aria-label={`${r.title}: is it you?`}><span class="k-meta">You are known here by your name alone. Is it you?</span><button type="button" class="k-btn small" disabled={busy} onClick={(e) => say(r, true, e.currentTarget)}>That is me</button><button type="button" class="k-btn small" disabled={busy} onClick={(e) => say(r, false, e.currentTarget)}>It is not me</button></div> : null}</li>) })}</ul>
      {data.next === null ? null : <button type="button" class="k-btn small" onClick={() => { parts.current++; retry() }}>Earlier races</button>}
    </section>
  ) : null
}
