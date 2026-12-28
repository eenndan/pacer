// A comparison told by its author (WEB-222): both videos and the map go from note to note, slow down as they come to one, and hold there
// while its words are read. Free: the ordinary player, with the notes as pins.
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { MutableRef } from 'preact/hooks'
import type { AnalysisNote } from '../community/types'
import ComparePlayer, { type Mark, type Pin } from '../compare/ComparePlayer'
import type { Drawing } from '../compare/drawing'
import type { CompareEngine, Span } from '../compare/types'
import { Segmented } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { cornerAt, lengthOf, placeName, spanOf, standOf, stopOf, letterOf } from './model'
import { gently } from '../kit/theme'
import { Facts, NoteWords } from './parts'
import { useNumbers } from './seat'
import { StoryMap } from './StoryMap'
import { useSides } from './useSides'
import type { Pair } from './usePair'
import './story.css'

type Phase = 'idle' | 'run' | 'hold' | 'paused' | 'done'
const SLOW = 0.5
/** As long as a held picture is waited for. */
const LATE_S = 8
/** What the page may ask of it. */
export interface StoryHands { /** Free, playing from this place; `to`: round and round as far as that, a corner that was asked for. */ go: (f: number, to?: number) => void; note: (i: number) => void; readonly place: number }

export function Story(props: { pair: Pair; /** In the lap's order. */ notes: readonly AnalysisNote[]; hands?: MutableRef<StoryHands | null>; /** Keys anywhere on the page. */ hotkeys?: boolean; /** Under the last note. */ after?: preact.ComponentChildren; onHold?: (i: number) => void }) {
  const { pair: { a, b, cmp }, notes } = props, numbers = useNumbers(), { sides, moved, level } = useSides(props.pair)
  const [mode, setMode] = useState<'story' | 'free'>(notes.length ? 'story' : 'free'), free = mode === 'free' || !notes.length
  const [i, setI] = useState(0), [phase, setPhase] = useState<Phase>('idle'), [rate, setRate] = useState(1)
  const [window, setWindow] = useState<Span>([0, 1])
  const phone = useMemo(() => matchMedia('(max-width: 767px)').matches, [])
  const sync = useRef<CompareEngine | null>(null), move = useRef<((f: number) => void) | null>(null), chips = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null)
  const stops = useMemo(() => notes.map((n) => stopOf(cmp, n)), [cmp, notes])
  // What the frames read and write; `armed`: the player has been seen before the stop, so a late frame of the last place holds nothing.
  const s = useRef({ i: 0, phase: 'idle' as Phase, armed: false, free, place: 0, held: {}, timer: undefined as ReturnType<typeof setTimeout> | undefined }).current
  s.free = free
  // The videos there are: when one arrives the player starts anew, and a story that was running runs on (`clips` is what it last ran with).
  const clips = sides.map((x) => x.clip?.url ?? '').join(' '), ran = useRef(clips)
  const now = useRef({ stops, onHold: props.onHold, clips })
  now.current = { stops, onHold: props.onHold, clips }

  const [there, setThere] = useState(false)
  const be = (p: Phase) => { s.phase = p; setPhase(p); setThere(false) }
  const fill = (p: number) => { (chips.current?.children[s.i] as HTMLElement | undefined)?.style.setProperty('--p', String(p)) }
  const run = useCallback((k: number, play = true) => {
    const e = sync.current, st = now.current.stops[k]
    if (!e || !st) return
    clearTimeout(s.timer)
    s.i = k
    s.armed = false
    setI(k)
    setRate(1)
    be(play ? 'run' : 'paused')
    fill(play ? 0 : 1)
    if (!play && e.playing) e.toggle()
    e.seek(play ? st.lead : st.at)
    if (play && !e.playing) e.toggle()
  }, [])
  const next = useCallback(() => { if (s.i + 1 < now.current.stops.length) run(s.i + 1); else { clearTimeout(s.timer); be('done') } }, [])
  const onPlace = useCallback((f: number) => {
    s.place = f
    move.current?.(f)
    moved(f)
    const st = now.current.stops[s.i], e = sync.current
    if (s.free || s.phase !== 'run' || !st || !e) return
    if (f < st.end && f >= st.lead - 0.01) s.armed = true
    if (!s.armed) return
    fill(Math.min(1, (f - st.lead) / (st.end - st.lead || 1)))
    if (f >= st.slow && f < st.end) setRate(SLOW)
    if (f < st.end) return
    be('hold')
    if (e.playing) e.toggle()
    // A page that is late runs a little past the note and goes back to it: "Held" is said once that picture is there, and the note's
    // time runs from then: a slow machine went on to the next before it had shown this one (SRV-104). A film that never comes holds nobody up.
    e.seek(st.at)
    const held = s.held = {}, stay = () => { clearTimeout(s.timer); s.timer = setTimeout(next, st.holdS * 1000) }
    s.timer = setTimeout(stay, LATE_S * 1000)
    void (async () => {
      const on = () => s.phase === 'hold' && s.held === held
      // A film that arrives meanwhile brings a player of its own: that one's picture is waited for.
      for (let of: CompareEngine | null = null; on() && (!of || of !== sync.current);) { of = sync.current; await of?.settled(); await new Promise((ok) => requestAnimationFrame(ok)) }
      if (on()) { setThere(true); stay() }
    })()
    now.current.onHold?.(s.i)
  }, [])
  // A press on the pictures plays and pauses them: the story goes along.
  const onPlaying = useCallback((on: boolean) => {
    if (s.free) return
    if (!on) { if (s.phase === 'run' && now.current.clips === ran.current) be('paused'); return }
    if (s.phase === 'hold') next()
    else if (s.phase === 'done' || s.phase === 'idle') run(0)
    else if (s.phase === 'paused') { const st = now.current.stops[s.i]!; if (s.place >= st.end - 1e-4 || s.place < st.lead - 0.01) (s.place >= st.end - 1e-4 ? next : () => run(s.i))(); else be('run') }
  }, [])
  useEffect(() => () => { clearTimeout(s.timer); s.held = {} }, [])
  useEffect(() => { if (ran.current === clips) return; ran.current = clips; if (!s.free && s.phase === 'run') run(s.i) }, [clips])
  useEffect(() => { clearTimeout(s.timer); if (i >= notes.length) { s.i = 0; setI(0) } }, [notes.length])

  const toggle = () => {
    const e = sync.current
    if (!e) return
    if (phase === 'hold') { clearTimeout(s.timer); be('paused') }
    else e.toggle()
  }
  const change = (m: 'story' | 'free') => {
    clearTimeout(s.timer)
    if (sync.current?.playing) sync.current.toggle()
    setRate(1)
    setWindow([0, 1])
    s.free = m === 'free'
    be('idle')
    setMode(m)
    if (m === 'story') run(s.i, false)
  }
  const cornerIn = ([from, to]: Span) => (to - from < 1 ? cmp.corners.find((c) => c.apex >= from && c.apex <= to) : undefined)
  /** The note of a corner: the one that is chosen where it is of it, else the first. */
  const noteOf = (n: number): number => { const all = notes.flatMap((x, k) => { const [from, to] = spanOf(cmp, x); return cornerAt(cmp, (from + to) / 2)?.n === n ? k : [] }); return all.includes(i) ? i : all[0] ?? -1 }
  if (props.hands) props.hands.current = {
    // Before it has begun, and once it is told, the note that is read there is meant and not the line (SRV-104).
    get place() { return !s.free && (s.phase === 'idle' || s.phase === 'done') && notes[s.i] ? standOf(cmp, notes[s.i]!) : sync.current?.place ?? s.place },   // sent somewhere it stands there: only what plays is told (onPlace)
    note: (k) => { if (s.free) { s.free = false; setMode('story') } run(k) },
    go: (f, to) => {
      if (!s.free) change('free')
      setWindow(to === undefined ? [0, 1] : [f, to])
      // The words beside it are of that corner's note, else its figures alone: those of the note before it stayed (SRV-104).
const c = to === undefined ? undefined : cornerIn([f, to]), k = c ? noteOf(c.n) : -1
      if (k >= 0) { s.i = k; setI(k) }
      requestAnimationFrame(() => { const e = sync.current; if (!e) return; e.seek(f); if (!e.playing) e.toggle() })
    },
  }

  const drawings = useMemo((): Drawing[] => notes.flatMap((n) => (n.drawing ? [{ ...n.drawing, holdS: free ? n.drawing.holdS : 0 }] : [])), [notes, free])
  const marks = useMemo((): Mark[] => cmp.corners.map((c) => ({ name: `C${c.n}`, at: c.apex, from: c.enter, to: c.exit })), [cmp])
  const pins = useMemo((): Pin[] => notes.map((n, k) => ({ id: String(k), at: standOf(cmp, n), label: `Note ${letterOf(k)}, ${placeName(cmp, n)}` })), [cmp, notes])
  // A corner that keeps playing, from the table or the player's own row: its note, by whatever tells the table's number, or its figures alone.
  const corner = free ? cornerIn(window) : undefined, of = corner ? noteOf(corner.n) : i, bare = corner && of < 0 ? corner : undefined
  /** On a phone the author's words are under two films, and were under the edge of the screen as they were told (SRV-104). */
  const begin = (k: number) => { run(k); const el = box.current, foot = el?.querySelector('.an-caption')?.getBoundingClientRect().bottom ?? 0; if (phone && foot > innerHeight - 56) el!.scrollIntoView({ block: 'start', behavior: gently() }) }
  const note = notes[of], big = phase === 'idle' && !free
  const map = <StoryMap cmp={cmp} notes={notes} on={notes.length && (!free || phase !== 'idle') ? i : null} close={!big && !free && phase !== 'done'} move={move} onPick={(k) => (free ? pick(k) : run(k))} label={`Map of ${b.track.name}: who is quicker where, and where the notes are`} />
  /** Out of the corner that was playing, where it lies outside it. */
  function pick(k: number) { const { at } = stops[k]!; s.i = k; setI(k); if (at >= window[0] && at <= window[1]) return void sync.current?.seek(at); setWindow([0, 1]); requestAnimationFrame(() => sync.current?.seek(at)) }

  return (
    <div ref={box} class="an-story" data-mode={free ? 'free' : 'story'} data-phase={phase} data-theme="dark">
      <div class="an-stage">
        <ComparePlayer numbers={numbers} a={sides[0]} b={sides[1]} level={level} sync={sync} onPlace={onPlace} onPlaying={onPlaying} focus={1} chrome={free ? 'full' : 'bare'} view={free ? undefined : phone ? 'stack' : 'side'} rate={rate} onRate={setRate}
          loop={free ? undefined : false} window={window} onWindow={setWindow} drawings={drawings} marks={free ? marks : undefined} pins={free ? pins : undefined} onPin={(p) => { s.i = Number(p.id); setI(s.i) }} hotkeys={free && props.hotkeys} />
        {phase === 'hold' && there ? <span class="an-reading"><Icon name="pause" size={16} fill />Held</span> : phase === 'run' && rate < 1 ? <span class="an-reading">½×</span> : null}
        {big ? <button type="button" class="an-start" onClick={() => begin(0)}><span class="an-go"><Icon name="play" size={28} fill />Play the story</span></button> : null}
      </div>
      <div class="an-bar">
        {free ? <span class="an-gap" /> : (
          <>
            <button type="button" class="k-icon-btn" aria-label={phase === 'run' || phase === 'hold' ? 'Pause' : 'Play'} onClick={phase === 'done' ? () => run(0) : toggle}><Icon name={phase === 'done' ? 'arrow-counter-clockwise' : phase === 'run' || phase === 'hold' ? 'pause' : 'play'} fill /></button>
            <div ref={chips} class="an-chapters" role="group" aria-label="Notes">
              {notes.map((n, k) => <button key={n.id} type="button" class={k < i || phase === 'done' ? 'was' : ''} aria-current={k === i ? 'step' : undefined} onClick={() => begin(k)}><span>{letterOf(k)}</span>{placeName(cmp, n)}</button>)}
            </div>
          </>
        )}
        {notes.length ? <Segmented label="How it plays" options={[{ value: 'story', label: 'Story' }, { value: 'free', label: 'Free' }]} value={free ? 'free' : 'story'} onChange={change} /> : null}
      </div>
      <div class={notes.length ? 'an-under' : 'an-under alone'}>
        {notes.length ? <div class="an-caption" aria-live="polite">
          {bare ? <div key={bare.n} class="an-say"><p class="an-place"><span class="k-head">C{bare.n}</span></p><Facts cmp={cmp} note={{ atM: bare.enter * lengthOf(cmp), toM: bare.exit * lengthOf(cmp) }} laps={[b, a]} /></div> : note ? <div key={note.id} class="an-say"><NoteWords cmp={cmp} note={note} n={of + 1} laps={[b, a]} /></div> : null}
          {phase === 'done' ? props.after : null}
        </div> : null}
        {map}
      </div>
    </div>
  )
}
