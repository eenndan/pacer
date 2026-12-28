// Small pieces of a comparison (WEB-222): its two drivers, what was measured, a note's words, the corners.
import { backAt, levelSays } from '../compare/say'
import { U, hundredths } from '../app/format'
import type { AnalysisNote } from '../community/types'
import type { CompareAnswer } from '../compare/types'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { LapTime } from '../kit/marks'
import { againstOf } from '../compare/names'
import { nameBeside } from '../compare/whoQuicker'
import { Result } from '../compare/Result'
import type { LapPost } from '../social/contracts'
import { to } from '../social/routes'
import { LAP, REF, clockAt, cornerAt, cornerFacts, cornersIn, factsAt, placeName, spanOf, speedHere, type Fact, letterOf } from './model'
import { useNumbers } from './seat'
import './parts.css'

/** Slot 0, orange, is the lap to learn from; slot 1, blue, the learner's. The number says it as well as the colour. */
export const Slot = (props: { slot: 0 | 1 }) => <i class={`an-slot s${props.slot}`} aria-hidden="true">{useNumbers()[props.slot]}</i>

/** Both drivers, each a way to their lap. */
export function Drivers(props: { a: LapPost; b: LapPost }) {
  const { a, b } = props, one = (p: LapPost, slot: 0 | 1, other: LapPost) => (
    <a class="an-driver" href={to.lap(p.id)} aria-label={`${p.author.name}'s lap`}>
      <Avatar user={p.author} size={40} /><span><b><Slot slot={slot} /><span>{nameBeside(p, other)}</span></b><LapTime s={p.lapTimeS} size="m" /></span>
    </a>
  )
  const apart = [a.vehicleClass === b.vehicleClass ? '' : `${b.vehicleClass} and ${a.vehicleClass}`, a.conditions === b.conditions ? '' : `${b.conditions} and ${a.conditions.toLowerCase()}`].filter(Boolean)
  return (
    <><Result a={a} b={b} no={useNumbers()} all class="big" />
    <div class="an-drivers">
      {one(b, 0, a)}{one(a, 1, b)}
      {apart.map((s) => <span key={s} class="an-apart"><Icon name="warning-circle" size={18} />{s}</span>)}
    </div></>
  )
}

const MARK = { gain: '▲', loss: '▼', level: '' } as const
const WORD: Record<Fact['what'], string> = { Time: '', Slowest: 'at the slowest point', Brakes: '', Exit: 'on the way out', Speed: '' }
type Laps = readonly [ref: LapPost, lap: LapPost]
/** Only one of the two has a brake point there: that stood in the table and was missing beside the note (SRV-104). */
export const brakesAt = (t: string): string => (t === 'brief' ? 'brakes only briefly' : t === 'after it' ? 'brakes only past the apex' : t === '–' ? 'no braking found' : `brakes ${t} ${U.dist} before the apex`)
/** The measured facts of a note. Nobody types them. Whose they are stands before them (WEB-306): the quicker driver reads them too. */
export function Facts(props: { cmp: CompareAnswer; note: Pick<AnalysisNote, 'atM' | 'toM' | 'drawing'>; laps: Laps }) {
  const all = factsAt(props.cmp, props.note), cs = cornersIn(props.cmp, spanOf(props.cmp, props.note)), back = cs.length === 1 ? -backAt(props.cmp, cs[0]!, LAP, REF) : 0 /* Compare lists such a corner as traded, and another one as the second worst (SRV-104) */, here = all.some((f) => f.what === 'Speed') ? '' : speedHere(props.cmp, props.note), said = all.filter((f, i) => !i || f.what === 'Brakes' && !f.says && f.lap !== f.ref || f.says && f.says !== 'level' && f.says !== 'about the same place')
  return (
    <p class="an-facts">
      <b>{againstOf(props.laps[1], props.laps[0])}</b>
      {said.map((f) => <span key={f.what} class={f.tone}><Mark tone={f.tone} />{f.what === 'Brakes' ? (f.says ? `brakes ${f.says}` : `${brakesAt(f.lap)}, against ${brakesAt(f.ref).replace(/^brakes /, '')}`) : f.says}{WORD[f.what] ? ` ${WORD[f.what]}` : ''}</span>)}
      {back > 0 ? <span class="level">{hundredths(back)} s of it won back on the way out</span> : null}
      {here ? <span class="level">{here}</span> : null}
    </p>
  )
}
const Mark = (props: { tone: Fact['tone'] }) => (MARK[props.tone] ? <i aria-hidden="true">{MARK[props.tone]}</i> : null)

/** When it is, of a note that is of one place. */
export function Clock(props: { cmp: CompareAnswer; note: AnalysisNote }) { const s = clockAt(props.cmp, props.note); return s ? <span class="k-meta tnum">{s}</span> : null }
export function NoteWords(props: { cmp: CompareAnswer; note: AnalysisNote; n: number; laps: Laps; children?: preact.ComponentChildren }) {
  const { cmp, note } = props
  return (
    <>
      <p class="an-place"><b class="an-num">{letterOf(props.n - 1)}</b><span class="k-head">{placeName(cmp, note)}</span><Clock cmp={cmp} note={note} />{note.drawing ? <Icon name="pencil-simple" size={18} label="With a drawing" /> : null}{props.children}</p>
      {note.text ? <p class="an-words">{note.text}</p> : null}
      <Facts cmp={cmp} note={note} laps={props.laps} />
    </>
  )
}

/** Every corner, both laps, in figures. A corner with a note says its number. */
export function CornerTable(props: { cmp: CompareAnswer; names: readonly [ref: string, lap: string]; notes: readonly AnalysisNote[]; onGo: (from: number, to: number) => void }) {
  const { cmp, notes } = props
  if (!cmp.corners.length) return null
  const noted = (n: number) => notes.findIndex((x) => { const [a, b] = spanOf(cmp, x); return cornerAt(cmp, (a + b) / 2)?.n === n })
  return (
    <section class="an-table" aria-labelledby="an-corners">
      <h2 class="k-head" id="an-corners">Corner by corner</h2>
      <p class="k-meta">{props.names[1]}, against {props.names[0].replace(/^You$/, 'you')}: + is time lost in that corner alone, − is time won.</p>
      <div class="an-scroll" tabIndex={0} role="group" aria-label="Corner by corner">
        <table>
          <thead><tr><th scope="col">Corner</th><th scope="col">Time, s</th><th scope="col">Slowest, {U.speed}</th><th scope="col">Brakes before, {U.dist}</th><th scope="col">Exit, {U.speed}</th></tr></thead>
          <tbody>
            {cmp.corners.map((c) => {
              const f = cornerFacts(cmp, c), get = (w: Fact['what']) => f.find((x) => x.what === w), i = noted(c.n)
              const cell = (w: Fact['what']) => { const x = get(w); return <td class={x?.tone}>{x ? <><span class="an-two"><span class="s0">{x.ref}</span><span class="s1">{x.lap}</span></span><small><Mark tone={x.tone} />{x.says}{w === 'Brakes' && /longer|shorter/.test(x.says) ? ' on them' : ''}</small></> : <span class="k-meta">–</span>}</td> }
              return <tr key={c.n}><th scope="row"><button type="button" class="an-go" onClick={() => props.onGo(c.enter, c.exit)}><Icon name="play" size={16} fill />C{c.n}{i >= 0 ? <b class="an-num">{letterOf(i)}</b> : null}</button></th>{cell('Time')}{cell('Slowest')}{cell('Brakes')}{cell('Exit')}</tr>
            })}
          </tbody>
        </table>
      </div>
      <p class="k-meta an-key"><Slot slot={0} />{props.names[0]}<Slot slot={1} />{props.names[1]}<span>Level by GPS: {levelSays(cmp, LAP, REF).split(',')[0]}.</span></p>
    </section>
  )
}
