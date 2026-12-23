// Home's laps as a list of any length (WEB-114). Only the cards near the window are in the page, each at its own place
// in a box as tall as all of them; a card's height is taken from the page, never assumed for long. `kept` outlives the
// list, so Back finds the same cards at the same places in its first frame. The ARIA feed pattern: articles in reading
// order that say which they are, Page Down and Page Up from one to the next.

import type { ComponentChildren, VNode } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { CardSkeleton, LapCard, type Previewing } from './Card'
import type { FeedPage, LapPost } from './contracts'
import { onGone, standing, type Where } from './gone'
import { keepWatching, without, type Kept } from './kept'
import { lineOf, onMore, plural } from './ui'

/** Between two cards, and how far past the window's edges cards are kept, px. */
const GAP = 16, OVER = 600
/** A preview plays while this much of its card is in sight, and starts once the scroll has rested, ms. */
const MOSTLY = 0.6, REST = 250
const PULL = 90, ASK_EVERY = 60_000

/** Set by the button on a card, for this browser. */
const OFF = 'pacer.previews'
const still = matchMedia('(prefers-reduced-motion: reduce)'), sparing = matchMedia('(prefers-reduced-data: reduce)')
const denied = (): boolean => still.matches || sparing.matches || !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData
const unwanted = (): boolean => { try { return localStorage.getItem(OFF) === 'off' } catch { return false } }

/** What Home's header asks of the list. */
export interface FeedHandle { refresh?: () => void; /** Hands these laps to the Watch page (WEB-118), before its link is followed. */ watch?: () => void }

/** The top of each card in the list; the last is where the next one would be. */
function placesOf(k: Kept): number[] {
  const out = [0]
  for (const p of k.items) out.push(out[out.length - 1]! + (k.h.get(p.id) ?? k.est) + GAP)
  return out
}
/** The card at `y` in the list: the last whose top is not below it. */
function cardAt(tops: number[], y: number): number {
  let lo = 0, hi = Math.max(0, tops.length - 2)
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1
    if (tops[m]! <= y) lo = m
    else hi = m - 1
  }
  return lo
}

export function FeedList(props: { kept: Kept; where: Where; load: (cursor: string | null) => Promise<FeedPage>; handle: FeedHandle; newest: boolean; onRefresh: () => void; empty: ComponentChildren; end: ComponentChildren }) {
  const k = props.kept
  const [, draw] = useState(0)
  const again = () => draw((n) => n + 1)
  const [error, say] = useState<string | null>(null)
  const [told, tell] = useState('')
  const [fresh, setFresh] = useState<{ page: FeedPage; news: LapPost[] } | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null), pull = useRef<HTMLDivElement>(null)
  const busy = useRef(false), live = useRef(true), failed = useRef(false)
  /** The cards in the page, [a, b); the one with the focus, kept there with its neighbours wherever the window goes. */
  const range = useRef<[number, number]>([0, 0]), focus = useRef<string | null>(null)
  /** A card to be put back at this height of the window once the list has been measured anew. */
  const hold = useRef<{ id: string; y: number } | null>(null)
  const END = '', atEnd = () => ({ id: END, y: list.current!.getBoundingClientRect().top + now.current.tops.at(-1)! })
  const rows = useRef(0), pressed = useRef(false)
  const bad = useRef(new Set<string>())
  const made = useRef(new Map<string, { of: unknown[]; card: VNode }>())

  const tops = placesOf(k)
  /** The latest places, their cards and the preview, for what runs between two renders. */
  const now = useRef({ tops, preview, items: k.items })
  now.current = { tops, preview, items: k.items }

  /** Put back at its place, the list begins with the cards in sight; those past the window's edges come a moment later (WEB-135). */
  const over = useRef(k.items.length && k.y ? 0 : OVER)
  const windowOf = (top: number): [number, number] => {
    const t = now.current.tops, n = k.items.length
    return n ? [cardAt(t, -top - over.current), Math.min(n, cardAt(t, innerHeight + over.current - top) + 1)] : [0, 0]
  }
  if (!list.current) {
    range.current = windowOf(k.top - k.y)   // before the page is there to be asked
    // The card to have the focus again may be out of sight: it is in the page all the same.
    const left = k.left === null ? -1 : k.items.findIndex((p) => p.id === k.left)
    if (left >= 0 && (left < range.current[0] || left >= range.current[1])) focus.current = k.left
  }

  const load = async () => {
    if (busy.current || k.done) return
    busy.current = true
    failed.current = false
    say(null)
    try {
      const p = await standing(() => props.load(k.next))
      if (!live.current) return
      const n = k.items.length, seen = new Set(k.items.map((q) => q.id))
      if (onMore()) {
        // Pressed, or gone with the last page: on to the first that came. Else the button stays where it is in the window (WEB-160).
        if (pressed.current || p.next === null) { focus.current = k.items[n - 1]!.id; onwards.current = true }
        else hold.current = atEnd()
      }
      k.items = [...k.items, ...p.items.filter((q) => !seen.has(q.id))]
      k.next = p.next
      k.done = p.next === null
      // The row under the list is another one from here, not the same one pushed down; but for the button with the focus.
      if (!document.activeElement?.closest('.soc-more')) rows.current++
      again()
    } catch (e) {
      failed.current = true
      if (live.current) say(lineOf(e))
    } finally {
      busy.current = pressed.current = false
    }
  }

  // ---- where the list is in the window ----------------------------------------------------------

  const shown = (i: number, top: number): number => {
    const t = now.current.tops, a = top + t[i]!, b = top + t[i + 1]! - GAP
    return (Math.min(b, innerHeight) - Math.max(a, 52)) / (b - a)
  }
  const placeOf = (id: string | null) => (id === null ? -1 : id === END ? k.items.length : k.items.findIndex((p) => p.id === id))
  const resting = useRef(0)
  const pick = () => {
    const el = list.current
    if (!el || !live.current) return
    let best: string | null = null, off = Infinity
    if (!document.hidden && !denied() && !unwanted()) {
      const top = el.getBoundingClientRect().top, t = now.current.tops
      for (let i = range.current[0]; i < range.current[1]; i++) {
        const p = k.items[i]!, d = Math.abs(top + (t[i]! + t[i + 1]!) / 2 - innerHeight / 2)
        if (p.media?.state === 'ready' && p.media.video && !bad.current.has(p.id) && d < off && shown(i, top) >= MOSTLY) { best = p.id; off = d }
      }
    }
    setPreview(best)
  }
  const widen = () => { over.current = OVER; look() }
  const look = () => {
    const el = list.current
    if (!el || !live.current || !/social|home/.test(document.body.className)) return
    const top = el.getBoundingClientRect().top
    k.y = scrollY
    k.top = top + scrollY
    const [a, b] = windowOf(top)
    if (a !== range.current[0] || b !== range.current[1]) { range.current = [a, b]; again() }
    const p = placeOf(now.current.preview)
    if (now.current.preview !== null && (p < 0 || shown(p, top) < MOSTLY)) setPreview(null)
    clearTimeout(resting.current)
    resting.current = window.setTimeout(pick, REST)
    // Two pages of the window ahead; a page that failed is asked for by its button, and so is each while that has the focus.
    if (!failed.current && !onMore() && top + now.current.tops[k.items.length]! < 2.5 * innerHeight + OVER) void load()
  }

  /** Takes the heights of the cards in the page; says whether any was another than thought. */
  const measure = (): boolean => {
    const el = list.current!, w = el.clientWidth
    if (!w) return false
    let changed = false
    const keep = () => {
      changed = true
      if (onMore() && !onwards.current) hold.current ??= atEnd()
      const t = now.current.tops, top = el.getBoundingClientRect().top, i = cardAt(t, 52 - top)
      // Only once the list has gone past the top: before that its first card is where it should be.
      if (!hold.current && top < 52 && k.items[i]) hold.current = { id: k.items[i].id, y: top + t[i]! }
    }
    if (k.w && k.w !== w) { keep(); k.h.clear() }
    k.w = w
    for (const s of el.querySelectorAll<HTMLElement>('.soc-slot')) {
      const id = s.dataset.id!, h = s.getBoundingClientRect().height
      if (h && k.h.get(id) !== h) {
        if (Math.abs((k.h.get(id) ?? k.est) - h) > 0.01) keep()
        k.h.set(id, (k.est = h))
      }
    }
    return changed
  }
  const settle = () => {
    if (!list.current || !k.items.length) return
    if (measure()) return again()
    const h = hold.current, i = h ? placeOf(h.id) : -1
    hold.current = null
    if (i >= 0) {
      const by = list.current.getBoundingClientRect().top + now.current.tops[i]! - h!.y
      if (Math.abs(by) >= 1) scrollBy(0, by)
    }
    look()
    const next = placeOf(focus.current) + 1
    if (onwards.current && next > 0 && k.items[next]) { onwards.current = false; step(next) }
  }

  const onwards = useRef(false)
  /** The focus to a card, and the card to the top of the window. */
  const step = (i: number) => {
    const el = list.current!
    el.querySelector<HTMLElement>(`[data-id="${CSS.escape(k.items[i]!.id)}"] .soc-card`)?.focus({ preventScroll: true })
    scrollBy(0, el.getBoundingClientRect().top + now.current.tops[i]! - 52 - GAP)
  }

  const entered = useRef(false)
  useLayoutEffect(() => {
    if (!entered.current && list.current) {
      entered.current = true
      if (k.items.length && k.y) {
        // What stands above the list may be of another height than it was: the cards are what is put back.
        const top = list.current.getBoundingClientRect().top + scrollY
        scrollTo(0, k.y > k.top ? k.y + top - k.top : k.y)
      }
      // In the page's first frame: a key pressed before the card had the focus again went on from the page's heading (WEB-144).
      if (k.left) list.current.querySelector<HTMLElement>(`[data-id="${CSS.escape(k.left)}"] .soc-thumb`)?.focus({ preventScroll: true })
    }
    settle()
  })

  useEffect(() => {
    live.current = true
    const wider = over.current ? 0 : setTimeout(widen, 150)
    if (!k.items.length) void load()
    k.left = null
    addEventListener('scroll', look, { passive: true })
    addEventListener('resize', settle)
    still.addEventListener('change', pick)
    const turned = () => { if (document.hidden) setPreview(null); else { pick(); void ask() } }
    document.addEventListener('visibilitychange', turned)
    const every = setInterval(() => void ask(), ASK_EVERY)
    return () => {
      live.current = false
      clearTimeout(wider)
      clearTimeout(resting.current)
      clearInterval(every)
      removeEventListener('scroll', look)
      removeEventListener('resize', settle)
      still.removeEventListener('change', pick)
      document.removeEventListener('visibilitychange', turned)
    }
  }, [])

  const some = k.items.length > 0
  useEffect(() => {
    if (!some) return
    const sized = new ResizeObserver(settle)
    sized.observe(list.current!)
    return () => sized.disconnect()
  }, [some])

  // ---- what is new ------------------------------------------------------------------------------

  /** Asks for the first page without showing it: laps shared since wait behind a button, nothing moves. */
  const ask = async () => {
    if (!props.newest || busy.current || document.hidden || !k.items.length) return
    const page = await standing(() => props.load(null)).catch(() => null)
    if (!page || !live.current || busy.current) return
    const had = new Set(k.items.map((p) => p.id)), first = k.items[0]!.createdAt
    const news = page.items.filter((p) => !had.has(p.id) && p.createdAt >= first)
    setFresh(news.length ? { page, news } : null)
  }
  // Laps the reader may see no more go from the list before the next frame; the rest stays where it is in the window (WEB-138).
  useLayoutEffect(() => onGone((gone) => {
    const { tops: t, items } = now.current, top = list.current?.getBoundingClientRect().top ?? 52
    without(k, gone, props.where)
    setFresh(null)
    if (k.items.length === items.length) return
    const at = cardAt(t, 52 - top), i = items.findIndex((p, j) => j >= at && k.items.includes(p))
    if (top < 52 && i >= 0) hold.current = { id: items[i]!.id, y: top + t[i]! }
    again()
    if (!k.items.length) void load()
  }), [])
  const toTop = () => {
    const top = list.current?.getBoundingClientRect().top ?? 0
    if (top < 52) scrollBy(0, top - 52 - GAP)
  }
  const start = (p: FeedPage) => Object.assign(k, { items: p.items, next: p.next, done: p.next === null, gen: k.gen + 1 })
  const takeFresh = () => {
    if (!fresh) return
    const { page, news } = fresh
    // A whole page of them: there may be more between, so the list starts over.
    if (news.length === page.items.length) start(page)
    else k.items = [...news, ...k.items]
    setFresh(null)
    tell(`${plural(news.length, 'new lap')} shown`)
    hold.current = null
    toTop()
    range.current = windowOf(52 + GAP)
    focus.current = news[0]!.id
    again()
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('.soc-card')?.focus({ preventScroll: true }))
  }
  const refresh = async () => {
    if (busy.current) return
    busy.current = true
    failed.current = false
    tell('')
    if (pull.current) pull.current.textContent = 'Refreshing…'
    props.onRefresh()
    const had = new Set(k.items.map((p) => p.id)), inside = !!list.current?.contains(document.activeElement)
    try {
      const p = await standing(() => props.load(null))
      if (!live.current) return
      const n = p.items.filter((q) => !had.has(q.id)).length
      start(p)
      say(null)
      setFresh(null)
      tell(n && had.size ? `${plural(n, 'new lap')}` : 'Up to date')
      toTop()
      focus.current = null
      again()
      if (inside) requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('.soc-card')?.focus({ preventScroll: true }))
    } catch (e) {
      if (live.current) { say(lineOf(e)); tell(lineOf(e)) }
    } finally {
      busy.current = false
      pull.current?.style.removeProperty('transform')
    }
  }
  props.handle.refresh = () => void refresh()
  props.handle.watch = () => keepWatching({ items: [...k.items], next: k.next, done: k.done, load: props.load, home: location.hash || '#/' })

  useEffect(() => {
    // The key on its way up: on its way down it is the analysis app's, and stopped (nav.ts).
    const key = (e: KeyboardEvent) => {
      if (e.key === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target as Element).matches?.('input, select, textarea')) props.handle.refresh?.()
    }
    let from: [number, number] | null = null, by = 0
    const down = (e: TouchEvent) => { const t = e.touches[0]!; from = scrollY <= 0 && e.touches.length === 1 ? [t.clientX, t.clientY] : null; by = 0 }
    const move = (e: TouchEvent) => {
      if (!from || !pull.current) return
      const t = e.touches[0]!, dy = t.clientY - from[1]
      if (scrollY > 0 || Math.abs(t.clientX - from[0]) > Math.max(12, dy)) { from = null; by = 0 } else by = dy
      pull.current.textContent = by > PULL ? 'Release to refresh' : 'Pull to refresh'
      if (by > 12) pull.current.style.transform = `translate(-50%, ${Math.min(24, by / 3 - 40)}px)`
      else pull.current.style.removeProperty('transform')
    }
    const up = () => {
      if (from && by > PULL) props.handle.refresh?.()
      else pull.current?.style.removeProperty('transform')
      from = null
    }
    addEventListener('keyup', key)
    addEventListener('touchstart', down, { passive: true })
    addEventListener('touchmove', move, { passive: true })
    addEventListener('touchend', up)
    addEventListener('touchcancel', up)
    return () => {
      removeEventListener('keyup', key)
      removeEventListener('touchstart', down)
      removeEventListener('touchmove', move)
      removeEventListener('touchend', up)
      removeEventListener('touchcancel', up)
    }
  }, [])

  // ---- the page ---------------------------------------------------------------------------------

  const wants = (on: boolean) => {
    try { on ? localStorage.removeItem(OFF) : localStorage.setItem(OFF, 'off') } catch { /* for as long as the page is open */ }
    pick()
    again()
  }
  const key = (e: KeyboardEvent) => {
    const by = e.key === 'PageDown' ? 1 : e.key === 'PageUp' ? -1 : 0, i = placeOf(focus.current)
    if (!by || i < 0) return
    if (k.items[i + by]) step(i + by)
    else if (by > 0 && !k.done) onwards.current = true   // the next is on its way: gone to once it is there
    else return
    e.preventDefault()
  }

  if (k.done && !k.items.length) return <><div class="soc-pull" ref={pull} aria-hidden="true" /><div class="soc-empty">{props.empty}</div></>
  const n = k.items.length, [a, b] = range.current, f = placeOf(focus.current)
  const places = Array.from({ length: Math.max(0, Math.min(b, n) - a) }, (_, i) => a + i)
  if (f >= 0) for (const i of [f - 1, f, f + 1]) if (i >= 0 && i < n && (i < a || i >= b)) places.push(i)
  places.sort((x, y) => x - y)
  const off = unwanted() && !denied(), size = k.done ? n : -1
  const cards = new Map<string, { of: unknown[]; card: VNode }>()
  for (const i of places) {
    const p = k.items[i]!, may: Previewing = p.media?.state === 'ready' && p.media.video && !bad.current.has(p.id) ? (preview === p.id ? 'on' : off ? 'off' : null) : null
    // The same card again is not gone through: a scroll makes the one that comes, and nothing else.
    const of = [p, i, size, may], was = made.current.get(p.id)
    cards.set(p.id, was && was.of.every((v, j) => v === of[j]) ? was
      : { of, card: <LapCard post={p} i={i} n={size} preview={may} onPreview={wants} onFail={() => { bad.current.add(p.id); pick() }} /> })
  }
  made.current = cards
  return (
    <>
      <div class="soc-pull" ref={pull} aria-hidden="true" />
      <p class="soc-sr" role="status">{told}</p>
      {fresh ? <div class="soc-fresh"><button type="button" onClick={takeFresh}>{fresh.news.length === fresh.page.items.length && fresh.page.next ? `${fresh.news.length}+ new laps` : plural(fresh.news.length, 'new lap')}</button></div> : null}
      {error && !n ? <p class="soc-failed" role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>Try again</button></p> : null}
      {n ? (
        <div class="soc-list" ref={list} role="feed" aria-busy={false} aria-label="Laps" style={{ height: `${tops[n]! - GAP}px` }} onKeyDown={key}
          onClickCapture={(e) => {
            const a = (e.target as Element).closest('a')
            if (!a) return
            k.left = a.closest<HTMLElement>('.soc-slot')?.dataset.id ?? null
            if (a.classList.contains('soc-watch')) props.handle.watch!()
          }}
          onFocusCapture={(e) => { const id = (e.target as Element).closest<HTMLElement>('.soc-slot')?.dataset.id ?? null; if (id !== focus.current) { focus.current = id; onwards.current = false; again() } }}
          onBlurCapture={(e) => { if (document.hasFocus() && !list.current?.contains(e.relatedTarget as Node | null)) focus.current = null }}>
          {places.map((i) => {
            const p = k.items[i]!
            return <div key={`${k.gen}:${p.id}`} class="soc-slot" data-id={p.id} style={{ top: `${tops[i]}px` }}>{cards.get(p.id)!.card}</div>
          })}
        </div>
      ) : error ? null : <div class="soc-list" aria-busy="true" aria-label="Loading laps"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>}
      {!n ? null : k.done ? <div class="soc-end">{props.end}</div> : (
        <div class="soc-more" key={`more${rows.current}`}>
          {error ? <span class="soc-err" role="alert">{error}</span> : null}
          <button type="button" onClick={() => { pressed.current = true; void load() }}>Load more</button>
        </div>
      )}
    </>
  )
}
