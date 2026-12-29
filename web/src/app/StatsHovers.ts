// WEB-76: the Stats page's hovers — one delegated controller over the panel, one floating tooltip.
//
// Why not the native `title`: it keeps multi-line text, but it never shows for a keyboard focus or a
// tap, and the desktop's tooltips are reached by both (a focused widget, a long-press). So: an
// element carries `data-hover="<key>"` (and is focusable where the desktop's is reachable); the
// tooltip shows after the platform's usual hover delay for a mouse, at once on keyboard focus, and
// on a tap (a second tap or a tap elsewhere hides it). It is `position: fixed` with
// `pointer-events: none`, so it never moves the layout and never takes a click: a row under it still
// selects its lap. Nothing runs on a tab open: Stats.tsx listens for the first hover, focus or tap on
// a `data-hover` element and only then imports this module (with the prose, analysis/statsHovers.ts,
// one lazy chunk: StatsHovers.js), which takes over and replays that first event.

import type { Session } from '../contracts'
import { trustHover } from '../analysis/statsHovers'
import { resting } from './panels'

// WEB-77: the tiles' and charts' prose is a second lazy chunk (StatsHoverTiles.js), fetched the
// first time one of them is hovered, so the first table hover costs no more than WEB-76's.
type Tiles = typeof import('../analysis/statsHoverTiles')
let tiles: Tiles | null = null
let tilesP: Promise<void> | null = null
const TILE_KEY = /^(tile:|bandNote:|bands$|gg$|driving$)/

// WEB-79: the per-cell hovers are a third lazy chunk (statsHoverCells.js), fetched on the first
// cell hover. A cell carries nothing: the table's box (its data-hover key, one of CELL_TABLES) is the
// one delegated target, and the cell under the pointer is addressed by its row and cell index when
// its hover is asked for — the text built then, for that cell alone.
type Cells = typeof import('../analysis/statsHoverCells')
let cells: Cells | null = null
let cellsP: Promise<void> | null = null
const CELL_TABLES = new Set(['perlap', 'bylap', 'stints', 'ideal', 'momentsTable'])
// WEB-80: the remaining tables' builders are a fourth lazy chunk (statsHoverMore.js), fetched on the
// first hover of one of ITS tables' cells, so neither chunk pays for the other's tables.
type More = typeof import('../analysis/statsHoverMore')
let more: More | null = null
let moreP: Promise<void> | null = null
/** The desktop's columns by their number there: "Slowest" is one more here, and what they say is of every lap, so with one left out they say nothing (SRV-103). */
const column = (cell: HTMLTableCellElement): number => {
  const t = cell.closest('table.corners.wide, table.corners.less'), i = cell.cellIndex
  return !t || !i ? i : t.matches('.less') ? -1 : !t.matches('.wide') || i < 2 ? i : i === 2 ? -1 : i - 1
}
const MORE_TABLES = new Set(['sectors', 'splits', 'corners', 'braking', 'straights', 'quickest'])

/** The body cell of a cell-hover table that `e` is over, or null. */
function cellAt(t: EventTarget | null): HTMLTableCellElement | null {
  const cell = (t as Element | null)?.closest?.('td, th') as HTMLTableCellElement | null
  const box = cell?.closest('[data-hover]') as HTMLElement | null
  return cell && box && (CELL_TABLES.has(box.dataset.hover!) || MORE_TABLES.has(box.dataset.hover!)) && cell.parentElement?.parentElement?.tagName === 'TBODY' ? cell : null
}

/** A cell's own text (null: none; undefined: the chunk is on its way). */
function cellText(cell: HTMLTableCellElement, s: Session): string | null | undefined {
  const key = (cell.closest('[data-hover]') as HTMLElement).dataset.hover!
  const m = MORE_TABLES.has(key) ? more : cells
  if (!m) return undefined
  return m.cellHover(key, (cell.parentElement as HTMLTableRowElement).sectionRowIndex, column(cell), s)
}

/** A hover key's text off the page's current session (null: no hover there; undefined: its chunk
 *  is still on its way). */
function hoverText(key: string, s: Session): string | null | undefined {
  if (TILE_KEY.test(key)) return !tiles ? undefined : key.startsWith('tile:') ? tiles.tileHover(key.slice(5), s) : tiles.chartHover(key, s)
  if (key === 'momentsHead') return cells ? cells.momentsHead(s) : undefined
  if (key === 'trust') return s.stats?.trustTip?.length ? trustHover(s.stats.trustTip) : null
  // SRV-100: a whole table's paper (TABLE_TIP: how it was measured, on whose recording) lay over the table as soon as a mouse rested there, a third of the window. What it says of the figures
  // stands behind the "i" in two sentences; the paper is the desktop's.
  return null
}

const DELAY_MS = 500          // a mouse rests this long first (Chrome's native title waits ~0.5-1 s)
const TIP_ID = 'stats-hover'

/** Wire the hovers under `root`, reading the page's current session through `session`, and handle
 *  `first`, the event that asked for them. Returns the teardown. */
export function attachHovers(root: HTMLElement, session: () => Session, first: Event): () => void {
  let tip: HTMLDivElement | null = null, on: HTMLElement | null = null, timer = 0, want: HTMLElement | null = null
  // WEB-81: where the last press landed, until a key is pressed — a press on a cell focuses its
  // table's box, and that focus is the pointer's, not the keyboard's (it replaced the cell's own words)
  let downIn: Node | null = null
  const hide = () => {
    clearTimeout(timer)
    want = null
    if (on) {
      const ids = (on.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x && x !== TIP_ID)
      if (ids.length) on.setAttribute('aria-describedby', ids.join(' ')); else on.removeAttribute('aria-describedby')
    }
    on = null
    if (tip) tip.hidden = true
  }
  // A cell's text, else (`fallback`: a mouse or a tap, not a focus) its table's explanation.
  const textOf = (el: HTMLElement, fallback: boolean): string | null | undefined => {
    if (el.dataset.hover) return hoverText(el.dataset.hover, session())
    const own = cellText(el as HTMLTableCellElement, session())
    if (own !== null || !fallback) return own
    return hoverText((el.closest('[data-hover]') as HTMLElement).dataset.hover!, session())
  }
  const show = (el: HTMLElement, fallback = true) => {
    if (!el.isConnected) return
    const words = textOf(el, fallback)
    if (words === undefined) {
      hide()
      want = el
      const load = el.dataset.hover && el.dataset.hover !== 'momentsHead' ? (tilesP ??= import('../analysis/statsHoverTiles').then((m) => { tiles = m }))
        : MORE_TABLES.has((el.closest('[data-hover]') as HTMLElement).dataset.hover!) ? (moreP ??= import('../analysis/statsHoverMore').then((m) => { more = m }))
        : (cellsP ??= import('../analysis/statsHoverCells').then((m) => { cells = m }))
      void load.then(() => { if (want === el) show(el, fallback) })
      return
    }
    if (!words) return hide()
    if (!tip) {
      tip = document.createElement('div')
      tip.id = TIP_ID; tip.className = 'stats-hover'; tip.setAttribute('role', 'tooltip')
      // Styled here, not in app.css: that sheet is on the critical path, this is not.
      tip.style.cssText = 'position:fixed;z-index:50;pointer-events:none;white-space:pre-line;max-width:min(36rem,92vw);' +
        'padding:var(--s2) var(--s3);background:var(--raise);color:var(--fg);border:1px solid var(--line-2);' +
        'border-radius:var(--r1);font-size:var(--t-xs);line-height:1.45;box-shadow:0 4px 16px #0006'
      document.body.appendChild(tip)
    }
    tip.textContent = words
    tip.hidden = false
    on = el
    const ids = (el.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean)
    if (!ids.includes(TIP_ID)) el.setAttribute('aria-describedby', [...ids, TIP_ID].join(' '))
    // Below the element, else above it; clamped inside the viewport. WEB-81: a tip taller than the
    // viewport (DATA TRUST's card at 360 px is ~1.8 screens) is pinned to the page instead, from the
    // viewport's top, so scrolling the page reads the rest; fixed, its end was off-screen for good.
    tip.style.position = 'fixed'
    // At a desk beside the table, over the map: under its row it lay on the ones that are pressed next (SRV-103).
    const side = el.closest('.stats-scroll') ? el.closest('.pane-side')?.getBoundingClientRect().left ?? 0 : 0
    tip.style.maxWidth = side > 640 ? '300px' : 'min(36rem,92vw)'
    if (side > 640) {
      tip.style.left = `${side - tip.offsetWidth - 8}px`
      return void (tip.style.top = `${Math.max(4, Math.min(el.getBoundingClientRect().top, innerHeight - tip.offsetHeight - 4))}px`)
    }
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight
    const tall = h + 8 > vh
    const top = tall ? 4 : r.bottom + 6 + h <= vh ? r.bottom + 6 : Math.max(4, r.top - 6 - h)
    if (tall) tip.style.position = 'absolute'
    tip.style.left = `${Math.max(4, Math.min(r.left, vw - w - 4)) + (tall ? window.scrollX : 0)}px`
    tip.style.top = `${top + (tall ? window.scrollY : 0)}px`
  }
  const target = (e: Event) => cellAt(e.target) ?? (e.target as Element | null)?.closest?.('[data-hover]') as HTMLElement | null
  const over = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || resting(e)) return
    const el = target(e)
    if (el === on) return
    // WEB-89: the pointer over nothing leaves a focus's tooltip up, as out() does. A focus scrolls its
    // box into view, and the page moving under a resting pointer fires a pointerover that hid the
    // tooltip the focus had just shown.
    if (!el && on?.contains(document.activeElement)) return
    // Across a table's plain cells its explanation stays up rather than blinking per cell.
    if (el && on && tip && !tip.hidden && !el.dataset.hover && textOf(el, true) === tip.textContent) {
      on.removeAttribute('aria-describedby'); on = el; el.setAttribute('aria-describedby', TIP_ID)
      return
    }
    hide()
    if (el) timer = window.setTimeout(() => show(el), DELAY_MS)
  }
  const out = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    const el = target(e)
    const to = cellAt(e.relatedTarget)
    if (to && to.closest('[data-hover]') === el?.closest('[data-hover]')) return   // over() decides
    if (el && !el.contains(e.relatedTarget as Node | null) && document.activeElement !== el) hide()
  }
  // Keyboard: an element with its own key, or a row's lap button showing its cell's own hover (the
  // ⚠ reason); never a table's explanation per button, and no cell gets a tab stop (WEB-79.k).
  const focus = (e: FocusEvent) => {
    const el = target(e)
    if (el && downIn && el.contains(downIn)) return
    if (el && el === e.target) show(el)
    else if (el && !el.dataset.hover && (e.target as Element).matches('.stats-go')) show(el, false)
  }
  const blur = (e: FocusEvent) => { if (target(e) === on) hide() }
  const tap = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return
    const el = target(e)
    if (el && el !== on) show(el); else hide()
  }
  const away = (e: PointerEvent) => {
    downIn = e.target as Node | null
    if (on && !root.contains(e.target as Node)) hide()
  }
  // On the document, not the panel: a mouse rest leaves the focus wherever it was (the lap table,
  // the page), and Escape must still dismiss what the pointer opened (WEB-81).
  const key = (e: KeyboardEvent) => { downIn = null; if (e.key === 'Escape' && on) hide() }
  const on_: [string, (e: never) => void][] = [['pointerover', over], ['pointerout', out], ['focusin', focus],
    ['focusout', blur], ['pointerup', tap]]
  for (const [t, f] of on_) root.addEventListener(t, f as EventListener)
  document.addEventListener('pointerdown', away, true)
  document.addEventListener('keydown', key, true)
  on_.find(([t]) => t === first.type)?.[1](first as never)
  return () => {
    hide()
    for (const [t, f] of on_) root.removeEventListener(t, f as EventListener)
    document.removeEventListener('pointerdown', away, true)
    document.removeEventListener('keydown', key, true)
    tip?.remove()
  }
}
