// A talk, given again (WEB-252): the sound, and the player doing what its author did. One clock, the sound's; without a sound, the page's own.
// What is shown at a moment comes out of `momentAt` alone, so a hand on the bar and plain playing are the same thing.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Pair } from '../analyses/usePair'
import { useSides } from '../analyses/useSides'
import ComparePlayer from '../compare/ComparePlayer'
import type { CompareEngine } from '../compare/types'
import { Icon } from '../kit/Icon'
import { atFraction } from '../social/maths'
import { clockOf, drawnAt, inkAt, momentAt, type Moment, type Talk } from './clock'
import './talk.css'

/** The pictures may be this far from the sound's place before they are put right, s; and are given this long to come there, ms. */
const OFF_S = 0.3, SETTLE_MS = 900
const phone = matchMedia('(max-width: 767px)')

/** Why a talk is given without its sound. */
type Mute = 'gone' | 'unread' | 'held'
const WHY: Record<Mute, string> = { gone: 'Its sound isn’t in this browser.', unread: 'This browser can’t play its sound.', held: 'The browser held the sound back. Stop and press play again.' }
/** A sound that has not moved by then never will: WebKit neither plays nor refuses some that Firefox wrote (WEB-270). */
const STUCK_MS = 2500

/** The time in a talk. */
class Clock {
  private from = 0
  private since = 0
  private on = false
  private tries = 0
  audio: HTMLAudioElement | null = null
  /** Refused because it came too long after the press: the next press may have it. */
  private later: HTMLAudioElement | null = null
  onMute: ((why: Mute | null) => void) | null = null
  constructor(private readonly end: number) {}
  get playing(): boolean { return this.on }
  get ms(): number { return Math.min(this.end, !this.on ? this.from : this.audio && !this.audio.ended ? Math.max(this.from, this.audio.currentTime * 1000) : this.from + performance.now() - this.since) }
  seek(ms: number): void { this.from = Math.min(this.end, Math.max(0, ms)); this.since = performance.now(); if (this.audio) this.audio.currentTime = this.from / 1000 }
  async play(): Promise<void> {
    if (this.later) { this.audio = this.later; this.later = null; this.onMute?.(null) }
    if (this.from >= this.end - 50) this.seek(0)
    this.on = true
    this.since = performance.now()
    if (this.audio) await this.sound(this.audio)
  }
  private async sound(audio: HTMLAudioElement): Promise<void> {
    audio.currentTime = this.from / 1000
    // A sound that is a little shorter than what was done: its end is the page's own time.
    audio.onended = () => { this.from = Math.max(this.from, audio.duration * 1000 || 0); this.since = performance.now() }
    // Paused before it had begun, it is no worse a sound; any other refusal leaves the page's own time.
    const at = audio.currentTime, mine = ++this.tries
    setTimeout(() => { if (mine === this.tries && this.on && this.audio === audio && !audio.ended && audio.currentTime <= at) { audio.pause(); this.lose('unread') } }, STUCK_MS)
    await audio.play().catch((e: Error) => {
      if (e.name === 'AbortError' || this.audio !== audio) return
      const held = e.name === 'NotAllowedError'
      this.lose(held ? 'held' : 'unread')
      if (held) this.later = audio
    })
  }
  /** The sound is here. It may come after the press on play: then it joins where the talk is by now. */
  give(audio: HTMLAudioElement): void {
    this.from = this.ms
    this.since = performance.now()
    this.audio = audio
    if (this.on) void this.sound(audio)
  }
  /** It can't be played: on by the page's own time. */
  lose(why: Mute): void { this.from = this.ms; this.audio = null; this.since = performance.now(); this.onMute?.(why) }
  close(): void { this.onMute = null; this.audio?.pause(); this.audio = this.later = null }
  pause(): void { this.from = this.ms; this.on = false; this.audio?.pause() }
}

export function Replay(props: { pair: Pair; talk: Talk; /** Null: it is not in this browser. */ sound: () => Promise<Blob | null>; onPlace?: (f: number) => void }) {
  const { pair, talk } = props, { cmp } = pair, { t } = cmp.laps[0]!.lap, { sides, moved } = useSides(pair)
  const clock = useMemo(() => new Clock(talk.ms), [talk]), [now, show] = useState<Moment>(talk.first), [on, setOn] = useState(false), [begun, begin] = useState(false), [silent, setSilent] = useState<Mute | null>(null)
  const sync = useRef<CompareEngine | null>(null), sought = useRef(0), range = useRef<HTMLInputElement>(null), time = useRef<HTMLSpanElement>(null), bar = useRef<HTMLDivElement>(null), resume = useRef(false)

  useEffect(() => {
    if (!talk.sound) return
    let url = '', off = false
    clock.onMute = setSilent
    void props.sound().then((b) => {
      if (off) return
      if (!b) return setSilent('gone')
      if (!document.createElement('audio').canPlayType(b.type || talk.sound!)) return setSilent('unread')
      const a = new Audio((url = URL.createObjectURL(b)))
      a.preload = 'auto'
      a.onerror = () => { if (!off) clock.lose('unread') }
      clock.give(a)
    }, () => { if (!off) setSilent('gone') })
    return () => { off = true; clock.close(); if (url) URL.revokeObjectURL(url) }
  }, [talk, clock])

  /** The player as it is to be now. Doing it twice changes nothing. */
  const apply = () => {
    const { ms } = clock, m = momentAt(talk, ms, t), e = sync.current
    if (range.current) range.current.value = String(ms)
    if (time.current) time.current.textContent = `${clockOf(ms)} / ${clockOf(talk.ms)}`
    range.current?.setAttribute('aria-valuetext', `${clockOf(ms)} of ${clockOf(talk.ms)}`)
    bar.current?.style.setProperty('--at', `${(100 * ms) / talk.ms}%`)
    show((was) => (was.rate === m.rate && was.lock === m.lock && was.span === m.span && was.look === m.look && was.ink === m.ink ? was : m))
    if (!e) return
    const off = Math.abs(atFraction(t, e.place) - atFraction(t, m.f)), late = performance.now() - sought.current > SETTLE_MS, put = () => { e.seek(m.f); moved(m.f); sought.current = performance.now() }
    if (!clock.playing || !m.playing) { if (e.playing) e.toggle(); if (Math.abs(e.place - m.f) > 1e-6) put() }
    else if (!e.playing) { if (off > 0.05) put(); e.toggle() }
    else if (off > OFF_S && late) put()
  }
  const run = useRef(apply)
  run.current = apply
  // After the player's own effects: a new stretch sends it to its start.
  useEffect(() => { sought.current = 0; run.current() }, [now.span, now.lock, now.rate, now.look, sides[0].clip?.url, sides[1].clip?.url])
  useEffect(() => {
    if (!on) return
    let raf = 0
    const tick = () => { run.current(); if (clock.ms >= talk.ms) return stop(); raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [on, talk])
  const stop = () => { clock.pause(); setOn(false); run.current() }
  const play = () => { begin(true); void clock.play(); setOn(true) }
  const toggle = () => (on ? stop() : play())
  useLayoutEffect(() => () => clock.pause(), [clock])
  useEffect(() => { const away = () => { if (document.hidden && clock.playing) stop() }; document.addEventListener('visibilitychange', away); return () => document.removeEventListener('visibilitychange', away) }, [clock])
  const seek = (ms: number) => { begin(true); clock.seek(ms); sought.current = 0; run.current() }

  const marks = useMemo(() => drawnAt(talk), [talk]), ink = useMemo(() => inkAt(talk, now.ink), [talk, now.ink])
  // Side by side is no picture on a phone, and one above the other no more than one on a desk.
  const view = now.look.view === 'side' || now.look.view === 'stack' ? (phone.matches ? 'stack' : 'side') : now.look.view
  const corner = now.span[1] - now.span[0] < 0.999 ? cmp.corners.find((c) => c.apex >= now.span[0] && c.apex <= now.span[1]) : undefined
  const chips = [corner ? `C${corner.n}` : '', now.rate < 1 ? (now.rate === 0.5 ? '½×' : now.rate === 0.25 ? '¼×' : `${now.rate}×`) : ''].filter(Boolean)
  return (
    <div class="tk" data-theme="dark" role="group" aria-label={`${pair.b.author.name} and ${pair.a.author.name}, talked over`}>
      <div class="tk-stage an-live">
        <ComparePlayer a={sides[0]} b={sides[1]} sync={sync} onPlace={(f) => { moved(f); props.onPlace?.(f) }} focus={1} chrome="bare" view={view} look={now.look} lock={now.lock} rate={now.rate} window={now.span} loop show={ink} />
        <button type="button" class="tk-cover" tabIndex={-1} aria-hidden="true" onClick={toggle}>{begun ? null : <span><Icon name="play" size={28} fill />{talk.sound && !silent ? 'Play the talk' : 'Play'}</span>}</button>
        {chips.length ? <span class="tk-now">{chips.map((c) => <b key={c}>{c}</b>)}</span> : null}
      </div>
      <div class="tk-bar">
        <button type="button" class="k-icon-btn" aria-label={on ? 'Pause' : 'Play the talk'} onClick={toggle}><Icon name={on ? 'pause' : 'play'} fill /></button>
        <div ref={bar} class="tk-line">
          <i aria-hidden="true" />
          {marks.map((at) => <em key={at} aria-hidden="true" ref={(el) => el?.style.setProperty('left', `${(100 * at) / talk.ms}%`)} />)}
          <input ref={range} type="range" min={0} max={talk.ms} step={100} defaultValue="0" aria-label={`Place in the talk${marks.length ? `; drawn at ${marks.map(clockOf).join(', ')}` : ''}`}
            onPointerDown={() => { resume.current = clock.playing; if (clock.playing) stop() }} onPointerUp={() => { if (resume.current) { resume.current = false; play() } }} onInput={(e) => { const v = Number(e.currentTarget.value); if (clock.playing) stop(); seek(v) }} />
        </div>
        <span ref={time} class="tk-time">{`0:00 / ${clockOf(talk.ms)}`}</span>
      </div>
      {silent ? <p class="tk-no" role="status">{WHY[silent]}{talk.words && silent !== 'held' ? ' What is said is below.' : ''}</p> : null}
      {talk.words ? <p class="tk-words">{talk.words}</p> : null}
    </div>
  )
}
