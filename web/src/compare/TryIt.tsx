// Right under the films (SRV-43): the one thing to try at the corner that is shown, as the quicker lap does it, and the press that puts it on the card.
// Of the corner that was chosen, else the one the films play by themselves, else the one that costs the most. What plays by itself has its figure on the
// film, and that may be of the corner with the way to it: a second one here was taken for the same (SRV-73).
// It is there for every corner, also for one where there is nothing to try (SRV-95): it then leads to the one that costs the most, and what stands under it keeps its place.
import { useRef } from 'preact/hooks'
import { hundredths } from '../app/format'
import { Icon } from '../kit/Icon'
import { DeltaPill } from '../kit/marks'
import { litIn } from './lit'
import { nameIn } from './names'
import { PickCorner } from './PickCorner'
import { sides, tryable } from './names'
import { signed } from './say'
import { type Studio, useStudio } from './store'
import { aheadAt, lostAt, noneAt, noneIn, tryAt, whereAt } from './toTry'
import { partLevel } from './types'
import { cornerOn, goTo, isOn, isThird, rowsOf } from './walk'
import { Later } from '../social/ui'
import './TryIt.css'

const word = () => import('./Word')

export default function TryIt({ st }: { st: Studio }) {
  const answer = useStudio(st, (s) => s.answer), slots = useStudio(st, (s) => s.slots), focus = useStudio(st, (s) => s.focus), part = useStudio(st, (s) => s.part), named = useStudio(st, (s) => s.names), usual = useStudio(st, (s) => (s.by === 'usual' ? s.usual : null)), stretch = useStudio(st, (s) => s.stretch), who = sides(slots, focus), went = useRef(-Infinity)
  if (!who || !tryable(slots, focus)) return null
  if (!answer || answer.laps.length !== slots.length) return <div class="ti wait" aria-busy="true" />
  const own = slots[who.own]!, vs = slots[who.vs]!, { most, there } = litIn(answer, { slots, focus, part, stretch, by: usual ? 'usual' : 'lap', usual }, cornerOn(st))!
  const name = nameIn(slots, vs, own).replace(/^Your\b/, 'your').replace(/^You$/, 'your other lap'), where = most ? null : whereAt(answer, who.own, who.vs, name) ?? aheadAt(answer, who.own, who.vs, name, focus === who.vs && !vs.post.mine), way = where?.at
  // What is played may be a corner with the way to it, where the corner alone is level: "C1. Level here" stood under "You lose most in C1 with the way to it". So that is told as it is, also once it was pressed.
  const held = way && isOn(st, way.x) ? null : part ?? there?.part ?? null, c = held === null ? most?.c : answer.corners.find((k) => k.part === held), ms = c ? lostAt(answer, c, who.own, who.vs) : null
  if (!c || ms === null) return (
    <section class="ti" aria-label={c ? `C${c.n}: nothing to try` : 'What to try'}>
      <header><h2>{c ? `${/^(Level|You|GPS|A trade|C\d)/.test(noneAt(answer, c, who.own, who.vs)) ? '' : 'Try in '}C${c.n}` : held === null ? where?.head ?? 'Nothing for you to try' : answer.parts[held]!.name.replace(' to ', ' \u2013 ')}</h2></header>
      <p>{c ? noneAt(answer, c, who.own, who.vs).replace(/(\d) (?=(?:m|ft|km\/h|mph|s)\b)/g, '$1\u00a0') : held === null ? where?.says.replace(/(\d) s\b/g, '$1\u00a0s') ?? noneIn(answer, who.own, who.vs) : 'What to try is told for corners.'}</p>
      {/* What a coach may tell them of it: it was gone once the corner was pressed. Not under one's own lap, where the card would grow and the page jump from corner to corner. */}{c && focus === who.vs && vs.post.author.id !== own.post.author.id && tryAt(answer, c, who.vs, who.own) ? <p>For {name} to try: {((t) => t[0]!.toLowerCase() + t.slice(1))(tryAt(answer, c, who.vs, who.own)).replace(/(\d) (?=(?:m|ft|km\/h|mph)\b)/g, '$1\u00a0')}</p> : null}
      {!c && held === null && where?.how ? <p class={where.c && 'ti-why k-meta'}>{where.how.replace(/(\d) (?=(?:km\/h|mph)\b)/g, '$1\u00a0')}</p> : null}
      {most ? /* With its way out, where the list has the two as one: "Go to C6: you lose 0.31 s" stood under "You lose most in C6 with the way out, 0.54 s" (SRV-104.37). */ <button type="button" class="k-btn" onClick={() => { went.current = performance.now(); if (most.whole) goTo(st, most.whole.x); else st.select(most.c.part) }}><Icon name="skip-forward" size={20} />Go to {most.whole?.x.name ?? `C${most.c.n}`}: you lose {signed(most.whole?.ms ?? most.ms).slice(1)} s</button>
        : way && !isOn(st, way.x) ? <button type="button" class="k-btn" onClick={() => goTo(st, way.x)}><Icon name="play" size={20} fill />{c && !way.won ? `Go to ${way.name}: you lose ${hundredths(way.x.ms)} s` : `Watch ${way.name}`}</button> : null}
      {held === null && where?.c ? <PickCorner st={st} corner={where.c} main /> : null}
      {c && own.post.track.id ? <Later key="word" load={word} with={{ trackId: own.post.track.id, c, own, vs, tip: false }} quiet /> : null}
    </section>
  )
  const says = tryAt(answer, c, who.own, who.vs)
  // Pressed under "You lose most in C6 and out of it, 0.54 s", that figure was gone, and +0.306 stood here (two of two).
  const rows = !(part === null && stretch[0] <= 0 && stretch[1] >= 1) && !who.vs ? rowsOf(answer, who.own) : null, whole = rows?.lose.find((x) => x.from !== x.to && !isThird(x) && (part === null ? isOn(st, x) : !!x.of && !x.run && part === c.part && x.from === part) && x.ms > ms)
  const share = (all: number, of: string, more = '') => <p class={`ti-why k-meta${more}`}>{hundredths(ms)} of the {hundredths(all)} s that {of.replace(/^The /, 'the ')} costs is in C{c.n}.</p>
  return (
    <section class="ti" data-chosen={(part !== null && !who.vs && who.own === focus) || undefined} aria-label={`To try in C${c.n}`}>
      <header><h2>{says ? 'Try in' : 'In'} C{c.n}</h2><span>{who.own === focus && slots.length < 3 ? null : <><i class="cs-dot" data-slot={who.own} aria-hidden="true">{who.own + 1}</i> You, </>}{says ? `as ${name} does` : `against ${name}`}</span>{named && part === null ? null : <DeltaPill keep s={ms / 1000} level={partLevel(answer.parts[c.part]!, who.own, who.vs) / 1000} size="m" />}</header>
      {whole && part === null ? share(whole.ms, whole.name) : null}
      {held === null && most?.why ? <p class="ti-why k-meta">{most.why}</p> : null}
      <p>{says.replace(/(\d) (?=(?:m|ft|km\/h|mph)\b)/g, '$1\u00a0') || 'No one thing stands out here. Watch both films.'}</p>
      {/* What to do comes first; on a phone this took the button under the thumb out of sight. */}{whole && part !== null ? share(whole.ms, whole.name, ' wide') : null}
      <PickCorner st={st} corner={c} main since={went.current} />
      {own.post.track.id ? <Later key="word" load={word} with={{ trackId: own.post.track.id, c, own, vs, tip: true }} quiet /> : null}
    </section>
  )
}
