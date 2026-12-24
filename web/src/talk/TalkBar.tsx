// "Talk over it" (WEB-252): the recorder at the foot of the Compare studio. It stands clear of the player, because the player is what is talked
// with: every press on it, on the charts and on the lists is written down on the sound's clock (clock.ts). Nothing of the screen is recorded.
import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { composeHref } from '../analyses/compose'
import { usePair } from '../analyses/usePair'
import { attachOf, post } from '../compare/Tray'
import type { Studio } from '../compare/store'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { lineOf } from '../social/ui'
import { TALK_MAX_MS, Tape, WORDS_MAX, clockOf, type Moment, type Talk } from './clock'
import { putDraft } from './keep'
import { lookNow, take, type Hands } from './live'
import { Mic, NoMic, canRecord } from './mic'
import { Replay } from './Replay'
import './talk.css'

type Phase = 'ask' | 'opening' | 'count' | 'on' | 'ending' | 'done'
interface Made { talk: Talk; sound?: Blob; a: string; b: string }
const FEW_MS = 1000

function Listen(props: { made: Made }) {
  const { made } = props, { pair, error } = usePair(made.a, made.b)
  return error ? <p>{error}</p> : pair ? <Replay pair={pair} talk={made.talk} sound={async () => made.sound ?? null} /> : <div class="tk-wait" aria-busy="true" />
}

function Bar(props: { st: Studio; close: () => void }) {
  const { st, close } = props
  const [phase, be] = useState<Phase>('ask'), [n, count] = useState(3), [no, refuse] = useState<string | null>(canRecord() ? null : 'This browser can’t record sound.'), [made, keep] = useState<Made | null>(null), [heard, hear] = useState<string | null>(null)
  const mic = useRef<Mic | null>(null), rec = useRef<{ stop: () => Promise<void> } | null>(null), alive = useRef(true), level = useRef<HTMLElement>(null), left = useRef<HTMLSpanElement>(null), first = useRef<HTMLButtonElement>(null)
  const free = () => { mic.current?.close(); mic.current = null }
  useEffect(() => () => { alive.current = false; rec.current = null; take(null); free() }, [])
  useEffect(() => { first.current?.focus({ preventScroll: true }) }, [phase])
  const leave = () => { if (phase === 'done' && made) toast('Talk thrown away', { action: { label: 'Undo', run: () => openBar(st, made) } }); close() }

  // A press on another way while the browser still asks: the microphone that is given after all is let go at once.
  const turn = useRef(0)
  const start = async (withSound: boolean) => {
    const what = attachOf(st), mine = ++turn.current
    if (what?.kind !== 'compare') return
    keep(null)
    be('opening')
    free()
    try { if (withSound) { const m = await Mic.open(); if (!alive.current || mine !== turn.current) return m.close(); mic.current = m } } catch (e) { if (alive.current && mine === turn.current) { refuse(e instanceof NoMic ? e.message : 'The microphone didn’t start.'); be('ask') } return }
    if (!alive.current) return free()
    if (st.s.playing) st.toggle()
    be('count')
    for (let k = 3; k; k--) { count(k); await new Promise((ok) => setTimeout(ok, 700)); if (!alive.current) return free() }
    record(what.a, what.b)
  }
  const record = async (a: string, b: string) => {
    const t = st.laps[0]!.t, pair = st.s.pair.join(), keys = st.s.slots.map((x) => x.key).join()
    let ink: readonly number[] = [], place = st.at, saved = false, words = ''
    const moment = (): Moment => ({ f: st.at, playing: st.s.playing, rate: st.s.rate, lock: st.s.sync, span: st.s.stretch, look: lookNow()!, ink })
    const tape = new Tape(moment(), t)
    const hands: Hands = {
      show: null,
      drawing: (d) => { if (!d && saved) { saved = false; return } ink = tape.inkOf(d); place = st.at; if (hands.show) { hands.show = null; take({ ...hands }) } write() },
      drew: (d, text) => { saved = true; ink = tape.inkOf(d); place = st.at; hands.show = d; if (text) words = `${words} ${text}`.trim(); take(hands); write() },
    }
    try { await mic.current?.start() } catch (e) { free(); refuse((e as Error).message); return be('ask') }
    if (!alive.current) return
    const from = performance.now(), ms = () => performance.now() - from
    function write() {
      // What was drawn goes as the lap moves on.
      if (ink.length && (st.s.playing || Math.abs(st.at - place) > 1e-5)) { ink = []; if (hands.show) { hands.show = null; take({ ...hands }) } }
      tape.note(ms(), moment())
    }
    take(hands)
    be('on')
    // Off the bar: Space is the player's, and would stop the recording from here.
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.cs-stage .cmp')?.focus({ preventScroll: true }))
    let loud = !mic.current, ended = false
    const look = () => {
      const now = ms(), l = mic.current?.level() ?? 0
      loud ||= l > 0.25
      level.current?.style.setProperty('--l', l.toFixed(3))
      if (left.current) left.current.textContent = clockOf(TALK_MAX_MS - now + 999)
      write()
      if (now >= TALK_MAX_MS || document.hidden || st.s.pair.join() !== pair || st.s.slots.map((x) => x.key).join() !== keys) void stop()
    }
    const every = setInterval(look, 100), offs = [st.on(write), () => clearInterval(every)]
    const stop = async () => {
      if (ended) return
      ended = true
      const end = ms()
      for (const f of offs) f()
      rec.current = null
      take(null)
      if (!alive.current) return
      if (st.s.playing) st.toggle()
      be('ending')
      const talk: Talk = { ...tape.end(end), words: words.slice(0, WORDS_MAX) }, raw = await mic.current?.stop()
      mic.current = null
      try {
        // No sound came, or none that can be played: what was done is there all the same.
        const sound = raw && (await import('./sound').then((m) => m.clean(raw)).catch((e) => { console.warn('[talk]', e); return undefined }))
        if (!alive.current) return
        if (talk.ms < FEW_MS) { be('ask'); return }
        hear(!raw ? null : sound ? (loud ? null : 'It was very quiet. Listen before you keep it.') : 'The sound was lost. What you did is here.')
        keep({ talk: sound ? { ...talk, sound: sound.type } : talk, ...(sound ? { sound: sound.bytes } : {}), a, b })
        be('done')
      } catch (e) { console.error(e); if (alive.current) { refuse('That recording can’t be played here.'); be('ask') } }
    }
    if (mic.current) mic.current.onGone = () => void stop()
    rec.current = { stop }
    look()
  }
  useEffect(() => { if (back) { const m = back; back = null; keep(m); be('done') } }, [])
  const listen = () => { if (st.s.playing) st.toggle(); void openSheet({ title: 'Your talk', kind: 'wide', class: 'tk-sheet' }, () => <Listen made={made!} />) }
  const use = async () => {
    try { const id = await putDraft(made!.talk, made!.sound); location.hash = composeHref({ a: made!.a, b: made!.b, talk: id }); close() } catch (e) { toast(lineOf(e), { bad: true }) }
  }
  return (
    <section class="tk-rec" data-is={phase} aria-label="Talk over it" onKeyDown={(e) => e.stopPropagation()}>
      {phase === 'ask' || phase === 'opening' ? (
        <>
          <div class="tk-what"><h2 class="k-head">Talk over it</h2>{no ? <p role="alert">{no} Go on without sound, or write.</p> : <p>Play, stop and draw while you speak, up to a minute. The sound stays in this browser.</p>}</div>
          <div class="tk-do">
            {no && !canRecord() ? null : <button ref={no ? undefined : first} type="button" class={`k-btn ${no ? '' : 'primary'}`} disabled={phase === 'opening'} onClick={() => void start(true)}><Icon name="microphone" size={20} fill />{phase === 'opening' ? 'Allow the microphone' : no ? 'Try again' : 'Record'}</button>}
            <button ref={no ? first : undefined} type="button" class={`k-btn ${no ? 'primary' : ''}`} onClick={() => void start(false)}>Without sound</button>
            {no ? <button type="button" class="k-btn" onClick={() => { close(); post(st) }}>Write</button> : null}
          </div>
        </>
      ) : phase === 'count' ? <p class="tk-count" role="status">{n}</p>
        : phase === 'on' ? (
          <>
            <span class="tk-live" role="status"><i aria-hidden="true" />Recording</span>
            {mic.current ? <span ref={level} class="tk-level" role="img" aria-label="Loudness"><i /></span> : <span class="tk-mute">No sound</span>}
            <span ref={left} class="tk-left" title="Time left">{clockOf(TALK_MAX_MS)}</span>
            <button type="button" class="k-btn" onClick={() => void rec.current?.stop()}><Icon name="stop" size={18} fill />Stop</button>
          </>
        ) : phase === 'ending' ? <p class="tk-what" role="status">One moment…</p> : made ? (
          <>
            <div class="tk-what"><h2 class="k-head">Your talk, {clockOf(made.talk.ms)}</h2>{heard ? <p role="alert">{heard}</p> : null}</div>
            <div class="tk-do">
              <button type="button" class="k-btn" onClick={listen}><Icon name="play" size={18} fill />{made.sound ? 'Listen' : 'Watch'}</button>
              <button type="button" class="k-btn" onClick={() => void start(!!made.sound)}><Icon name="arrow-counter-clockwise" size={18} />Redo</button>
              <button ref={first} type="button" class="k-btn primary" onClick={() => void use()}><Icon name="check" size={18} />Keep</button>
            </div>
          </>
        ) : null}
      {phase === 'on' || phase === 'ending' ? null : <button type="button" class="k-icon-btn tk-x" aria-label="Close" onClick={leave}><Icon name="x" size={20} /></button>}
    </section>
  )
}

let host: HTMLElement | null = null, back: Made | null = null
export function openBar(st: Studio, made?: Made): void {
  if (host || !attachOf(st)) return
  back = made ?? null
  const el = (host = document.createElement('div')), close = () => { if (host !== el) return; host = null; removeEventListener('hashchange', close); render(null, el); el.remove() }
  ;(document.querySelector('.cs')?.closest('#social') ?? document.body).append(el)
  addEventListener('hashchange', close)
  render(<Bar st={st} close={close} />, el)
}
