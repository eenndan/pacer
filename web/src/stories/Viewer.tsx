// The stories over the whole screen (WEB-213). A tap on the right goes on, on the left goes back, held it stands still; sideways is the next
// driver, down closes, up opens the lap. Every one of these is a button or a key too: arrows, space, Escape.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { modal } from '../kit/modal'
import { openSend } from '../community/send'
import { reactToStory, removeStory, seenStory, some, vote } from '../community/api/stories'
import { hrefOf, compareHref as tableHref } from '../community/attach'
import { REACTIONS, REACTION_WORD, type Attach, type Reaction, type Story, type StoryRing } from '../community/types'
import { againstMine, compareHref } from '../compare/href'
import { Avatar } from '../kit/Avatar'
import { Icon } from '../kit/Icon'
import { SheetRow, openSheet } from '../kit/Sheet'
import { reducedMotion } from '../kit/theme'
import { ago, when } from '../kit/time'
import { toast } from '../kit/toast'
import { went } from '../social/went'
import { GLYPH } from '../place/words'
import { signIn } from '../social/Card'
import { requestKey } from '../social/kept'
import { to } from '../social/routes'
import { Failed, failed, lineOf, plural } from '../social/ui'
import type { Who } from '../social/who'
import { filled, first, near } from './near'
import { StoryScene, lapsIn, useStill } from './StoryScene'
import './stories.css'

const LONG = 7000, ASK = 12000, HOLD = 220
const said = (e: unknown) => toast(failed(e), { bad: true, ...signIn(e) })
/** Where the reader went from here to a lap: Back comes to the same story. */
let left: { from: string; ring: string; story: string } | null = null

/** What it shows, in full; two laps as whoever posted them had them (SRV-62). */
const whole = (s: Story, ref: Attach): string => (ref.kind === 'compare' ? tableHref(ref, s.id) : hrefOf(ref))
/** Where a story leads: against the reader's own lap, or to the comparison it shows. */
function wayOf(s: Story, who: Who | null): { href: string; label: string } | null {
  const laps = lapsIn(s), a = laps[0]
  if (!a) return s.body.kind === 'attach' && !s.body.attach.gone ? { href: hrefOf(s.body.attach.ref), label: 'Open' } : null
  if (s.body.kind === 'poll') return s.body.votes && laps[1] ? { href: compareHref(a.id, laps[1].id), label: 'See where' } : null
  if (s.body.attach.gone) return null
  if (laps[1]) return { href: whole(s, s.body.attach.ref), label: 'See where' }
  const best = who?.best(a)
  return { href: againstMine(a, best?.id), label: a.mine || !best ? 'Compare' : 'Compare with mine' }
}

/** A driver beside the one that is on, small and dim. */
function Next({ ring, at, go }: { ring: StoryRing; at: number; go: () => void }) {
  const still = useStill(lapsIn(ring.stories[first(ring)])[0])
  return (
    <button type="button" class="st-beside" data-at={at} tabIndex={-1} aria-label={`${ring.author.name}'s story`} onClick={go}>
      {still ? <img class="st-still" src={still} alt="" draggable={false} /> : null}
      <span class="st-beside-in"><Avatar user={ring.author} size={72} ring={ring.unseen ? 'new' : 'seen'} /><b>{ring.author.name}</b></span>
    </button>
  )
}

export function Viewer(props: { from: string; rings: StoryRing[]; at: number; who: Who | null; close: () => void }) {
  const [rings, setRings] = useState(props.rings), here = (() => { const k = left?.from === props.from ? rings.findIndex((r) => r.author.id === left!.ring) : -1; return k < 0 ? null : { r: k, s: Math.max(0, rings[k]!.stories.findIndex((s) => s.id === left!.story)) } })()
  const [at, set] = useState(() => ({ ...(here ?? { r: props.at, s: first(rings[props.at]!) }), way: 0 }))
  const ring = rings[at.r]!, s = ring.stories[at.s]!, still = reducedMotion()
  const [stopped, stop] = useState(false), [held, hold] = useState(false), [busy, setBusy] = useState(false), [open, setOpen] = useState(false), [away, setAway] = useState(document.hidden), [text, write] = useState('')
  const asked = useRef(new Set<string>()), [stuck, say] = useState<string | null>(null), [turn, again] = useState(0)
  const paused = !!s.wait || stopped || held || busy || open || away || !!text
  const dlg = useRef<HTMLDialogElement>(null), bar = useRef<HTMLElement>(null), spent = useRef(0), stage = useRef<HTMLDivElement>(null)
  const poll = s.body.kind === 'poll', told = s.body.kind === 'poll' && !!s.body.votes

  const close = () => { left = null; props.close() }
  const go = (r: number, story: number, way: number) => { setOpen(false); write(''); set({ r, s: story, way }) }
  const on = () => (at.s < ring.stories.length - 1 ? go(at.r, at.s + 1, 0) : driver(1))
  const back = () => (at.s > 0 ? go(at.r, at.s - 1, 0) : driver(-1))
  const driver = (d: 1 | -1) => { const r = rings[at.r + d]; if (r) go(at.r + d, first(r), d); else if (d > 0) close(); else spent.current = 0 }
  const change = (x: Story) => setRings((all) => all.map((r) => (r.author.id !== x.author.id ? r : { ...r, stories: r.stories.map((y) => (y.id === x.id ? { ...x, seen: true } : y)) })))
  const now = useRef({ on, back, driver, close }); now.current = { on, back, driver, close }

  useLayoutEffect(() => {
    left = null
    const d = dlg.current!, seen = () => setAway(document.hidden)
    modal(d)
    document.addEventListener('visibilitychange', seen)
    return () => { document.removeEventListener('visibilitychange', seen); d.close() }
  }, [])
  useLayoutEffect(() => { spent.current = 0; if (bar.current) bar.current.style.transform = still ? '' : 'scaleX(0)' }, [s.id, told])
  // What is about to be seen is asked for while this one is on.
  useEffect(() => {
    const waits = new Set(rings.flatMap((r) => r.stories.flatMap((x) => (x.wait && !asked.current.has(x.id) ? x.id : [])))), ids = near(rings, at.r, at.s).filter((id) => waits.has(id))
    if (!ids.length) return
    for (const id of ids) asked.current.add(id)
    some(ids).then((came) => { say(null); setRings((all) => filled(all, came, ids)) }, (e) => { for (const id of ids) asked.current.delete(id); say(lineOf(e)) })
  }, [at.r, at.s, turn])
  useEffect(() => { if (s.wait) return; s.seen = true; if (!s.mine) void seenStory(s.id).catch(() => {}) }, [s.id, s.wait])
  useEffect(() => {
    if (paused || still) return
    let raf = 0, was = 0
    const long = poll && !told ? ASK : LONG, step = (ms: number) => {
      if (was) spent.current += Math.min(100, ms - was)
      was = ms
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, spent.current / long)})`
      if (spent.current >= long) return now.current.on()
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [s.id, paused, told])

  const way = wayOf(s, props.who), lap = lapsIn(s)[0]
  const leave = () => { left = { from: props.from, ring: ring.author.id, story: s.id } }
  const lead = () => { const href = s.body.kind === 'attach' && !s.body.attach.gone ? whole(s, s.body.attach.ref) : way?.href; if (href) { leave(); location.hash = href.slice(href.indexOf('#')) } }
  const during = async (p: Promise<unknown>) => { setBusy(true); try { await p } finally { setBusy(false) } }

  // ---- the finger ----
  const g = useRef<{ x: number; y: number; t: number; timer: number; used: boolean } | null>(null), used = useRef(false)
  const down = (e: PointerEvent) => {
    if (e.button || !e.isPrimary) return
    used.current = false
    g.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, used: false, timer: window.setTimeout(() => { if (g.current) { g.current.used = true; hold(true) } }, HOLD) }
  }
  const move = (e: PointerEvent) => {
    const f = g.current, el = stage.current!
    if (!f) return
    const dx = e.clientX - f.x, dy = e.clientY - f.y
    if (Math.hypot(dx, dy) > 8) { f.used = true; clearTimeout(f.timer); hold(true) }
    if (f.used && dy > 0 && dy > Math.abs(dx)) el.style.transform = `translateY(${dy}px) scale(${Math.max(0.8, 1 - dy / 1600)})`
  }
  const up = (e: PointerEvent) => {
    const f = g.current, el = stage.current!
    g.current = null
    hold(false)
    if (!f) return
    clearTimeout(f.timer)
    used.current = f.used
    el.style.transform = ''
    if (e.type === 'pointercancel' || !f.used) return
    const dx = e.clientX - f.x, dy = e.clientY - f.y
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) driver(dx < 0 ? 1 : -1)
    else if (dy > 90) close()
    else if (dy < -70) lead()
  }
  const tap = (f: () => void) => () => { if (!used.current) f(); used.current = false }
  const key = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (el.closest('input') || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'ArrowRight') on()
    else if (e.key === 'ArrowLeft') back()
    else if (e.key === 'ArrowDown') driver(1)
    else if (e.key === 'ArrowUp') driver(-1)
    else if (e.key === ' ' && !el.closest('button:not(.st-tap), a')) stop(!stopped)
    else return
    e.preventDefault()
  }

  // ---- what can be done ----
  const choose = (side: 0 | 1) => { vote(s.id, side).then(change, said) }
  const react = (what: Reaction) => {
    const mine = s.reacted?.mine === what ? null : what
    reactToStory(s.id, mine).then((reacted) => { change({ ...s, reacted }); setOpen(false); if (mine) toast(`${GLYPH[mine]} sent to ${s.author.name}`) }, said)
  }
  const replied = useRef(requestKey()).current
  const reply = async (e: Event) => {
    e.preventDefault()
    const words = text.trim()
    if (!words) return
    try {
      const m = await import('../community/api/messages'), t = await m.startThread([s.author.handle])
      await m.send(t.id, { key: replied.of([t.id, s.id, words]), text: words, attach: { kind: 'story', id: s.id } })
      replied.forget()
      write('')
      ;(document.activeElement as HTMLElement | null)?.blur()
      went([s.author.name], to.messages(t.id), { go: leave })
    } catch (x) { said(x) }
  }
  const drop = async () => {
    try {
      await removeStory(s.id)
      const rest = ring.stories.filter((x) => x.id !== s.id)
      toast('Story deleted')
      if (!rest.length) return close()
      setRings(rings.map((r) => (r === ring ? { ...r, stories: rest } : r)))
      go(at.r, Math.min(at.s, rest.length - 1), 0)
    } catch (x) { said(x) }
  }
  const more = (from: HTMLElement) => void during(openSheet({ title: s.mine ? 'Your story' : s.author.name }, (shut) => {
    const then = (f: () => void) => () => { shut(); setTimeout(f, 220) }
    return (
      <>
        {lap ? <SheetRow icon={<Icon name="gauge" />} title="Open the lap" href={to.lap(lap.id)} onClick={leave} /> : null}
        <SheetRow icon={<Icon name="user-circle" />} title={s.mine ? 'Your profile' : 'Profile'} href={to.user(s.author.handle)} onClick={leave} />
        {s.mine ? <SheetRow icon={<Icon name="star" />} title="Keep as a highlight" onClick={then(() => void during(import('./Highlights').then((m) => m.openKeep(s.id))))} /> : null}
        {s.mine ? <SheetRow icon={<Icon name="trash" />} title="Delete" onClick={then(() => void drop())} />
          : <SheetRow icon={<Icon name="eye-slash" />} title="Mute, block or report" onClick={then(() => void import('../social/Moderate').then((m) => m.openModeration(from, { user: s.author, thing: { kind: 'story', id: s.id } }, close)))} />}
      </>
    )
  }))

  const counts = REACTIONS.filter((r) => s.reacted?.counts[r])
  return (
    <dialog ref={dlg} class="st-view" data-theme="dark" aria-label={`${ring.author.name}'s story`} onCancel={(e) => { e.preventDefault(); close() }} onKeyDown={key}>
      <div class="st-wall" onClick={close} />
      {[-2, -1, 1, 2].map((d) => (rings[at.r + d] ? <Next key={rings[at.r + d]!.author.id} ring={rings[at.r + d]!} at={d} go={() => go(at.r + d, first(rings[at.r + d]!), d)} /> : null))}
      <div class={`st-stage ${held ? 'held' : ''}`} ref={stage} tabIndex={-1} autofocus>
        <div class={`st-page ${at.way ? (at.way > 0 ? 'from-right' : 'from-left') : ''}`} key={ring.author.id} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <button type="button" class="st-tap prev" aria-label="Previous" onClick={tap(back)} />
          <button type="button" class="st-tap next" aria-label="Next" onClick={tap(on)} />
          <div class="st-scene" key={s.id} aria-busy={!!s.wait}>{!s.wait ? <StoryScene s={s} paused={paused} vote={choose} /> : stuck ? <div class="st-foot"><Failed line={stuck} retry={() => { say(null); again(turn + 1) }} /></div> : null}</div>
        </div>
        <header class="st-head">
          <div class="st-bars" role="img" aria-label={`${at.s + 1} of ${ring.stories.length}`}>{ring.stories.map((x, i) => <i key={x.id} class={i < at.s ? 'done' : ''}>{i === at.s ? <b ref={bar} /> : null}</i>)}</div>
          <a class="st-who" href={to.user(s.author.handle)} onClick={leave}><Avatar user={s.author} size={32} /><b>{s.mine ? 'You' : s.author.name}</b><time title={when(s.at)}>{ago(s.at)}</time>{s.sample ? <span>Sample</span> : null}</a>
          {still ? null : <button type="button" class="k-icon-btn" aria-label={stopped ? 'Play' : 'Pause'} onClick={() => stop(!stopped)}><Icon name={stopped ? 'play' : 'pause'} fill size={20} /></button>}
          <button type="button" class="k-icon-btn" aria-label="More" aria-haspopup="dialog" onClick={(e) => more(e.currentTarget)}><Icon name="dots-three" /></button>
          <button type="button" class="k-icon-btn" aria-label="Close" onClick={close}><Icon name="x" /></button>
        </header>
        {way ? <a class="k-btn primary st-way" key={s.id + way.label} href={way.href} onClick={leave}><Icon name="square-split-horizontal" size={20} />{way.label}</a> : null}
        <footer class="st-do">
          {s.mine ? (
            <>
              <span class="st-seen"><Icon name="eye" size={20} />{s.views === undefined ? null : `${plural(s.views, 'view')}${import.meta.env.VITE_ONLINE && s.until > Date.now() ? ` · on for ${Math.ceil((s.until - Date.now()) / 36e5)} h` : ''}`}{counts.map((r) => <span key={r} title={REACTION_WORD[r]}>{GLYPH[r]} {s.reacted!.counts[r]}</span>)}</span>
              <button type="button" class="k-btn" onClick={() => void during(import('./AddStory').then((m) => m.openAddStory()))}><Icon name="plus" size={20} />Add</button>
            </>
          ) : (
            <>
              {open ? <div class="st-feel" role="group" aria-label="React">{REACTIONS.map((r) => <button key={r} type="button" aria-pressed={s.reacted?.mine === r} onClick={() => react(r)}><span aria-hidden="true">{GLYPH[r]}</span>{REACTION_WORD[r]}</button>)}</div> : null}
              <form onSubmit={reply}><input value={text} onInput={(e) => write(e.currentTarget.value)} onFocus={() => hold(true)} onBlur={() => hold(false)} maxLength={500} placeholder={`Reply to ${s.author.name}`} aria-label={`Reply to ${s.author.name}`} enterKeyHint="send" autocomplete="off" />
                {text ? <button type="submit" class="k-icon-btn" aria-label="Send the reply"><Icon name="arrow-right" /></button> : null}</form>
              <button type="button" class={`k-icon-btn ${s.reacted?.mine ? 'on' : ''}`} aria-label="React" aria-expanded={open} onClick={() => setOpen(!open)}>{s.reacted?.mine ? <span class="st-mine">{GLYPH[s.reacted.mine]}</span> : <Icon name="smiley" />}</button>
              <button type="button" class="k-icon-btn" aria-label="Send to someone" aria-haspopup="dialog" onClick={(e) => void during(openSend({ kind: 'story', id: s.id }, e.currentTarget))}><Icon name="paper-plane-tilt" /></button>
            </>
          )}
        </footer>
      </div>
      <button type="button" class="k-icon-btn on-media st-arrow prev" aria-label="Back" tabIndex={-1} disabled={!at.r && !at.s} onClick={back}><Icon name="caret-left" /></button>
      <button type="button" class="k-icon-btn on-media st-arrow next" aria-label="On" tabIndex={-1} onClick={on}><Icon name="caret-right" /></button>
    </dialog>
  )
}
