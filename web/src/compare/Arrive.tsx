// What the comparison does when it is come to (WEB-329): both films play the lap, muted, from the line to the line (SRV-104.33), and one line over them says where the most is lost, with the way there.
// They played that corner, over and over: who had come for two laps never saw them start, nor who was first (six of six). An address that names a place has none of this; a place gone to by hand,
// a part, or another lap ends it.
import { render } from 'preact'
import { useEffect } from 'preact/hooks'
import { hundredths } from '../app/format'
import { reducedMotion } from '../kit/theme'
import { Icon } from '../kit/Icon'
import type { Studio } from './store'
import { nameIn, nameOf } from './names'
import { elsewhere, gapOf, lapMs } from './say'
import { sayIn } from './lit'
import { alongAt } from './toTry'
import { partLevel } from './types'
import { type Item, first, goTo, isThird, shown } from './walk'
import './Arrive.css'

interface Most { name: string; most: string; says: string; /** What it leads to; null: nowhere. */ it: Item | null }
/** What the ranking puts first, by the list that is open (walk.ts `first`): the film, its line, the row under it, the headline and the list name one part.
 *  null: level in every part. */
function mostOf(st: Studio): Most | null {
  const { answer, focus } = st.s, usual = shown(st), x = answer && focus ? first(answer, focus, usual) : null
  if (!x || !answer) return null
  const now = !usual && document.querySelector('.cs-phone') ? sayIn(answer, st.s) : null
  if (now) return { it: now.it, name: '', most: now.says, says: `${hundredths(now.it.ms)} s lost` }
  // Lost alike all round the lap, no part of it is where the most is: the same is said under the films (SRV-104.34).
  if (!usual && (x.ms > 0 ? alongAt(answer, focus, 0) : alongAt(answer, 0, focus))) { const me = nameIn(st.s.slots, st.s.slots[focus]!); return { it: null, name: 'all along the lap', most: `${me} ${x.ms > 0 ? 'lose' : 'win'}${me === 'You' ? '' : 's'}`, says: `${hundredths(gapOf(answer, focus))} s` } }
  // Who, too: "Most lost: C8, 0.20 s, won back" was understood by none of five (SRV-104.23).
  const me = usual ? nameOf(st.s.slots[focus]!.post) : nameIn(st.s.slots, st.s.slots[focus]!)   // what is usual is the driver's: "Lap 5 usually loses most in C4" (SRV-104.29). Else not "beside the first": that made "Your other lap" of the slower of one's own two, and the quicker one is called that
  // The film is of this lap: its own figure, where GPS can tell it; else what is usual, as that is why this part plays (SRV-69).
  const ps = answer.parts.slice(x.from, x.to + 1), own = ps.reduce((s, p) => s + p.ms[focus]! - p.ms[0]!, 0), told = !usual || (own > 0 === x.ms > 0 && Math.abs(own) >= Math.max(...ps.map((p) => partLevel(p, 0, focus))))
  return { it: x, name: x.name.replace(' to ', x.run ? ' to ' : ' \u2013 '), most: `${me} ${usual ? 'usually ' : ''}${x.ms > 0 ? 'lose' : 'win'}${me === 'You' ? '' : 's'} most in`, says: told ? `${hundredths(usual ? own : x.ms)} s${usual ? ' on this lap' : ''}${x.ms > 0 && !isThird(x) && own > Math.max(0, gapOf(answer, focus)) + 5 ? elsewhere(gapOf(answer, focus), me === 'You', lapMs(answer, focus)) : ''}` : `${hundredths(x.ms)} s, ${own * x.ms > 0 ? 'too close to tell' : 'but not'} on this lap` }
}
/** ms the films wait for what is usual; begun without it, the list stays the one it was (Usual.tsx). */
const RANKING = 2500
const saves = (): boolean => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData

export default function Arrive({ st }: { st: Studio }) {
  useEffect(() => {
    if (reducedMotion() || saves()) return
    const off = new AbortController(), on = { capture: true, signal: off.signal }, line = document.createElement('div'), leave: (() => void)[] = []
    line.className = 'cs-most'
    let most: Most | null = null, begun = false, ran = false, slept = false, timer = 0, was = st.s, stood = st.at, since = 0, at = Infinity, itsOwn = 0
    /** `on`: the films go on, through the lap. */
    const end = () => {
      if (off.signal.aborted) return
      off.abort()
      st.held = false
      st.set({ names: false })
      clearInterval(timer)
      for (const f of leave) f()
      render(null, line)
      line.remove()
    }
    const start = () => {
      const { answer, slots, pair } = st.s, stage = document.querySelector('.cmp-stage'), films = stage?.querySelectorAll('video') ?? []
      if (begun || !answer || !st.engine || !stage || document.hidden) return
      since ||= performance.now()
      if (!most && st.s.by === 'usual' && !(st.s.ranked?.of === answer && st.s.ranked.focus === st.s.focus) && performance.now() - since < RANKING) return   // asked for in the address
      if (!most && (most = mostOf(st))) {
        const m = most
        was = st.s
        st.set({ names: true })
        stage.append(line)
        // All of it is the way there: pressed beside its sign, the films only stopped (two of two).
        const it = m.it, words = <span><b>{`${m.most} ${m.name.replace(/^The /, 'the ')}`.trim()}</b> <span class="tnum">{m.says}</span></span>
        render(it ? <button type="button" aria-label={`${`${m.most} ${m.name}`.trim()}, ${m.says}. Watch it`} onClick={() => { end(); goTo(st, it) }}>{words}<i><Icon name="play" size={16} fill /><span>Watch it</span></i></button> : <p>{words}</p>, line)
      }
      // A film that is on its way is waited for, not the map in its place.
      if (pair.some((i) => { const m = slots[i]?.post.media; return m && m.state !== 'failed' && !m.video }) || [...films].some((v) => v.readyState < 1)) return
      begun = st.held = true
      at = performance.now()
      clearInterval(timer)
      was = st.s
      st.seek(0)
      if (!st.engine.playing) st.engine.toggle()
    }
    leave.push(st.on(() => {
      // `end` tells the store, and is heard here once more: that took a corner chosen while they went round for one nobody chose, and its place was in no link, message or note (SRV-104).
      if (off.signal.aborted) return
      // Another stretch was chosen, or the race, while the films were still on their way (SRV-95): they came, and played the first one under the other's name.
      if (!begun && (st.s.stretch !== was.stretch || st.s.race)) return end()
      // Stopped by hand it stands at a place, which the address names. Not let play, or still on its way there, it stands at one nobody chose.
      if (begun) st.held = !ran || st.s.playing
      if (most && (st.s.by !== was.by || st.s.focus !== was.focus)) return end()   // another list, another first
      // Laid anew by the films (SRV-51): what was lost there is another figure now.
      if (begun && (st.s.answer !== was.answer || st.s.stretch !== was.stretch || st.s.slots !== was.slots && st.s.slots.map((x) => x.key).join() !== was.slots.map((x) => x.key).join() || st.s.race || st.s.focus !== was.focus)) end()
    }), st.onCursor(() => {
      // Another place was gone to while the films were on their way still.
      if (!begun) { if (Math.abs(st.at - stood) > 1e-6) end(); return }
      const e = st.engine, itself = !!e?.ran && e.place === st.at
      if (itself) itsOwn = st.at
      ran ||= itself
      // Stopped before they had run, and then sent somewhere by hand: a place was chosen all the same (its own way to the beginning is not one), and the post and the message begin there.
      if (!ran && !st.s.playing && st.at > 0.002) { ran = true; st.held = false }
      // Sent there by a hand, that is; at rest it moves by a frame, also at the line.
      if (!itself && Math.abs(st.at - itsOwn) > 0.02) end()
    }))
    // Whoever pressed "Play" as they began by themselves wanted them to play, not to stop (SRV-74).
    // What the button said as it was pressed: a press on "Pause" just then was taken for that one, the films ran on, and the place gone to next was in no post (SRV-104).
    let ranAsPressed = false
    for (const e of ['pointerdown', 'keydown'] as const) addEventListener(e, () => { ranAsPressed = st.s.playing }, on)
    addEventListener('click', (e) => { if (!ranAsPressed && Math.abs(e.timeStamp - at) < 400 && (e.target as Element).closest?.('.cmp-play')) return e.stopPropagation(); if ((e.target as Element).closest?.('.cmp-parts button, .cs-share')) end() }, on)
    addEventListener('keydown', (e) => { if ((e.key === '0' || e.key === 'Escape') && !document.querySelector('dialog[open]')) end() }, on)
    document.addEventListener('visibilitychange', () => {
      const e = st.engine
      if (!begun) return start()
      if (document.hidden ? e?.playing : slept) { slept = document.hidden; e?.toggle() }
    }, on)
    timer = window.setInterval(start, 60)
    start()
    return end
  }, [st])
  return null
}
