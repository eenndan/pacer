// "Where the time is", opened (WEB-32, WEB-34, WEB-210): the theme sentence, its cause and its "Start with" line, then every corner the
// desktop's Coaching page lists (WEB-150) — the ranked ones first, then the ones it does not rank, each with the reason it gives
// (coaching.page_text, the rows the HTML report prints too). A row says what the corner costs, in which third of it (PhaseBar), why, and
// plays it over and over; its name puts the marker and the video at the corner's entry. A chunk of its own.

import { coachPass, coachTip } from '../analysis/typical'
import type { Session } from '../contracts'
import { covered, MAX_ITEMS } from '../analysis/focus'
import { Icon } from '../kit/Icon'
import { add, type Look, remove } from '../store/focus'
import './coaching.css'
import { Focus, told, useFocus } from './Focus'
import { U } from './format'
import { type First, firstOf, habitsOf, recast, type Row, startsOf, whyOf, NONE } from './lead'
import { scrubTo } from './marker'
import { phone } from './panels'
import { PhaseBar, phasesOf } from './PhaseBar'
import { plainWhy } from './plain'
import { NoteButton } from './NoteButton'
import { store, useStore } from './store'
import { sampleAtLapDist } from './WhereTime'

/** On a phone the video is up the page, a strip while one reads here. */
const toVideo = (): void => { if (phone.matches) scrollTo({ top: 0 }) }
/** After the selection's effects (the lap-start marker, the Player showing the lap) have run. */
function afterEffects(fn: () => void): void {
  requestAnimationFrame(() => setTimeout(() => requestAnimationFrame(() => setTimeout(fn, 0)), 0))
}

export function goToCorner(s: Session, entryDist: number): void {
  const lapN = s.corners?.refLapN ?? s.summary.fastestN
  if (lapN == null) return
  const idx = sampleAtLapDist(s, lapN, entryDist)
  if (idx === null) return
  if (store.get().selectedLapN === lapN) scrubTo(idx)
  else {
    store.set({ selectedLapN: lapN })
    afterEffects(() => scrubTo(idx))
  }
}

/** The page's rows; a session kept before they were has its ranked ones only. */
export const rowsOf = (s: Session): Row[] => {
  const c = s.coaching
  return (U.mph && c?.page?.mph || c?.page)?.rows
    ?? c?.rows.map((r): Row => [r.n, r.lost, r.doneIt, [(U.mph && r.mph || r).reason, r.brakeLine].filter(Boolean).join('\n'), 1]) ?? []
}
/** What is said first of it (lead.ts), and the corners to start with: Coaching's shortlist, but for those too small to start with. */
export const leadOf = (s: Session): First => firstOf(s, rowsOf(s), U.mph)
export const topOf = (s: Session): number[] => startsOf(leadOf(s), rowsOf(s), s.coaching?.page?.top ?? s.coaching?.rows.map((r) => r.n) ?? [])
/** Your best lap was quicker there than any other pass: the loss is to the next. */
const plainStill = (t: string): string => `Your best lap was ${/one-off, ([\d.]+ s)/.exec(t)![1]} quicker still here, once.`
/** A row's reason as the page gives it, with what follows it. */
const reasons = (s: Session, r: Row): string[] => {
  const [first = '', ...rest] = r[3].split('\n'), k = s.stats?.corners.findIndex((x) => x.n === r[0]) ?? -1
  return [r[4] ? whyOf(r, phasesOf(s, r[0]), s.stats?.cellTip?.crn?.[k]?.[2] ?? null, habitsOf(s, r[0])) + (/one-off, [\d.]+ s quicker still/.test(first) ? ` ${plainStill(first)}` : '') : plainWhy(first), ...rest.map(plainWhy)].filter(Boolean)
}

/** GPS cannot tell the usual pass from the best lap there: said once for all of them (SRV-82). */
const same = (r: Row): boolean => !r[4] && r[2] === 'level' && /GPS cannot tell/.test(plainWhy(r[3].split('\n')[0]!))

function Corner({ s, row: [n, lost, done, why, ranked], look }: { s: Session; row: Row; look: Look | null | undefined }) {
  const on = !!look && covered(look.items, look.ctx.corners).has(n), full = !!look && look.items.length + look.loose >= MAX_ITEMS
  const c = s.corners?.list.find((x) => x.n === n), pass = ranked ? coachPass(s, n) : null, of = phasesOf(s, n), best = s.corners?.refLapN ?? s.summary.fastestN
  return (
    <li class={ranked ? 'co-row' : 'co-row quiet'}>
      <button type="button" class="co-go" disabled={!c} onClick={() => goToCorner(s, c!.startDist)} title={`Show C${n} on your fastest lap`}>
        <b>C{n}</b>
        <span class="co-lost">{lost}</span>
        <span class="co-done">{done === 'level' ? 'level with your best' : `as quick on ${done}`}</span>
      </button>
      {of ? <PhaseBar of={of} /> : null}
      {why ? <p class="co-why">{reasons(s, [n, lost, done, why, ranked]).map((t) => <span key={t}>{t[0]?.toUpperCase()}{t.slice(1)}</span>)}</p> : null}
      <div class="co-acts">
        <button type="button" disabled={best == null || !c} aria-label={`Play C${n} of your best lap, over and over`} title="Your best lap through here, over and over"
          onClick={(e) => { if (e.detail) e.currentTarget.blur(); void import('./pass').then((m) => { m.loopLapPass(s, best!, n); toVideo() }) }}>
          <Icon name="play" fill size={16} />Play
        </button>
        {/* WEB-155: the desktop's Compare; one that has nothing to show says why */}
        <button type="button" aria-label={`Compare at C${n}`} aria-disabled={!pass} title={coachTip(n, pass, !!ranked)}
          onClick={(e) => {
            if (e.detail) e.currentTarget.blur() // pressed with the pointer: Space is the two videos'
            void import('./atPass').then((m) => { m.compareCorner(s, n, lost, why, !!ranked); if (pass) toVideo() })
          }}>Compare</button>
        {look && (on || !look.report.refusal) ? (
          <button type="button" class="co-focus" aria-pressed={on} disabled={!on && full} title={on ? 'Take it off your focus corners' : full ? `${MAX_ITEMS} is the most: take one off first` : "Work on it: the next session here says whether it moved"}
            aria-label={on ? `C${n} is a focus corner: take it off` : `Add C${n} to your focus corners`}
            onClick={() => told(on ? remove(s, look.items.find((i) => covered([i], look.ctx.corners).has(n))!) : add(s, n))}>{on ? 'In focus' : 'Add to focus'}</button>
        ) : null}
      </div>
    </li>
  )
}

export default function WhereBody({ session: s }: { session: Session }) {
  useStore((x) => x.late)   // the thirds come with the late message
  const look = useFocus(s)
  const c = s.coaching
  if (!c) return null
  // SRV-100: what to do first, then how it lies with the rest of the corners.
  const { lead, none } = leadOf(s), start = c.start ? plainWhy(c.start) : '', theme = c.sentence ? plainWhy(c.sentence).replace(/(every one of )?these corners/, new Intl.ListFormat('en-GB').format(topOf(s).map((n) => `C${n}`)) || '$&') : ''
  const left = lead && !lead.exit && !lead.row?.[4]   // one the coaching itself does not start with (lead.ts)
  const say = left ? `Start with C${lead.n}: it costs you ${lead.lost} a lap.` : lead?.whole ? `Start with C${lead.n}: with the way out of it, it costs you ${lead.lost} a lap.` : lead?.exit ? `Start with the way out of C${lead.n}: the straight after it takes ${lead.lost} longer than your best there.` : lead ? start || theme : none.startsWith(NONE) ? '' : none || theme   // said on the first page, and the corners under it show it
  const more = left || lead?.exit ? lead!.why : lead ? [start && theme, !lead.own && !recast(s, rowsOf(s)) && c.cause && plainWhy(c.cause)].filter(Boolean).join(' ') : ''
  const rows = rowsOf(s), level = rows.filter(same), few = level.length < 2 ? [] : level, one = (r: Row) => <Corner key={r[0]} s={s} row={r} look={look} />
  return (
    <div class="where-body coach">
      {c.empty ? <p>{c.empty.body}</p> : null}
      {say ? <p class="co-say">{say}</p> : null}
      {more ? <p class="co-more">{more}</p> : null}
      <Focus session={s} of={look} top={topOf(s)} />
      {/* SRV-100: beside Corners, which shows one lap, these were two answers to one question (four of four). */}
      {rows.length ? <p class="co-more">What your usual lap loses to your best, over all your clean laps. A single lap is under Corners.</p> : null}
      {rows.length ? <ul class="co-rows" aria-label="Corners by the time lost against your best lap">{rows.filter((r) => !few.includes(r)).map(one)}</ul> : null}
      {few.length ? <details class="co-same"><summary>{new Intl.ListFormat('en-GB').format(few.map((r) => r[0]).sort((a, b) => a - b).map((n) => `C${n}`))}: as quick as on your best lap, or too near for GPS to tell</summary><ul class="co-rows">{few.map((r) => one([r[0], r[1], r[2], r[3].split('\n').slice(1).join('\n'), r[4]]))}</ul></details> : null}
      <NoteButton session={s} />
    </div>
  )
}
