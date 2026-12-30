// A lap corner by corner (WEB-215, SRV-103): how good each was, held against the quickest lap there without a press, and one tap from playing round and round. Its speeds are a press away:
// "85, 93 in, 88 out, 2.87 s" stood in every row and told eight of eight nothing.

import { useMemo, useState } from 'preact/hooks'
import { U, kmh, lapTime, metres } from '../app/format'
import { Skeleton } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { BACK, equalSaid, lapSaid, sinceSaid, verdictSaid, verdicts, type Verdict } from './cornerSays'
import './driven.css'
import { type Held, whomOf } from './heldTo'
import { type Corner, type CornerRow, type Pass, comparedOf } from './learn'
import { atFraction } from './maths'
import type { LapPost } from './contracts'
import { to } from './routes'
import { Failed, type Loaded } from './ui'

const MANY = 10, SHOWN = 7
const speeds = (p: Pass): string => `${kmh(p.entry)} in · ${kmh(p.min)} slowest · ${kmh(p.exit)} out`
const brakes = (p: Pass): string => (p.brakeM === null ? 'no braking' : `starts to brake ~${metres(p.brakeM)} before the apex`)

export function Driven(props: {
  post: LapPost; /** What it is held against (heldTo.ts). */ got: Loaded<Held | null>
  /** The corner that goes round. */ looping: number | null; now: number | null
  onLoop: (c: Corner) => void; onComment: (c: Corner) => void
  /** In a column beside the film: the figures under each other, where the sentences came to six lines (SRV-103). */ narrow?: boolean
}) {
  const { post, got } = props, [all, setAll] = useState(false), h = got.data
  const told = useMemo(() => {
    if (!h) return null
    const { compared: { rows } } = comparedOf(h.answer, h.by ? 1 : 0)
    return { rows, says: h.by ? verdicts(h.answer) : null }
  }, [h])
  if (got.error) return <Failed line={got.error} retry={got.retry} />
  if (!h || !told) return <Skeleton h={560} radius="var(--r-m)" />
  if (!told.rows.length) return <p class="k-meta">No corner stands out on this line.</p>
  const { by, answer } = h, a = answer.laps[0]!.lap, { says } = told, rows = all || told.rows.length <= MANY || told.rows.slice(SHOWN, -1).some((r) => r.n === props.looping) /* gone to by keys */ ? told.rows : [...told.rows.slice(0, SHOWN), told.rows.at(-1)!]
  const cond = ` in the ${post.conditions.toLowerCase()}`, cls = `${post.vehicleClass} lap here${post.conditions === 'Dry' ? '' : cond}`
  const timeOf = (r: Corner) => `${(atFraction(a.t, r.exit) - atFraction(a.t, r.enter)).toFixed(2)} s`
  return (
    <div class="dr">
      {by ? <div class="dr-head"><p>{by.is === 'next' ? <>This is the quickest {cls}. Against the next, </> : by.is === 'first' ? <>Against the quickest {cls}, </> : by.is === 'other' ? <>Against the quickest other {post.vehicleClass} here{post.conditions === 'Dry' ? '' : cond}, </> : 'Against '}<a href={to.compare(by.id, post.id)}>{by.name === 'you' ? 'yours' : by.name}, {lapTime(by.lapTimeS)}</a>{by.on ? ` (${by.on})` : ''}</p>
        {/* "The grey lines" were looked for by six of six, and found by none (SRV-101): a line that is held against the second lap names it. */}
        {h.second && rows.some((r) => says?.some((x) => x.n === r.n && x.since !== null)) ? <p>Some corners also against {h.second.name}, {lapTime(h.second.lapTimeS)}{h.second.on ? ` (${h.second.on})` : ''}</p> : null}
        <p class="dr-sum"><b>{lapSaid(answer, whomOf(by), post.lapTimeS, by.lapTimeS)}</b></p></div>
        : h.none === 'failed' ? <Failed line="The lap to hold it against didn't load." retry={got.retry} />
        : <div class="dr-head"><p>{h.none === 'road' ? 'The other lap goes another way round, so its corners say nothing of these.' : `Nobody else has driven a ${post.vehicleClass} here${cond} yet: there is nothing to hold it against.`}</p></div>}
      <ul>
        {rows.map((r: CornerRow) => {
          const loop = props.looping === r.n, v: Verdict | undefined = says?.find((x) => x.n === r.n), since = v && h.second ? sinceSaid(v, h.second.name) : '', back = v?.why === BACK, good = v ? verdictSaid(v, by!.name) : `${kmh(r.a.min)} ${U.speed} at the slowest point`, last = r === told.rows.at(-1)
          return (
            <li key={r.n} class={`${loop ? 'loop' : ''} ${props.now === r.n ? 'now' : ''}`}>
              <button type="button" class="dr-go" aria-pressed={loop} onClick={() => props.onLoop(r)}>
                <span class="dr-play"><Icon name={loop ? 'pause' : 'play'} fill size={18} /><span class="soc-sr">{loop ? 'Stop' : 'Play'} </span></span>
                <span class="dr-name"><b>C{r.n}</b><span>{last ? 'Last corner' : r.left ? 'Left' : 'Right'}</span></span>
                <span class={`dr-says ${v?.is ?? ''}`}><b>{good}{back ? `, ${BACK}` : ''}</b>{v?.why && !back ? <span>{v.why}</span> : null}{since ? <span>{since}</span> : null}</span>
                {loop && props.narrow ? <span class="dr-tab" aria-hidden="true">
                  <i /><i>In</i><i>Slowest</i><i>Out</i><i>Time, s</i><i>Brakes</i>
                  {[['This lap', r.a, a] as const, ...(by ? [[by.name === 'you' ? 'You' : by.name, r.b, answer.laps[1]!.lap] as const] : [])].map(([who, p, l]) => <><b>{who}</b><b>{kmh(p.entry)}</b><b>{kmh(p.min)}</b><b>{kmh(p.exit)}</b><b>{(atFraction(l.t, r.exit) - atFraction(l.t, r.enter)).toFixed(2)}</b><b>{p.brakeM === null ? '–' : metres(p.brakeM)}</b></>)}
                </span> : null}
                <span class={`dr-fig ${props.narrow ? 'soc-sr' : ''}`}><span>This lap: {speeds(r.a)} {U.speed}</span>{by ? <span>{by.name === 'you' ? 'You' : by.name}: {speeds(r.b)}</span> : null}<span>{timeOf(r)} in the corner, {brakes(r.a)}{by ? `; ${by.name === 'you' ? 'you' : by.name}: ${r.a.brakeM === null && r.b.brakeM === null ? 'neither' : r.b.brakeM === null ? 'no braking' : r.a.brakeM !== null && metres(r.a.brakeM) === metres(r.b.brakeM) ? 'the same' : `~${metres(r.b.brakeM)}`}` : ''}</span></span>
              </button>
              <button type="button" class="k-icon-btn dr-say" aria-label={`Comment on C${r.n}`} title="Comment on this corner" onClick={() => props.onComment(r)}><Icon name="chat-circle" size={20} /></button>
            </li>
          )
        })}
      </ul>
      {rows.length < told.rows.length ? <button type="button" class="k-btn small dr-more" onClick={() => setAll(true)}>All {told.rows.length} corners</button> : null}
      {by ? <p class="k-meta dr-foot">{equalSaid(answer)}</p> : null}
    </div>
  )
}
