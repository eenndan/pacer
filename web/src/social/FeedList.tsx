// Home as a list of any length (WEB-114): laps, and among them what is no lap (WEB-213). Only the cards near the window are in the page, each at its own place
// in a box as tall as all of them; a card's height is taken from the page, never assumed for long. `kept` outlives the
// list, so Back finds the same cards at the same places in its first frame. The ARIA feed pattern: articles in reading
// order that say which they are, Page Down and Page Up from one to the next.

import type { ComponentChildren, FunctionComponent, VNode } from 'preact'
import type { Ref } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import type { Beside, BesideCard } from '../community/cards/home'
import { Icon } from '../kit/Icon'
import { Avatar } from '../kit/Avatar'
import { CardSkeleton, LapCard } from './Card'
import type { FeedPage, LapPost } from './contracts'
import { onGone, standing, type Where } from './gone'
import { keepWatching, restood, without, type Kept } from './kept'
import { lineOf, onMore, plural } from './ui'
import { newSince, sinceLast } from './visit'
import type { Who } from './who'

/** Between two cards, and how far past the window's edges cards are kept, px. */
const GAP = matchMedia('(max-width: 767px)').matches ? 20 : 32, OVER = 700
/** Cards out of the window stay until it has rested so long, ms, or there are more of them than this on a side; and of those next to it so many stay after that: one that came late in a
 *  quick scroll is not taken from under a reader that has just found it. */
const REST = 250, EXTRA = 5, NEXT = 2
const PULL = 72, ASK_EVERY = 60_000

type Row = { id: string; post: LapPost; item?: undefined } | { id: string; item: Beside; post?: undefined }
/** The laps, with what is no lap among them: an analysis or a duel by its time, a row of another kind after the fourth lap and then every
 *  fourth, and what has a row of its own (cards/fixed.tsx) there. The first is always a lap, so nothing that comes later moves it. */
export function rowsOf(k: Pick<Kept, 'items' | 'beside' | 'done'>): Row[] {
  const out: Row[] = [], o = k.beside?.others ?? [], own = (k.beside?.between ?? []).filter((x) => x.kind === 'own'), b = (k.beside?.between ?? []).filter((x) => x.kind !== 'own')
  let i = 0, j = 0
  k.items.forEach((post, n) => {
    while (n && o[i] && (o[i] as { at: number }).at > post.createdAt) { out.push({ id: o[i]!.id, item: o[i]! }); i++ }
    out.push({ id: post.id, post })
    if (n % 4 === 3 && b[j]) { out.push({ id: b[j]!.id, item: b[j]! }); j++ }
  })
  if (k.done && k.items.length) for (; o[i]; i++) out.push({ id: o[i]!.id, item: o[i]! })
  if (out.length) for (const x of own) out.splice(x.row, 0, { id: x.id, item: x })
  return out
}

/** Which rows a line stands over (WEB-331): the first that is new since the last visit, and the first after all of those. */
function linesOf(rows: readonly Row[], since: number | null | undefined, waits: boolean): Record<number, string> {
  if (!since) return {}
  const fresh = rows.map((r) => !r.post?.mine && (r.post?.createdAt ?? (r.item as { at?: number }).at ?? 0) > since), a = fresh.indexOf(true), last = fresh.lastIndexOf(true) + 1
  let b = last
  while (rows[b]?.item?.kind === 'own') b++   // not over the day's puzzle: that is still to do
  return { ...(a < 0 ? {} : { [a]: newSince(since) }), ...(b || !waits ? { [b]: "You're all caught up" } : {}) }
}

/** What Home's header asks of the list. */
export interface FeedHandle { refresh?: () => void; /** Hands these laps to the Watch page (WEB-118), before its link is followed. */ watch?: () => void }

/** A card not measured yet is thought as tall as the last one of its kind (WEB-228): an analysis and a lap differ by some 300 px. */
const tall = new Map<string, number>(), kindOf = (r: Row): string => (r.item ? r.item.kind : r.post.session ? 'session' : 'lap')
/** The top of each card in the list; the last is where the next one would be. */
function placesOf(k: Kept, rows: readonly Row[]): number[] {
  const out = [0]
  for (const p of rows) out.push(out[out.length - 1]! + (k.h.get(p.id) ?? tall.get(kindOf(p)) ?? k.est) + GAP)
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

export function FeedList(props: { kept: Kept; where: Where; load: (cursor: string | null) => Promise<FeedPage>; handle: FeedHandle; newest: boolean; /** Of everything, so that new and seen can be told apart. */ whole: boolean; who: Who | null; /** What is no lap, asked for once the first laps are there. */ besides?: (until: number) => Promise<Kept['beside']>; onRefresh: () => void; empty: ComponentChildren; end: ComponentChildren }) {
  const k = props.kept
  const [, draw] = useState(0)
  const again = () => draw((n) => n + 1)
  const [error, say] = useState<string | null>(null)
  const [told, tell] = useState('')
  const [fresh, setFresh] = useState<{ page: FeedPage; news: LapPost[] } | null>(null)
  const list = useRef<HTMLDivElement>(null), pull = useRef<HTMLDivElement>(null)
  const busy = useRef(false), live = useRef(true), failed = useRef(false)
  /** The cards in the page, [a, b); the one with the focus, kept there with its neighbours wherever the window goes. */
  const range = useRef<[number, number]>([0, 0]), focus = useRef<string | null>(null)
  /** A card to be put back at this height of the window once the list has been measured anew. */
  const hold = useRef<{ id: string; y: number } | null>(null)
  const END = '', atEnd = () => ({ id: END, y: list.current!.getBoundingClientRect().top + now.current.tops.at(-1)! })
  const rows = useRef(0), pressed = useRef(false)
  const made = useRef(new Map<string, { of: unknown[]; card: VNode }>())

  /** The rows are made anew only when what they are made of is another. */
  const made_ = useRef<{ of: unknown[]; rows: Row[] }>({ of: [], rows: [] }), of_ = [k.items, k.beside, k.done]
  if (!of_.every((v, i) => v === made_.current.of[i])) made_.current = { of: of_, rows: rowsOf(k) }
  const all = made_.current.rows, tops = placesOf(k, all)
  /** The latest places and their cards, for what runs between two renders. */
  const now = useRef({ tops, items: all, again })
  now.current = { tops, items: all, again }

  /** Put back at its place, the list begins with the cards in sight; those past the window's edges come a moment later (WEB-135). */
  const over = useRef(k.items.length && k.y ? 0 : OVER)
  const windowOf = (top: number): [number, number] => {
    const t = now.current.tops, n = now.current.items.length
    return n ? [cardAt(t, -top - over.current), Math.min(n, cardAt(t, innerHeight + over.current - top) + 1)] : [0, 0]
  }
  if (!list.current) {
    range.current = windowOf(k.top - k.y)   // before the page is there to be asked
    // The card to have the focus again may be out of sight: it is in the page all the same.
    const left = k.left === null ? -1 : all.findIndex((p) => p.id === k.left)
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
      if (!n) k.since = sinceLast()
      // The row under the list is another one from here, not the same one pushed down; but for the button with the focus.
      if (!document.activeElement?.closest('.soc-more')) rows.current++
      again()
      void ask2()
    } catch (e) {
      failed.current = true
      if (live.current) say(lineOf(e))
    } finally {
      busy.current = pressed.current = false
    }
  }

  /** What is no lap, and its cards. What stands above the window's top may grow by it: the card in sight stays (settle). */
  const [Card, draws] = useState<FunctionComponent<Parameters<typeof BesideCard>[0]> | null>(null)
  const asking = useRef(false)
  const ask2 = async () => {
    if (asking.current || !props.besides) return
    const tail = () => (k.done ? -Infinity : k.items.at(-1)?.createdAt ?? Infinity), until = tail(), was = k.beside
    let gone = false
    asking.current = true
    try {
      const [m, b] = await Promise.all([import('../community/cards/home'), was ? was.more?.(until).then((others) => (others ? { ...was, others } : was)) ?? was : props.besides(until)])
      gone = k.beside !== was   // a lap went meanwhile (`without`)
      if (!live.current || gone || (Card && b === was)) return
      const el = list.current, t = now.current.tops, top = el?.getBoundingClientRect().top ?? 52, i = cardAt(t, 52 - top)
      if (b !== was && top < 52 && now.current.items[i]) hold.current = { id: now.current.items[i].id, y: top + t[i]! }
      k.beside = b
      draws(() => m.BesideCard)
      again()
    } catch (e) { console.error(e) } finally { asking.current = false; if (live.current && (gone || tail() < until)) void ask2() }
  }

  // ---- where the list is in the window ----------------------------------------------------------

  const placeOf = (id: string | null) => (id === null ? -1 : id === END ? now.current.items.length : now.current.items.findIndex((p) => p.id === id))
  const widen = () => { over.current = OVER; look() }
  /** The cards to be in the page now. A card is some 100 ms of a slow phone's thread, and one that goes half of that (SRV-96): so what is in sight comes at once, what is only near it one a frame,
   *  and what is left behind goes when the scroll rests. */
  const pace = useRef({ frame: 0, rest: 0 as ReturnType<typeof setTimeout> | 0, tidy: false })
  const nextRange = (top: number): [number, number] => {
    const [a, b] = windowOf(top), [p, q] = range.current, s = pace.current, t = now.current.tops, n = now.current.items.length
    if (!n || a >= q || b <= p) return [a, b]   // somewhere else altogether
    let lo = Math.min(a, p), hi = Math.min(n, Math.max(b, q))
    if (a < p || b > q) {
      const from = cardAt(t, -top), to = Math.min(n, cardAt(t, innerHeight - top) + 1)
      // One more a frame, below first: that is where most go.
      const more = s.frame ? 0 : 1
      hi = b > q ? Math.max(to, Math.min(b, q + more)) : q
      lo = a < p ? Math.min(from, b > q ? p : p - more) : p
      if ((hi < b || lo > a) && !s.frame) s.frame = requestAnimationFrame(() => { s.frame = 0; look() })
    }
    if (a > lo || b < hi) {
      if (s.tidy) { lo = Math.max(lo, a - NEXT); hi = Math.min(hi, b + NEXT) } else {
        lo = Math.max(lo, a - EXTRA); hi = Math.min(hi, b + EXTRA)
        clearTimeout(s.rest)
        if (a - lo > NEXT || hi - b > NEXT) s.rest = setTimeout(() => { s.tidy = true; look(); s.tidy = false }, REST)
      }
    }
    return [lo, hi]
  }
  const look = () => {
    const el = list.current
    if (!el || !live.current || !/social|home/.test(document.body.className)) return
    const top = el.getBoundingClientRect().top
    k.y = scrollY
    k.top = top + scrollY
    const [a, b] = nextRange(top)
    if (a !== range.current[0] || b !== range.current[1]) { range.current = [a, b]; again() }
    // Two pages of the window ahead; a page that failed is asked for by its button, and so is each while that has the focus.
    if (!failed.current && !onMore() && top + now.current.tops.at(-1)! < 2.5 * innerHeight + OVER) void load()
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
      if (!hold.current && top < 52 && now.current.items[i]) hold.current = { id: now.current.items[i].id, y: top + t[i]! }
    }
    if (k.w && k.w !== w) { keep(); k.h.clear(); tall.clear() }
    k.w = w
    for (const s of el.querySelectorAll<HTMLElement>('.soc-slot')) {
      const id = s.dataset.id!, h = s.getBoundingClientRect().height
      if (h && k.h.get(id) !== h) {
        const row = now.current.items.find((r) => r.id === id), kind = row && kindOf(row)
        if (Math.abs((k.h.get(id) ?? (kind ? tall.get(kind) : undefined) ?? k.est) - h) > 0.01) keep()
        if (kind) tall.set(kind, h)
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
    if (onwards.current && next > 0 && now.current.items[next]) { onwards.current = false; step(next) }
  }

  const onwards = useRef(false)
  /** The focus to a card, and the card to the top of the window. */
  const step = (i: number) => {
    const el = list.current!
    el.querySelector<HTMLElement>(`[data-id="${CSS.escape(now.current.items[i]!.id)}"] .fd-card`)?.focus({ preventScroll: true })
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
      if (k.left) list.current.querySelector<HTMLElement>(`[data-id="${CSS.escape(k.left)}"] .k-media-hit, [data-id="${CSS.escape(k.left)}"] .fd-card`)?.focus({ preventScroll: true })
    }
    settle()
  })

  useEffect(() => {
    live.current = true
    const wider = over.current ? 0 : setTimeout(widen, 150)
    if (!k.items.length) void load()
    else void ask2()
    k.left = null
    addEventListener('scroll', look, { passive: true })
    addEventListener('resize', settle)
    const turned = () => { if (!document.hidden) void ask() }
    document.addEventListener('visibilitychange', turned)
    const every = setInterval(() => void ask(), ASK_EVERY)
    return () => {
      live.current = false
      clearTimeout(wider)
      clearTimeout(pace.current.rest)
      cancelAnimationFrame(pace.current.frame)
      clearInterval(every)
      removeEventListener('scroll', look)
      removeEventListener('resize', settle)
      document.removeEventListener('visibilitychange', turned)
    }
  }, [])

  // Each card too, not the list alone: one that grew after it was measured (its text came late) lay over the next until something else was drawn, a press
  // on that next one, say, which then went from under the finger (SRV-77).
  const some = k.items.length > 0, sized = useRef<{ on: ResizeObserver; of: WeakSet<Element> } | null>(null)
  const watch = () => { const w = sized.current, l = list.current; if (w && l) for (const e of [l, ...l.querySelectorAll('.soc-slot')]) if (!w.of.has(e)) { w.of.add(e); w.on.observe(e) } }
  useEffect(() => {
    if (!some) return
    const on = new ResizeObserver(settle)
    sized.current = { on, of: new WeakSet() }
    watch()
    return () => { on.disconnect(); sized.current = null }
  }, [some])
  useLayoutEffect(watch)

  // ---- what is new ------------------------------------------------------------------------------

  /** Asks for the first page without showing it: laps shared since wait behind a button, nothing moves. */
  const ask = async () => {
    if (!props.newest || busy.current || document.hidden || !k.items.length) return
    k.since = sinceLast()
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
    const at = cardAt(t, 52 - top), i = items.findIndex((p, j) => j >= at && p.post && k.items.includes(p.post))
    if (top < 52 && i >= 0) hold.current = { id: items[i]!.id, y: top + t[i]! }
    again()
    if (!k.items.length) void load()
    else { void ask2(); void restood(k).then((is) => { if (is && live.current) again() }) }
  }), [])
  const toTop = () => {
    const top = list.current?.getBoundingClientRect().top ?? 0
    if (top < 52) scrollBy(0, top - 52 - GAP)
  }
  const start = (p: FeedPage) => Object.assign(k, { items: p.items, next: p.next, done: p.next === null, gen: k.gen + 1, beside: null, since: sinceLast() })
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
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('.fd-card')?.focus({ preventScroll: true }))
  }
  /** The kart on its ring: how far it is pulled, 0 to 1, or going round while the laps are asked for. */
  const pulled = (f: number, going = false) => {
    const p = pull.current
    if (!p) return
    p.classList.toggle('going', going)
    p.classList.toggle('on', f > 0)
    p.style.setProperty('--f', String(Math.min(1, f)))
  }
  const refresh = async () => {
    if (busy.current) return
    busy.current = true
    failed.current = false
    tell('')
    pulled(1, true)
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
      void ask2()
      if (inside) requestAnimationFrame(() => list.current?.querySelector<HTMLElement>('.fd-card')?.focus({ preventScroll: true }))
    } catch (e) {
      if (live.current) { say(lineOf(e)); tell(lineOf(e)) }
    } finally {
      busy.current = false
      setTimeout(() => pulled(0), 250)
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
    const down = (e: TouchEvent) => { const t = e.touches[0]!; from = scrollY <= 0 && e.touches.length === 1 && !document.querySelector('dialog[open]') ? [t.clientX, t.clientY] : null; by = 0 }
    const move = (e: TouchEvent) => {
      if (!from || !pull.current) return
      const t = e.touches[0]!, dy = t.clientY - from[1]
      if (scrollY > 0 || Math.abs(t.clientX - from[0]) > Math.max(12, dy)) { from = null; by = 0 } else by = dy
      pulled(by > 12 ? by / 2 / PULL : 0)
    }
    const up = () => {
      if (from && by / 2 > PULL) props.handle.refresh?.()
      else if (from) pulled(0)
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

  const key = (e: KeyboardEvent) => {
    const by = e.key === 'PageDown' ? 1 : e.key === 'PageUp' ? -1 : 0, i = placeOf(focus.current)
    if (!by || i < 0) return
    if (all[i + by]) step(i + by)
    else if (by > 0 && !k.done) onwards.current = true   // the next is on its way: gone to once it is there
    else return
    e.preventDefault()
  }

  if (k.done && !k.items.length) return <><Pull at={pull} />{props.empty}</>
  const n = all.length, [a, b] = range.current, f = placeOf(focus.current)
  const places = Array.from({ length: Math.max(0, Math.min(b, n) - a) }, (_, i) => a + i)
  if (f >= 0) for (const i of [f - 1, f, f + 1]) if (i >= 0 && i < n && (i < a || i >= b)) places.push(i)
  places.sort((x, y) => x - y)
  const lines = props.whole ? linesOf(all, k.since, !!fresh) : {}
  const size = k.done ? n : -1
  {   // a block: the observers made at the first drawing would keep its cards otherwise
    const cards = new Map<string, { of: unknown[]; card: VNode }>()
    for (const i of places) {
      const p = all[i]!
      // The same card again is not gone through: a scroll makes the one that comes, and nothing else.
      const of = [p.post ?? p.item, i, size, props.who, Card], was = made.current.get(p.id), leave = leaving(k, p.id)
      cards.set(p.id, was && was.of.every((v, j) => v === of[j]) ? was
        : { of, card: p.post ? <LapCard post={p.post} i={i} n={size} who={props.who} leave={leave} /> : Card ? <Card item={p.item} i={i} n={size} who={props.who} leave={leave} drop={dropping(k, p.id, now)} /> : <CardSkeleton /> })
    }
    made.current = cards
  }
  return (
    <>
      <Pull at={pull} />
      <p class="soc-sr" role="status">{told}</p>
      {fresh ? <div class="fd-fresh"><button type="button" onClick={takeFresh}><Icon name="caret-up" size={16} /><span class="fd-two">{[...new Map(fresh.news.map((p) => [p.author.id, p.author])).values()].slice(0, 3).map((u) => <Avatar key={u.id} user={u} size={24} />)}</span>{fresh.news.length === fresh.page.items.length && fresh.page.next ? `${fresh.news.length}+ new laps` : plural(fresh.news.length, 'new lap')}</button></div> : null}
      {error && !n ? <p class="soc-failed" role="alert"><span>{error}</span><button type="button" onClick={() => void load()}>Try again</button></p> : null}
      {n ? (
        <div class="soc-list" ref={list} role="feed" aria-busy={false} aria-label="Laps" style={{ height: `${tops[n]! - GAP}px` }} onKeyDown={key}
          onClickCapture={(e) => { if ((e.target as Element).closest('a')) k.left = (e.target as Element).closest<HTMLElement>('.soc-slot')?.dataset.id ?? null }}
          onFocusCapture={(e) => { const id = (e.target as Element).closest<HTMLElement>('.soc-slot')?.dataset.id ?? null; if (id !== focus.current) { focus.current = id; onwards.current = false; again() } }}
          onBlurCapture={(e) => { if (document.hasFocus() && !list.current?.contains(e.relatedTarget as Node | null)) focus.current = null }}>
          {places.map((i) => {
            const p = all[i]!
            return <div key={`${k.gen}:${p.id}`} class="soc-slot" data-id={p.id} style={{ top: `${tops[i]}px` }}>{lines[i] ? <p class="fd-line">{lines[i]}</p> : null}{made.current.get(p.id)!.card}</div>
          })}
        </div>
      ) : error ? null : <div class="soc-list" aria-busy="true" aria-label="Loading laps"><CardSkeleton /><CardSkeleton /></div>}
      {!n ? null : k.done ? <div class="soc-end">{props.end}</div> : (
        <div class="soc-more fd-more" key={`more${rows.current}`}>
          {error ? <span class="soc-err" role="alert">{error}</span> : null}
          <button type="button" onClick={() => { pressed.current = true; void load() }}>Load more</button>
        </div>
      )}
    </>
  )
}

/** Made out here: a card is kept from one drawing to the next, and a function made in there kept every drawing before it, cards and all (WEB-228). */
const leaving = (k: { left: string | null }, id: string) => () => { k.left = id }
/** A row of its own is waved away. */
const dropping = (k: Kept, id: string, now: { current: { again: () => void } }) => () => { if (k.beside) k.beside = { ...k.beside, between: k.beside.between.filter((x) => x.id !== id) }; now.current.again() }

/** A kart on a ring, pulled down from the top of the page. */
const Pull = (props: { at: Ref<HTMLDivElement> }) => <div class="fd-pull" ref={props.at} aria-hidden="true"><svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="11" /></svg><i /></div>
