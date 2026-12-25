// What the comparison does when it is come to (WEB-329): both films play the part where the most is lost, muted, over and over, and one line over them says which.
// The lap is not narrowed to it: any touch of the controls ends the hold, and the films go on through the lap. An address that names a place has none of this.
import { render } from 'preact'
import { useEffect } from 'preact/hooks'
import { gap } from '../app/format'
import { reducedMotion } from '../kit/theme'
import { Icon } from '../kit/Icon'
import { runsOf, widestThird } from './spread'
import type { Studio } from './store'
import { type Span, partLevel } from './types'
import './Arrive.css'

interface Most { name: string; says: string; span: Span }
/** Where the lap in focus loses the most by more than GPS can miss; where it loses nowhere, where it wins the most; null: level in every part. */
function mostOf(st: Studio): Most | null {
  const { answer, focus } = st.s
  if (!answer || !focus) return null
  const third = widestThird(answer, focus), blind = (from: number, to: number) => [0, focus].some((i) => answer.spans[i]!.holes.some(([a, b]) => a < to && b > from))
  const parts = answer.parts.map((p, i) => ({ name: p.name.replace(' to ', ' – '), ms: st.lossMs(i), span: () => st.stretchOf(i), is: Math.abs(st.lossMs(i)) >= partLevel(p, 0, focus) && !blind(p.from, p.to) })).filter((p) => p.is)
  const all: { name: string; ms: number; span: () => Span }[] = parts.length ? parts : runsOf(answer, focus).map((r) => ({ name: r.name, ms: r.ms, span: () => r.span }))
  if (!all.length && third) all.push({ name: `The ${third.name} third`, ms: third.ms, span: () => third.span })
  const top = all.sort((a, b) => b.ms - a.ms)[0], most = top && top.ms > 0 ? top : all[all.length - 1]
  return most ? { name: most.name, says: gap(most.ms / 1000), span: most.span() } : null
}
const saves = (): boolean => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData

export default function Arrive({ st }: { st: Studio }) {
  useEffect(() => {
    if (reducedMotion() || saves()) return
    const off = new AbortController(), on = { capture: true, signal: off.signal }, line = document.createElement('div'), leave: (() => void)[] = []
    line.className = 'cs-most'
    let most: Most | null = null, mine: unknown = null, begun = false, slept = false, timer = 0, was = st.s
    /** `on`: the films go on, through the lap. */
    const end = () => {
      if (off.signal.aborted) return
      off.abort()
      st.held = false
      clearInterval(timer)
      for (const f of leave) f()
      render(null, line)
      line.remove()
      // Another stretch was chosen: the player keeps to that one.
      if (begun && st.s.stretch === was.stretch) st.engine?.keep(st.s.loop ? [0, 1] : null)
    }
    const whole = () => { const e = st.engine; end(); st.seek(0); if (e && !e.playing) e.toggle() }
    /** The engine is made anew as each film comes. */
    const hold = () => { const e = st.engine; if (e && e !== mine) { mine = e; if (most) e.keep(most.span) } }
    const start = () => {
      const { answer, slots, pair } = st.s, stage = document.querySelector('.cmp-stage'), films = stage?.querySelectorAll('video') ?? []
      if (begun || !answer || !st.engine || !stage || document.hidden) return
      if (!most && (most = mostOf(st))) {
        const m = most
        stage.append(line)
        render(<><b>{m.name}</b> <span class="tnum">{m.says}</span><button type="button" onClick={whole}><Icon name="path" size={16} />Whole lap</button></>, line)
      }
      // A film that is on its way is waited for, not the map in its place.
      if (pair.some((i) => { const m = slots[i]?.post.media; return m && m.state !== 'failed' && !m.video }) || [...films].some((v) => v.readyState < 1)) return
      begun = st.held = true
      clearInterval(timer)
      was = st.s
      hold()
      st.seek(most ? most.span[0] : 0)
      if (!st.engine.playing) st.engine.toggle()
      // Not allowed to play by itself: the sign to press, as ever.
      setTimeout(() => { if (!off.signal.aborted && !document.hidden && !st.engine?.playing) { end(); st.seek(0) } }, 1500)
    }
    leave.push(st.on(() => {
      hold()
      if (begun && (st.s.stretch !== was.stretch || st.s.slots !== was.slots && st.s.slots.map((x) => x.key).join() !== was.slots.map((x) => x.key).join() || st.s.race || st.s.focus !== was.focus)) end()
    }), st.onCursor(() => {
      if (!begun || !most) return
      if (st.at < most.span[0] - 0.02 || st.at > most.span[1] + 0.02) end()
      else st.engine?.keep(most.span)   // said again: a new player sets its own stretch a moment after it is there
    }))
    addEventListener('pointerup', (e) => { const t = e.target as Element; if (t.closest?.('.cmp, .cs-share, .cs canvas, .cs svg') && !t.closest('.cs-most button')) end() }, on)
    addEventListener('keydown', (e) => { if (!/^(Tab|Shift|Control|Alt|Meta|Escape)$/.test(e.key) && !line.contains(e.target as Node)) end() }, on)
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
