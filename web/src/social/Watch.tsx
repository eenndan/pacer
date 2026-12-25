// Watch (WEB-118, WEB-214): laps one after another, each filling the screen, and now and then two of them compared. This is the feed:
// what is in it, from one item to the next, the keys and the buttons beside it. An item is watch/Lap.tsx or watch/Two.tsx. Only the one
// in sight and its two neighbours are in the page, and at most the one in sight, the one that leaves and the one ahead have a <video>:
// the next one's first frame is decoded before it is asked for.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import './watch.css'
import { lapTime } from '../app/format'
import { Empty } from '../kit/controls'
import { Icon } from '../kit/Icon'
import { toast } from '../kit/toast'
import { atRest, ready } from '../watch/begin'
import { type Around, loadAround, rowsOf, forYou } from '../watch/around'
import { type Ctl, type ItemProps, LapItem } from '../watch/Lap'
import { usePrefs } from '../watch/prefs'
import { Settings } from '../watch/Settings'
import { TwoItem } from '../watch/Two'
import { WIDE, useMatch } from '../watch/use'
import { api } from './api'
import type { FeedPage, FeedScope, LapPost } from './contracts'
import { onGone, standing } from './gone'
import { keepWatching, patchFeed, refreshFeed, watching, whereOf, without, type Watching } from './kept'
import { to } from './routes'
import { Later, lineOf } from './ui'

const comments = () => import('../watch/Talk')
/** From one item to the next by a key, a button or the wheel, ms; and how long the scroll rests before the lap is looked into. */
const GLIDE = 260, REST = 140
const still = matchMedia('(prefers-reduced-motion: reduce)')

/** For you: a page of the laps with a video and a page of all of them, together; each has its own cursor. */
const mixed = async (c: string | null): Promise<FeedPage> => {
  const [video, all] = c ? (JSON.parse(c) as (string | null)[]) : ['', '']
  const none: FeedPage = { items: [], next: null }, [v, a] = await Promise.all([video == null ? none : api.feed(video || null, { video: true }), all == null ? none : api.feed(all || null)])
  return { items: forYou([...v.items, ...a.items.filter((p) => !v.items.some((q) => q.id === p.id))]), next: v.next === null && a.next === null ? null : JSON.stringify([v.next, a.next]) }
}
const fresh = (scope: FeedScope): Watching & { scope: FeedScope } => ({ items: [], next: null, done: false, home: null, scope, load: scope === 'following' ? (c) => api.feed(c, { scope }) : mixed })
/** The laps to go through: those handed over (kept.ts), else the lap asked for and then everyone's. */
function lapsFrom(id: string | null): Watching {
  const w = watching()
  if (w && (id === null ? !w.home : w.items.some((p) => p.id === id))) return w
  const f = fresh('everyone')
  keepWatching(f)
  return f
}
const scopeOf = (k: Watching): FeedScope | null => ('scope' in k ? (k.scope as FeedScope) : k.home === '#/following' ? 'following' : k.home ? null : 'everyone')

export default function Watch(props: { id: string | null }) {
  const [k, take] = useState(() => lapsFrom(props.id)), scope = scopeOf(k)
  const [, draw] = useState(0), again = () => draw((x) => x + 1)
  const rows = rowsOf(k.items), n = rows.length
  const [i, setI] = useState(() => Math.max(0, rows.findIndex((r) => r.key === props.id)))
  const [settled, settle] = useState(true)
  /** Which way the last one went, and which it was: what to have ready, and what to keep until it is out of sight. */
  const way = useRef({ i, dir: 1, from: i })
  if (way.current.i !== i) way.current = { i, dir: i > way.current.i ? 1 : -1, from: way.current.i }
  const [prefs, put] = usePrefs(), [refused, refuse] = useState(false), sound = prefs.sound && !refused
  const [play, setPlay] = useState(!still.matches), [rate, setRate] = useState(1), [fast, setFast] = useState(false), [hidden, hide] = useState(document.hidden)
  const [error, say] = useState<string | null>(null)
  const [around, know] = useState<Around | null>(null), [talk, setTalk] = useState(false), [set, setSet] = useState(false)
  const root = useRef<HTMLDivElement>(null), laps = useRef<HTMLDivElement>(null), ctl = useRef<Ctl | null>(null), wide = useMatch(WIDE)
  const row = rows[i], post = row?.kind === 'lap' ? row.post : undefined

  // ---- the laps -----------------------------------------------------------------------------------

  const busy = useRef<Watching | null>(null), live = useRef(true)
  const load = async () => {
    if (busy.current === k || k.done) return
    busy.current = k
    say(null)
    try {
      const first = !k.items.length && props.id && scope === 'everyone' ? await standing(() => api.post(props.id!)).catch(() => { toast("That lap isn't here any more"); return null }) : null
      if (first && live.current) { await ready([first], again).catch(() => {}); k.items = [first]; again() }
      const p = await standing(() => k.load(k.next)), seen = new Set(k.items.map((q) => q.id))
      if (!live.current) return
      const come = p.items.filter((q) => !seen.has(q.id))
      await ready(come, again).catch(() => {})   // each begins at its action (WEB-329)
      if (!live.current) return
      k.items = [...k.items, ...come]
      k.next = p.next
      k.done = p.next === null
      again()
    } catch (e) {
      if (live.current) say(lineOf(e))
    } finally {
      if (busy.current === k) busy.current = null
    }
  }
  useEffect(() => { if (i > n - 4 && !error) void load() }, [i, n, k])
  const turn = (to: FeedScope) => {
    if (to === scope) return
    const f = fresh(to)
    keepWatching(f)
    settle(true); setTalk(false); setI(0); know(null); say(null); setPlay(!still.matches)
    way.current = { i: 0, dir: 1, from: 0 }
    take(f)
  }

  useEffect(() => atRest(settled), [settled])
  // At rest on one: its address, what the reader has to do with it, and the film of the one ahead.
  useEffect(() => {
    if (!settled || !row) return
    let on = true
    const film = (p: LapPost, media: LapPost['media']) => { if (media) { Object.assign(p, { media }); again() } }
    const ahead = () => {
      const next = rows[i + way.current.dir]
      // Asked for whatever it has: with its film in hand already (Home had played it), one blocked in another tab stayed (WEB-133).
      if (on && next?.kind === 'lap') void api.post(next.post.id).then((p) => { if (next.post.media?.state === 'ready' && !next.post.media.video) film(next.post, p.media) }, gone(next.post))
    }
    if (!post) { ahead(); return () => void (on = false) }
    history.replaceState(history.state, '', to.watch(post.id))
    loadAround(post, (a) => {
      if (!on) return
      know(a)
      if (a.corners.length) return
      const { refs } = a
      if (!post.media?.video) film(post, refs.post.media)
      // Changed since the list was asked for (WEB-132), in another tab say. Not its trace, which is being played, nor what is counted beside the buttons.
      const { author, caption, mentions, vehicleClass, conditions, visibility, editedAt, honour, toRecordS, goal, commentsFor } = refs.post
      Object.assign(post, { author, caption, mentions, vehicleClass, conditions, visibility, editedAt, honour, toRecordS, goal, commentsFor })
      again()
      ahead()
    }).catch(gone(post))
    return () => void (on = false)
  }, [settled, row?.key])

  /** Gone since the list was asked for, or not this reader's to see any more: that one alone goes from here. */
  const gone = (p: LapPost) => (e: unknown) => { if (live.current && (e as { code?: string }).code === 'not-found') drop((q) => q.id === p.id) }
  const drop = (gone: (p: LapPost) => boolean) => {
    const { i, rows, k } = latest.current   // as last shown: some may have gone from the list by themselves
    k.items = k.items.filter((p) => !gone(p))
    const left = rowsOf(k.items).map((r) => r.key), here = rows.slice(i).find((r) => left.includes(r.key))
    setI(here ? left.indexOf(here.key) : left.length)
    again()
  }
  // Gone by what the reader did, here or in another tab: neither it nor a neighbour stays for a frame (WEB-138).
  useLayoutEffect(() => onGone((gone) => { const { k } = latest.current; without(k, gone, whereOf(k.home)); drop(() => false) }), [])
  const onHidden = () => {
    const by = post?.author.id
    refreshFeed()
    keepWatching(k)
    setTalk(false)
    api.hidden().then(({ muted, blocked }) => { const out = new Set([...muted, ...blocked].map((u) => u.id)); if (by && out.has(by)) drop((p) => out.has(p.author.id)) }, () => {})
  }

  // ---- from one to the next -----------------------------------------------------------------------

  const height = () => laps.current!.getBoundingClientRect().height
  /** A glide is under way: the scroll is this page's, not the reader's. */
  const glide = useRef(0), rest = useRef(0)
  const stop = () => { cancelAnimationFrame(glide.current); glide.current = 0; laps.current?.style.removeProperty('scroll-snap-type') }
  const rested = () => { clearTimeout(rest.current); rest.current = window.setTimeout(() => settle(true), REST) }
  /** Whether it plays is said with it: a render later, the lap that comes had begun for a reader who asked for less motion. */
  const come = (j: number) => { settle(false); setTalk(false); setFast(false); setI(j); setPlay(!still.matches) }
  const go = (j: number) => {
    if (j < 0 || j > n || j === i) return
    dragged.current = false
    come(j)
  }
  // Put where the lap is, over a moment when it was asked for by a key.
  const towards = useRef(-1)
  useLayoutEffect(() => {
    const el = laps.current!, h = height(), from = el.scrollTop, by = i * h - from
    const same = towards.current === i
    towards.current = i
    if (dragged.current || same) return   // only the list has grown: put back here, it pulled the lap from under a finger on its way (WEB-258)
    stop()
    if (settled || still.matches || Math.abs(by) < 1) { el.scrollTop = i * h; if (!settled) rested(); return }
    el.style.scrollSnapType = 'none'
    const t0 = performance.now()
    const tick = (t: number) => {
      const x = Math.min(1, Math.max(0, t - t0) / GLIDE)
      el.scrollTop = from + by * (1 - (1 - x) ** 3)
      if (x < 1) glide.current = requestAnimationFrame(tick)
      else { stop(); rested() }
    }
    glide.current = requestAnimationFrame(tick)
  }, [i, n, k])
  /** The finger, or whatever else scrolls the page itself. */
  const dragged = useRef(false)
  const onScroll = () => {
    if (glide.current || !laps.current) return   // its last scroll is told a frame after the page was left (WEB-132)
    const j = Math.min(n, Math.max(0, Math.round(laps.current.scrollTop / height())))
    rested()
    if (j === i) return
    dragged.current = true
    come(j)
  }
  useEffect(() => { if (settled) dragged.current = false }, [settled])

  const latest = useRef({ go, i, rows, k })
  latest.current = { go, i, rows, k }
  // In the frame it opens in: a key pressed before it had the focus was lost (WEB-137).
  useLayoutEffect(() => {
    live.current = true
    const el = laps.current!
    document.title = 'Watch — Pacer'
    root.current!.focus({ preventScroll: true })
    // One lap to a turn of the wheel, whatever its size; a trackpad's glide, which fades for a second, is no second turn.
    let sum = 0, last = 0, was = 0, armed = true, since = 0
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) return
      e.preventDefault()
      const d = e.deltaY * (e.deltaMode ? 30 : 1), t = e.timeStamp
      if (t - last > 150 || (t - since > 400 && Math.abs(d) > 1.5 * was + 8)) { sum = 0; armed = true }
      last = t
      was = Math.abs(d)
      sum += d
      if (!armed || Math.abs(sum) < 30) return
      armed = false
      since = t
      latest.current.go(latest.current.i + Math.sign(sum))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const sized = new ResizeObserver(() => { if (!glide.current) el.scrollTop = latest.current.i * height() })
    sized.observe(el)
    const seen = () => hide(document.hidden), calm = () => { if (still.matches) setPlay(false) }
    const top = () => latest.current.go(0)   // the bar's Watch, pressed again (nav.ts)
    addEventListener('pacer:top', top)
    document.addEventListener('visibilitychange', seen)
    still.addEventListener('change', calm)
    return () => {
      live.current = false
      stop()
      clearTimeout(rest.current)
      sized.disconnect()
      removeEventListener('pacer:top', top)
      document.removeEventListener('visibilitychange', seen)
      still.removeEventListener('change', calm)
    }
  }, [])
  // What had the focus may have gone with its lap.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (!root.current!.contains(document.activeElement) || document.activeElement!.closest('.w-item')) root.current!.focus({ preventScroll: true })
  }, [row?.key])

  // ---- what is asked of the one in sight ----------------------------------------------------------

  // On the <video> itself, inside the press: Safari lets a video sound, or start at all on a phone saving its battery, only
  // while the press is being handled, and the effects that follow it are too late (WEB-123).
  const toggle = () => { if (!row) return; if (!play) for (const v of ctl.current?.films() ?? []) void v.play().catch(() => {}); setPlay(!play) }
  const listen = () => { const v = ctl.current?.films()[0]; if (v) v.muted = sound; refuse(false); put({ sound: !sound }) }
  const back = () => { if (k.home) history.back(); else location.hash = '#/' }
  const step = (by: number) => ctl.current?.seek(Math.min(1, Math.max(0, ctl.current.place() + by)))
  const key = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || el.closest('dialog')) return
    if (e.key === 'Escape' && talk) { e.preventDefault(); return setTalk(false) }
    if (el.closest('.cm-side') || el.matches('input:not([type=range]), textarea')) return
    const ranged = el.matches('input[type=range]')
    const does: Record<string, () => void> = {
      Escape: back, ArrowDown: () => go(i + 1), PageDown: () => go(i + 1), j: () => go(i + 1), ArrowUp: () => go(i - 1), PageUp: () => go(i - 1), k: () => go(i - 1),
      l: () => ctl.current?.like?.(), c: () => { if (post) setTalk(!talk) }, v: () => ctl.current?.compare(), m: listen, h: () => put({ hud: !prefs.hud }), f: () => put({ fit: !prefs.fit }), 0: () => ctl.current?.seek(0),
      ...(ranged ? {} : { ArrowLeft: () => step(-0.02), ArrowRight: () => step(0.02) }), ...(el.closest('button, a') ? {} : { ' ': toggle }),
    }
    const act = does[e.key.length === 1 ? e.key.toLowerCase() : e.key]
    if (!act) return
    e.preventDefault()
    if (!e.repeat || /^Arrow(Left|Right)$/.test(e.key) || (/^(Arrow|Page)/.test(e.key) && settled)) act()
  }
  /** A button pressed by a pointer keeps no focus, so Space plays and pauses still; by a key, it does. */
  const letGo = (e: MouseEvent) => { if (e.detail && (e.target as Element).closest('button, input') && !(e.target as Element).closest('dialog, .cm-side')) root.current!.focus({ preventScroll: true }) }

  const { dir, from } = way.current, here = around && around.id === post?.id ? around : null
  const item = (j: number): ItemProps => ({ i: j, n: k.done ? n : -1, now: j === i, film: j === i || j === i + dir || (!settled && j === from), play: play && !hidden, rate: fast ? 2 : rate, sound, wide, fit: prefs.fit, hud: prefs.hud, said: prefs.said,
    onToggle: toggle, onFast: setFast, onRefused: (loud) => (loud ? refuse(true) : setPlay(false)), give: (c) => { if (c || j === latest.current.i) ctl.current = c } })
  const slots = [i - 1, i, i + 1].filter((j) => j >= 0 && j <= n)
  return (
    <div class={talk ? 'w talk' : 'w'} data-theme="dark" ref={root} tabIndex={-1} role="region" aria-label="Watch laps" onKeyDown={key} onClick={letGo}>
      <h1 class="soc-sr">Watch</h1>
      <p class="soc-sr" role="status">{row && settled ? (post ? `Lap: ${post.author.name}, ${lapTime(post.lapTimeS)} at ${post.track.name}` : `Two laps compared at ${row.post.track.name}`) : ''}</p>
      <div class="w-top">
        {k.home ? <button type="button" class="k-icon-btn" aria-label="Back" title="Back (Esc)" onClick={back}><Icon name="arrow-left" size={24} /></button> : null}
        <div class="w-tabs" role="group" aria-label="Whose laps">{([['everyone', 'For you'], ['following', 'Following']] as const).map(([v, name]) => <button key={v} type="button" aria-pressed={scope === v} onClick={() => turn(v)}>{name}</button>)}</div>
        <span class="w-gap" />
        {fast || rate !== 1 ? <button type="button" class="w-fast" aria-label="Normal speed" onClick={() => setRate(1)}><Icon name="fast-forward" fill size={14} />{fast ? 2 : rate}×</button> : null}
        {wide || !post?.media || post.media.state === 'failed' ? null : <button type="button" class="k-icon-btn" aria-label={prefs.fit ? 'Fill the screen' : 'Fit the whole picture'} title={prefs.fit ? 'Fill' : 'Fit'} aria-pressed={prefs.fit} onClick={() => put({ fit: !prefs.fit })}><Icon name={prefs.fit ? 'arrows-out' : 'arrows-in'} size={24} /></button>}
        <button type="button" class="k-icon-btn" aria-label="Sound" title="Sound (M)" aria-pressed={sound} onClick={listen}><Icon name={sound ? 'speaker-high' : 'speaker-slash'} size={24} /></button>
        <button type="button" class="k-icon-btn" aria-label="Playback" title="Playback" onClick={() => setSet(true)}><Icon name="sliders-horizontal" size={24} /></button>
      </div>
      <div class="w-laps" ref={laps} tabIndex={-1} onScroll={onScroll} onTouchStart={() => { if (glide.current) { stop(); rested() } }}>
        <i style={{ height: `${100 * (n + 1)}%` }} aria-hidden="true" />
        {slots.map((j) => {
          const r = rows[j]
          // Not the same element once there are laps: moved down, it took the scroll along, and a link to a lap showed the one after it (WEB-329).
          if (!r) return (
            <div key={n ? 'end' : 'wait'} class="w-item w-end" style={{ top: `${100 * j}%` }} inert={j !== i} aria-busy={!k.done && !error}>
              {error ? <Empty icon="warning-circle" title="These laps didn't load" line={error} action={{ label: 'Try again', onClick: () => void load() }} />
                : !k.done ? <span class="k-skel w-load" aria-label="Loading laps" />
                  : n ? <Empty title="You're all caught up" action={{ label: 'Back to the first', onClick: () => { settle(true); setI(0) } }} />
                    : scope === 'following' ? <Empty icon="users" title="Your grid is empty" line="Laps of the drivers you follow play here." action={{ label: 'Find drivers', href: '#/explore' }} />
                      : <Empty title="No laps here yet" action={{ label: 'Go to Home', href: '#/' }} />}
            </div>
          )
          return r.kind === 'two' ? <TwoItem key={r.key} post={r.post} {...item(j)} />
            : <LapItem key={r.key} post={r.post} {...item(j)} around={j === i ? here : null} talking={talk && j === i} onTalk={() => setTalk(!talk)} onWho={(who) => know((a) => (a?.who?.user.id === who.user.id ? { ...a, who } : a))} onHidden={onHidden} drawn={again} />
        })}
      </div>
      <div class="w-step">
        <button type="button" class="k-icon-btn" aria-label="Previous lap" title="Previous (↑)" disabled={i === 0} onClick={() => go(i - 1)}><Icon name="caret-up" size={24} /></button>
        <button type="button" class="k-icon-btn" aria-label="Next lap" title="Next (↓)" disabled={i >= n} onClick={() => go(i + 1)}><Icon name="caret-down" size={24} /></button>
      </div>
      {talk && post ? <Later key={post.id} load={comments} quiet with={{ post, corners: here?.corners, place: () => ctl.current?.place() ?? null, onPlace: (f: number) => ctl.current?.seek(f), vs: here && here.rival && here.rival !== 'own' ? here.rival.id : null,
        onCount: (commentCount: number) => { if (commentCount !== post.commentCount) { patchFeed(post.id, { commentCount }); post.commentCount = commentCount; again() } ctl.current?.said?.() }, onHidden, onClose: () => setTalk(false) }} /> : null}
      {set ? <Settings prefs={prefs} put={put} rate={rate} onRate={setRate} wide={wide} onClose={() => setSet(false)} /> : null}
    </div>
  )
}
