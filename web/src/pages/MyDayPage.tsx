// One's own day at a track (SRV-103), for the evening: what to take into the next one, what got better and what did not, each run, and corner by corner which run was the
// quickest there. `#/myday/<a recording of it>?not=<left out>`. Of the recordings in this browser alone; nothing of it leaves here. What it says is app/day.ts's.
import { focusBack } from '../kit/back'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { lapTime } from '../app/format'
import type { Cell } from '../app/day'
import { type DayPage as Data, dayAt, type Rec } from '../app/dayWork'
import { clockOf } from '../app/SinceRun'
import { dayText } from '../days/when'
import { Empty, Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { toast } from '../kit/toast'
import { tokenOf } from '../social/mine'
import { Failed, Heading, lineOf, plural } from '../social/ui'
import { to } from '../social/routes'
import type { PageProps } from './index'
import './myday.css'

const Cells = ({ name, of }: { name: string; of: readonly Cell[] }) => (
  <tr><th scope="row">{name}</th>{of.every((c) => c?.top) ? <td class="md-even" colSpan={of.length}>no difference</td> : of.map((c, k) => <td key={k} class={c?.top ? 'top' : undefined}>{!c ? '–' : c.top ? <span role="img" aria-label="quickest">✓</span> : `+${c.over.toFixed(2)}`}</td>)}</tr>
)
const Points = ({ title, of, none }: { title: string; of: readonly string[]; none: string }) => <section><h2 class="k-head">{title}</h2>{of.length ? <ul class="md-list">{of.map((t) => <li key={t}>{t}</li>)}</ul> : <p class="k-meta">{none}</p>}</section>

export default function MyDayPage({ args: [token = ''], q }: PageProps) {
  const [not, leave] = useState<readonly string[]>(() => (new URLSearchParams(q).get('not') ?? '').split('.').filter(Boolean)), [d, set] = useState<Data | string | null | undefined>(undefined), [error, fail] = useState<string | null>(null), [turn, again] = useState(0), [some, choose] = useState(() => new URLSearchParams(q).has('who')), [told, tell] = useState(''), more = useRef<HTMLButtonElement>(null), said = useRef(''), pressed = useRef<{ at: string; again: boolean } | null>(null)
  useEffect(() => {
    let live = true
    fail(null)
    dayAt(token, not, () => live).then((x) => { if (live) set(x) }, (e) => { console.error(e); if (live) fail(lineOf(e)) })
    return () => { live = false }
  }, [token, not, turn])
  useEffect(() => { const on = () => again((n) => n + 1); addEventListener('pacer-diary', on); const seen = () => { if (!document.hidden && !document.querySelector('.md-who')) on() }; document.addEventListener('visibilitychange', seen); return () => { removeEventListener('pacer-diary', on); document.removeEventListener('visibilitychange', seen) } }, [])   // another tab may have said who drove; not under a name that is being typed
  // Kept in the address: it is so again after a reload, and on the way back from a run.
  const without = (of: readonly string[]) => { leave(of); history.replaceState(history.state, '', `#/myday/${encodeURIComponent(token)}${of.length ? `?not=${of.join('.')}` : ''}`) }
  // All that the page says is of other runs then: whoever does not see it hears so, once it is. What put a run back is gone with that press, and the next thing to press was the table below.
  useLayoutEffect(() => {
    if (said.current && d) { tell(said.current); said.current = ''; focusBack(more.current) }
    const p = pressed.current
    if (!p || !d || typeof d === 'string') return
    pressed.current = null
    tell(`${p.at} ${p.again ? 'put back' : 'left out'}: this page is of ${plural(d.runs.length, 'run')} now`)
    if (p.again) focusBack(more.current)
  }, [d])
  const put = (r: Rec, again: boolean) => {
    pressed.current = { at: clockOf(r.wall), again }
    without(again ? not.filter((t) => t !== tokenOf(r)) : [...not, tokenOf(r)])
    tell('')
  }
  const open = (r: Rec) => void import('../social/Library').then((m) => m.openKept(r, (line) => { if (line) toast(line, { bad: true }) })).catch((e) => { console.error(e); toast("That didn't open. Try again", { bad: true }) })
  /** Whose they were; '': mine. */
  const say = (of: readonly Rec[], who: string) => void import('../store/pbs').then((m) => m.droveBy(of, who)).then(() => { said.current = who ? `${plural(of.length, 'run')} of ${who}` : 'Yours again'; choose(false); without([]); again((n) => n + 1) }, (e) => { console.error(e); toast("That wasn't kept. Try again", { bad: true }) })
  if (error) return <Failed line={error} retry={() => again((n) => n + 1)} />
  if (d === undefined) return <div class="md" aria-busy="true" aria-label="Reading your day"><Skeleton h={34} w={220} /><Skeleton h={90} radius={18} /><Skeleton h={120} radius={18} /><Skeleton h={260} radius={18} /></div>
  if (!d) return <Empty icon="flag-checkered" title="No day to show" line="Its recording is not in this browser, or has no date." action={{ label: 'Library', href: '#/library' }} />
  if (typeof d === 'string') return <Empty icon="flag-checkered" title={`${d}’s runs`} line="None of this day is yours. Under a recording’s dots in the library you can change that." action={{ label: 'Library', href: '#/library' }} />
  const { day, says, runs, recs } = d, best = runs[day.best]!, alike = day.alike.map((k) => runs[k]!.at), { next } = day, n = next && ('learned' in next ? next.learned.n : next.n), spot = n ? d.map?.at.get(n) : undefined
  const full = day.corners.some((c) => c.cells.filter((x) => x).length > 1)
  const lapOf = (k: number): string => `${tokenOf(recs[k]!)}.${recs[k]!.fastestN}`
  return (
    <div class="md">
      <header>
        <Heading title={`Your day: ${dayText(d.date)}`}>{dayText(d.date)}</Heading>
        <p class="k-meta">{[d.track ?? 'My track', plural(runs.length, 'run'), plural(recs.reduce((n, r) => n + r.lapCount, 0), 'lap')].join(' · ')}</p>
        <p class="md-best"><span class="k-meta">Best lap of the day</span><LapTime s={best.best} /><span class="k-meta">in your run at {best.at}{alike.length ? `. The best at ${alike.join(' and ')} may be as good: GPS can’t tell` : ''}</span></p>
      </header>
      {runs.length > 1 ? (
        <>
          <section class="md-next" aria-label="For your next day">
            <div><p class="k-meta">For your next day</p><h2>{says.next[0]}</h2><p>{says.next[1]}</p></div>
            {spot && d.map ? <svg viewBox={d.map.box} role="img" aria-label={`Where corner ${n} is`} style={{ '--w': d.map.r / 2 }}><path d={d.map.d} /><circle cx={spot[0]} cy={spot[1]} r={d.map.r * 1.6} /></svg> : null}
            {next ? 'learned' in next ? <a class="k-btn" href={to.mine(lapOf(next.learned.run), lapOf(next.learned.run - 1))}><Icon name="square-split-horizontal" size={20} />See both laps: {runs[next.learned.run]!.at} and {runs[next.learned.run - 1]!.at}</a>
              : <button type="button" class="k-btn" onClick={() => open(recs[next.said.at(-1)!]!)}><Icon name="play" size={20} />Open your run at {runs[next.said.at(-1)!]!.at}</button> : null}
          </section>
          <div class="md-two">
            <Points title="What got better" of={says.better} none={says.told ? 'Nothing for certain.' : 'Not told: see below.'} />
            <Points title="What did not" of={says.not} none={says.told ? 'Nothing for certain.' : 'Not told: see below.'} />
          </div>
          {says.note ? <p class="k-meta">{says.note}</p> : null}
        </>
      ) : <p class="k-meta">One run of this day is here. With a second one it says what changed, and where.</p>}
      <section>
        <p class="soc-sr" role="status">{told}</p>
        <h2 class="k-head">Your runs</h2><p class="k-meta md-what">Usual lap: the middle one of your clean laps.</p>
        <ul class="md-runs">
          {runs.map((r, k) => (
            <li key={recs[k]!.id} class={k === day.best ? 'top' : undefined}>
              <button type="button" class="md-run" onClick={() => open(recs[k]!)} aria-label={`Open your run at ${r.at}: best lap ${lapTime(r.best)}${day.usual[k] ? `, usual lap ${lapTime(day.usual[k]!)}` : ''}`}>
                <b>{r.at}</b><span class="md-t"><LapTime s={r.best} /><small>best lap</small></span><span class="md-t"><span>{day.usual[k] ? lapTime(day.usual[k]!) : '–'}</span><small>{day.usual[k] ? 'usual lap' : 'too few laps'}{d.part[k] ? ', a part is missing' : ''}</small></span>
              </button>
              {some ? <button type="button" class="k-btn small" onClick={() => put(recs[k]!, false)} aria-label={`Not mine: the run at ${r.at}`}>Not mine</button> : null}
            </li>
          ))}
        </ul>
        {runs.length > 1 ? <p class="k-meta"><button ref={more} type="button" class="md-back" aria-expanded={some} onClick={() => choose(!some)}>{some ? 'Done' : 'Not all yours? Say who drove'}</button>{some && !d.out.length ? ' Press what somebody else drove; then you can say who.' : ''}</p> : null}
        {d.out.length ? <p class="k-meta">Left out: {d.out.map((r) => <button key={r.id} type="button" class="md-back" onClick={() => put(r, true)}>{clockOf(r.wall)}, put back</button>)}</p> : null}
        {d.out.length ? <form class="md-who" onSubmit={(e) => { e.preventDefault(); const who = String(new FormData(e.currentTarget).get('who')).trim(); if (who) say(d.out, who) }}>
          <label>Who drove {d.out.length > 1 ? 'them' : 'it'}?<input name="who" maxLength={40} autocomplete="off" defaultValue={d.others[0]?.driver} /></label><button type="submit" class="k-btn">Keep that</button>
          <p class="k-meta">Then none of it counts for your days and bests. Without a name it is left out of this page alone.</p>
        </form> : null}
        {d.other ? <p class="k-meta">{plural(d.other, 'more recording')} of this day left out: of another track or kart, the next file of one of these, or kept without laps (open the file again).</p> : null}
      </section>
      {[...new Set(d.others.map((r) => r.driver!))].map((who) => {
        const of = d.others.filter((r) => r.driver === who), top = d.alike.filter((r) => r.driver === who).sort((a, b) => a.fastestS! - b.fastestS!)[0], by = top ? top.fastestS! - best.best : 0
        return <section key={who} aria-label={`${who}’s runs`}>
          <h2 class="k-head">{who}</h2>
          {top ? <p>Best lap {lapTime(top.fastestS)} at {clockOf(top.wall)}: {Math.abs(by).toFixed(2)} s {by < 0 ? 'quicker' : 'slower'} than yours. <a class="soc-link" href={to.mine(`${tokenOf(top)}.${top.fastestN}`, lapOf(day.best))}>See both laps</a></p> : null}
          <p class="k-meta">{of.map((r) => <button key={r.id} type="button" class="md-back" onClick={() => open(r)}>{clockOf(r.wall)}</button>)}<button type="button" class="md-back" onClick={() => say(of, '')}>{of.length > 1 ? 'These were' : 'This was'} mine</button></p>
        </section>
      })}
      {runs.length > 1 && full ? (
        <section>
          <h2 class="k-head">Corner by corner</h2>
          {[day.lap, ...day.corners.map((c) => c.cells)].every((v) => v.every((c) => !c || c.top)) ? <p class="k-meta">From run to run no corner changed for certain.</p> : <>
          <p class="k-meta">How many seconds slower than your quickest run there. ✓: the quickest, or too near for GPS to tell. The straight after a corner counts with it.</p>
          <div class="md-wide" tabIndex={0} role="region" aria-label="Corner by corner"><table class="md-grid" aria-label="Seconds slower than your quickest run in each corner">
            <thead><tr><td />{runs.map((r, k) => <th key={recs[k]!.id} scope="col">{r.at}</th>)}</tr></thead>
            <tbody>{day.corners.filter((c) => c.cells.filter((x) => x).length > 1).map((c) => <Cells key={c.n} name={`Corner ${c.n}`} of={c.cells} />)}<Cells name="Usual lap" of={day.lap} /></tbody>
          </table></div></>}
        </section>
      ) : null}
    </div>
  )
}
