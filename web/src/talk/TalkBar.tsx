// "Talk over it" (WEB-252): the recorder at the foot of the Compare studio. It stands clear of the player, because the player is what is talked
// with: every press on it, on the charts and on the lists is written down on the sound's clock (clock.ts). Nothing of the screen is recorded.
import { render } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { attachOf, post } from '../compare/attachOf'
import { composeHref, spokenAnswer } from '../analyses/compose'
import { mayGo } from '../friends/names'
import type { Slot, Studio } from '../compare/store'
import { Icon } from '../kit/Icon'
import { openSheet } from '../kit/Sheet'
import { toast } from '../kit/toast'
import { to } from '../social/routes'
import { Later, lineOf } from '../social/ui'
import { TALK_MAX_MS, Tape, WORDS_MAX, clockOf, type Moment, type Talk } from './clock'
import { NoRoom, mute, putDraft } from './keep'
import { soon } from '../kit/soon'
import { aimOf, lookNow, pencil, take, type Aim, type Hands } from './live'
import { Mic, NoMic, canRecord } from './mic'
import { givenOf, goWay, idsOf, shared, waysOf, type Made, type Way } from './Where'
import './talk.css'

const player = soon(() => import('./Listen'))

type Phase = 'ask' | 'opening' | 'count' | 'on' | 'ending' | 'done'
const FEW_MS = 1000
const backTo = (aim: Aim): string => (aim.to === 'thread' ? to.messages(aim.id) : to.review(aim.id))
/** The lap in focus and the reference: what is talked over. */
const pairOf = (st: Studio): readonly [Slot, Slot] | null => { const { slots, focus } = st.s, a = slots[focus], b = slots[0]; return a && b && focus ? [a, b] : null }

function Bar(props: { st: Studio; close: () => void }) {
  const { st, close } = props, aim = aimOf(st), [full, noRoom] = useState(false), [busy, hold] = useState(false), [pen, draw] = useState(false), last = useRef<Way | null>(null)
  const [phase, be] = useState<Phase>('ask'), [n, count] = useState(3), [no, refuse] = useState<string | null>(canRecord() ? null : 'This browser can’t record sound.'), [made, keep] = useState<Made | null>(null), [heard, hear] = useState<string | null>(null)
  const mic = useRef<Mic | null>(null), rec = useRef<{ stop: () => Promise<void> } | null>(null), alive = useRef(true), level = useRef<HTMLElement>(null), left = useRef<HTMLSpanElement>(null), first = useRef<HTMLButtonElement>(null)
  const free = () => { mic.current?.close(); mic.current = null }
  useEffect(() => () => { alive.current = false; rec.current = null; take(null); free() }, [])
  useLayoutEffect(() => { first.current?.focus({ preventScroll: true }) }, [phase])
  const leave = () => { if (phase === 'done' && made) toast('Talk thrown away', { action: { label: 'Undo', run: () => openBar(st, made) } }); close(); if (phase === 'ask' && aim) location.hash = backTo(aim) }

  // A press on another way while the browser still asks: the microphone that is given after all is let go at once.
  const turn = useRef(0)
  const start = async (withSound: boolean) => {
    const what = pairOf(st), mine = ++turn.current
    if (!what) return
    if (aim?.to === 'review' && !what.some((x) => x.key === aim.lap)) return void toast('Put the lap you were asked about back first.', { bad: true })
    noRoom(false)
    keep(null)
    be('opening')
    free()
    await st.ownPlaces()   // a talk is played on its first lap (Listen.tsx)
    if (!alive.current || mine !== turn.current) return
    try { if (withSound) { const m = await Mic.open(); if (!alive.current || mine !== turn.current) return m.close(); mic.current = m } } catch (e) { if (alive.current && mine === turn.current) { refuse(e instanceof NoMic ? e.message : 'The microphone didn’t start.'); be('ask') } return }
    if (!alive.current) return free()
    be('count')
    for (let k = 3; k; k--) { count(k); await new Promise((ok) => setTimeout(ok, 700)); if (!alive.current) return free() }
    record(what)
  }
  const record = async (slots: Made['slots']) => {
    const t = st.laps[0]!.t, pair = st.s.pair.join(), keys = st.s.slots.map((x) => x.key).join()
    let ink: readonly number[] = [], place = st.at, saved = false, words = ''
    const moment = (): Moment => ({ f: st.at, playing: st.s.playing, rate: st.s.rate, lock: st.s.sync, span: st.s.stretch, look: lookNow()!, ink })
    const tape = new Tape(moment(), t)
    const hands: Hands = {
      pen: draw,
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
    queueMicrotask(() => document.querySelector<HTMLElement>('.cs-stage .cmp')?.focus({ preventScroll: true }))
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
      draw(false)
      if (!alive.current) return
      if (st.s.playing) st.toggle()
      be('ending')
      const talk: Talk = { ...tape.end(end), words: words.slice(0, WORDS_MAX) }, raw = await mic.current?.stop()
      mic.current = null
      try {
        // No sound came, or none that can be played: what was done is there all the same.
        const sound = raw && (await import('./sound').then(async (m) => { const s = await m.clean(raw); return { ...s, talk: m.onSound(talk, s.ms, end) } }).catch((e) => { console.warn('[talk]', e); return undefined }))
        if (!alive.current) return
        if (talk.ms < FEW_MS) { toast('Too short to keep. Try again.'); be('ask'); return }
        hear(!raw ? null : sound ? (loud ? null : 'It was very quiet. Listen before you keep it.') : 'The sound was lost. What you did is here.')
        const w = attachOf(st), more = w?.kind === 'compare' && w.a === slots[0].key && w.b === slots[1].key ? w : undefined
        keep({ ...(more?.more ? { more: more.more, ...(more.seat ? { seat: more.seat } : {}) } : {}), talk: sound ? { ...sound.talk, sound: sound.type } : talk, ...(sound ? { sound: sound.bytes } : {}), slots, outline: st.s.outline })
        be('done')
      } catch (e) { console.error(e); if (alive.current) { refuse('That recording can’t be played here.'); be('ask') } }
    }
    if (mic.current) mic.current.onGone = () => void stop()
    rec.current = { stop }
    look()
  }
  useEffect(() => { if (back) { const m = back; back = null; keep(m); be('done') } }, [])
  const listen = () => { if (st.s.playing) st.toggle(); void openSheet({ title: 'Your talk', kind: 'wide', class: 'tk-sheet' }, () => <Later load={player} with={{ ...idsOf(made!), talk: made!.talk, sound: async () => made!.sound ?? null, given: givenOf(made!), seat: made!.seat }} hold={<div class="tk-wait" role="status" aria-label="Loading the laps" />} />) }
  const use = async (from: HTMLElement, way: Way | null, what = made!) => {
    if (busy) return
    last.current = way
    if (st.s.playing) st.toggle()
    hold(true)
    noRoom(false)
    try {
      const m = await shared(what, way === null || way === 'send' || (way === 'post' && what.slots.some((x) => !mayGo(x.post))))   // a file, and notes on laps that go in one, show them to nobody here (WEB-345)
     
      if (!m) return
      // Asked once: whatever comes next, they are laps of one's own now.
      if (alive.current) keep(m)
      if (aim) {
        await putDraft({ talk: m.talk, ...(m.sound ? { bytes: m.sound } : {}), ...idsOf(m), home: `${aim.to}:${aim.id}`, ...(aim.to === 'thread' && aim.re ? { re: aim.re } : {}) })
        location.hash = backTo(aim)
      }
      if (aim || (await goWay(way!, m, from))) close()
    } catch (e) { if (e instanceof NoRoom && alive.current) noRoom(true); else toast(e instanceof Error && e.constructor === Error ? e.message : lineOf(e), { bad: true }) } finally { if (alive.current) hold(false) }
  }
  /** Words at a corner instead: laps that are in no post yet are asked about first, as for a talk (WEB-345). */
  const write = async () => {
    const what = pairOf(st), { at } = st, stands = st.s.playing || st.held ? {} : { standsM: Math.round(at * (what?.[1].post ?? st.s.slots[0]!.post).trace.lengthM * 1000) / 1000 }, { part, answer } = st.s, p = part === null ? null : answer?.parts[part]
    if (aim) { close(); location.hash = backTo(aim); return }
    if (attachOf(st) || !what) { close(); return post(st) }
    hold(true)
    try {
      const got = await import('../friends/SendFriend').then((f) => f.keepSlots(what, false)), m = what[1].post.trace.lengthM
      if (!got) return
      close()
      location.hash = composeHref({ a: got[0]!.id, b: got[1]!.id, ...spokenAnswer(got[0]!.id, got[1]!.id), ...(p ? { atM: Math.round(p.from * m), toM: Math.round(p.to * m) } : at > 0.01 ? { atM: Math.round(at * m) } : {}), ...stands })
    } catch (e) { toast(lineOf(e), { bad: true }) } finally { if (alive.current) hold(false) }
  }
  return (
    <section class="tk-rec" data-is={phase} aria-label="Record your voice" onKeyDown={(e) => e.stopPropagation()}>
      {phase === 'ask' || phase === 'opening' ? (
        <>
          <div class="tk-what"><h2 class="k-head">Record your voice</h2>{no ? <p role="alert">{no} {canRecord() ? 'Then try again, or go on without sound.' : 'Go on without sound, or write.'}</p> : <p>Play, stop and draw while you speak, up to a minute. The sound stays in this browser until you send it in a file.</p>}</div>
          <div class="tk-do">
            {no && !canRecord() ? null : <button ref={no ? undefined : first} type="button" class={`k-btn ${no ? '' : 'primary'}`} disabled={phase === 'opening'} onClick={() => void start(true)}><Icon name="microphone" size={20} fill />{phase === 'opening' ? 'Allow the microphone' : no ? 'Try again' : 'Record'}</button>}
            <button ref={no ? first : undefined} type="button" class={`k-btn ${no ? 'primary' : ''}`} onClick={() => void start(false)}>Without sound</button>
            {(no && aim) || (!aim && (no || pairOf(st)?.some((x) => x.post.mine))) ? <button type="button" class="k-btn" disabled={busy} onClick={() => void write()}>Write</button> : null}
          </div>
        </>
      ) : phase === 'count' ? <p class="tk-count" role="status">{n}</p>
        : phase === 'on' ? (
          <>
            <span class="tk-live" role="status"><i aria-hidden="true" />Recording</span>
            {mic.current ? <span ref={level} class="tk-level" role="img" aria-label="Loudness"><i /></span> : <span class="tk-mute">No sound</span>}
            <span ref={left} class="tk-left" title="Time left">{clockOf(TALK_MAX_MS)}</span>
            <button type="button" class="k-btn tk-pen" aria-pressed={pen} title="Draw on the picture" onClick={() => pencil.current?.()}><Icon name="pencil-simple" size={18} />Draw</button>
            <button type="button" class="k-btn" onClick={() => void rec.current?.stop()}><Icon name="stop" size={18} fill />Stop</button>
          </>
        ) : phase === 'ending' ? <p class="tk-what" role="status">One moment…</p> : made ? (
          <>
            <div class="tk-what"><h2 class="k-head">Your talk, {clockOf(made.talk.ms)}</h2>{full ? <p role="alert">This browser has no room for the sound. Free some space and try again, or go on without it.</p> : heard ? <p role="alert">{heard}</p> : null}</div>
            <div class="tk-do">
              <button type="button" class="k-btn" {...player.near} onClick={listen}><Icon name="play" size={18} fill />{made.sound ? 'Listen' : 'Watch'}</button>
              {full ? <button type="button" class="k-btn" disabled={busy} onClick={(e) => { const { sound: _, ...m } = made, quiet = { ...m, talk: mute(m.talk) }; keep(quiet); void use(e.currentTarget, last.current, quiet) }}>Without sound</button>
                : <button type="button" class="k-btn" disabled={busy} onClick={() => void start(!!made.sound)}><Icon name="arrow-counter-clockwise" size={18} />Redo</button>}
              {full || aim ? <button ref={first} type="button" class="k-btn primary" disabled={busy} onClick={(e) => void use(e.currentTarget, last.current)}>{full ? 'Try again' : <><Icon name="check" size={18} />{aim!.to === 'thread' ? 'To the message' : 'To the review'}</>}</button> : null}
            </div>
            {full || aim ? null : <div class="tk-do tk-ways">{waysOf(made).map(({ way, icon, title, line }, i, all) => <button key={way} ref={i === all.length - 1 ? first : undefined} type="button" class={`k-btn ${i === all.length - 1 ? 'primary' : ''}`} title={line} disabled={busy} onClick={(e) => void use(e.currentTarget, way)}><Icon name={icon} size={18} /><span>{title}</span></button>)}</div>}
          </>
        ) : null}
      {phase === 'on' || phase === 'ending' ? null : <button type="button" class="k-icon-btn tk-x" aria-label="Close" onClick={leave}><Icon name="x" size={20} /></button>}
    </section>
  )
}

let host: HTMLElement | null = null, back: Made | null = null
export function openBar(st: Studio, made?: Made): void {
  if (host || !pairOf(st)) return
  back = made ?? null
  const el = (host = document.createElement('div')), close = () => { if (host !== el) return; host = null; removeEventListener('hashchange', close); render(null, el); el.remove() }
  ;(document.querySelector('.cs')?.closest('#social') ?? document.body).append(el)
  addEventListener('hashchange', close)
  render(<Bar st={st} close={close} />, el)
}
