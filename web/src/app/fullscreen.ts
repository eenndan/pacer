// WEB-155: the video on the whole screen, with the desktop's live readout and g dial over it (studio/app.py
// _toggle_fullscreen, player_pane.LiveReadout, gmeter_overlay.paint_dial) — a lazy chunk, fetched with the passes' when the
// page is idle after the first frame. Values and words: analysis/readout.ts.
//
//   * F, the ⤢ button at the end of the player bar, or a double-click on the picture fills the screen and gives it back;
//     Esc gives it back too, before it ends a pass (app.escape's order). I takes the readout off and on, G the dial: both are on the
//     windowed video too (WEB-209), with buttons in the player bar.
//   * WEB-171: "vs ideal" in the readout changes its gap from the ideal lap to the best one and back (CentralView's
//     ideal_readout_btn); with a lap of another recording for a reference, to that lap.
//   * The whole video slot goes, so the bar, the pass controls and compare's second pane stay in reach. In a compare the
//     gap between the two videos speaks and the readout and dial step aside.
//   * Where the browser has no full screen for a page's part (iPhone), or refuses it, the slot fills the page instead.
//   * The rest of the page is inert meanwhile, and the keyboard goes back to where it was.

import { focusBack } from '../kit/back'
import { cornerGap, Dial, convexHull, dialGeom, dialSize, figuresAt, gAt, hasIdeal, leadTip, onDial, passLine } from '../analysis/readout'
import type { Session } from '../contracts'
import { deltaRoll } from './deltaRoll'
import { put } from '../kit/words'
import './fullscreen.css'
import { U } from './format'
import { costly, type PassSync, subject } from './pass'
import { pickedRef, shown as onPage, store } from './store'

const TIP_ON = 'Make the video fill the screen (F, or double-click the video)'
const TIP_OFF = 'Exit fullscreen video (F, Esc, or double-click the video)'
const PAD = 12, REST_S = 0.1, TICK_MS = 30 // the dial is fed at the desktop's 30 Hz or below
const ICON = ['M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5']

type Slot = HTMLElement & { webkitRequestFullscreen?(): void }
type Doc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?(): void }
const doc = document as Doc
const fullEl = (): Element | null => doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null

let readout = true, dialOn = !matchMedia('(max-width: 700px)').matches, vsIdeal: boolean | null = null // for the visit, as the desktop's for its run; null: not chosen, and then the best lap is against the ideal and every other against the best, as the chart beside it has them (SRV-103)
interface Full { slot: Slot; page: boolean; got: boolean; undo: (() => void)[]; refocus(): void }
let full: Full | null = null
/** WEB-209: the player bar's two buttons (pass.ts), as the keys I and G. */
export function overlay(what: 'read' | 'dial'): void {
  if (what === 'read') readout = !readout
  else dialOn = !dialOn
  ui?.draw()
}
let ui: { paint(): void; draw(): void } | null = null
const moved = new WeakSet<Session>() // the playhead has left the lap the page opened on

/** Everything beside `el` and its parents is out of reach; returns what gives it back. */
function alone(el: Element): () => void {
  const off: HTMLElement[] = []
  for (let e: Element = el; e !== document.body && e.parentElement; e = e.parentElement) {
    for (const x of e.parentElement.children) if (x !== e && x instanceof HTMLElement && !x.inert) { x.inert = true; off.push(x) }
  }
  return () => off.forEach((x) => (x.inert = false))
}

function enter(slot: Slot): void {
  if (full) return
  const was = document.activeElement as HTMLElement | null, y = scrollY, page = location.hash
  const me: Full = { slot, page: false, got: false, undo: [], refocus() {
    if (full) return
    slot.removeAttribute('tabindex')
    if (location.hash !== page) return slot.blur() // Back, to another page: its place and its focus are its own
    if (was !== document.body) focusBack(was, slot)
    if (document.activeElement === slot) slot.blur()
    scrollTo({ top: y, behavior: 'instant' }) // what has the focus again may be out of sight, and is scrolled to (social/keepPlace.ts)
  } }
  full = me
  slot.classList.add('fs')
  if (!slot.contains(was)) { // the keys go on working, and Space plays
    slot.tabIndex = -1
    slot.focus({ preventScroll: true })
  }
  me.undo.push(() => slot.classList.remove('fs', 'fs-page', 'fs-said'), alone(slot))
  const fill = (): void => {
    if (full !== me || me.page) return
    me.page = true
    slot.classList.add('fs-page')
    const html = document.documentElement, o = html.style.overflow
    html.style.overflow = 'hidden'
    me.undo.push(() => (html.style.overflow = o))
    ui?.draw()
  }
  // a phone turns on its side, where it lets a page ask
  const turn = (): void => {
    if (full === me && matchMedia('(pointer: coarse)').matches) (screen.orientation as { lock?(o: string): Promise<void> } | undefined)?.lock?.('landscape').catch(() => {})
  }
  try {
    if (slot.requestFullscreen) slot.requestFullscreen().then(() => {
      if ((full as Full | null) !== me) return void document.exitFullscreen().catch(() => {}) // given back meanwhile
      if (!fullEl()) return leave() // taken away as soon as it was there
      me.got = true
      turn()
    }, fill)
    else if (slot.webkitRequestFullscreen) slot.webkitRequestFullscreen()
    else fill()
  } catch { fill() }
  ui?.draw()
}

function leave(): void {
  const me = full
  if (!me) return
  full = null
  const native = !!fullEl()
  me.undo.forEach((f) => f())
  // the browser keeps the rest of the page out of reach until its full screen is really gone
  if (native && document.exitFullscreen) void document.exitFullscreen().catch(() => {}).then(me.refocus)
  else {
    if (native) doc.webkitExitFullscreen?.()
    me.refocus()
  }
  ui?.draw()
}

function onChange(): void {
  if (!full) return
  if (fullEl()) full.got = true
  else if (full.got) leave() // the browser's own way out; not the news of the full screen before this one
}

/** The dial's size and inks, asked for when it is placed: at every picture of the film each question had the page laid out anew (SRV-100). */
interface Look { w: number; h: number; ink: string; acc: string; dim: string; font: string }
/** gmeter_overlay._paint_dial_static and _paint_dial_moving. */
function paintDial(c: CanvasRenderingContext2D, d: Dial, { w, h, ink, acc, dim, font }: Look): void {
  const [cx, cy, r, band] = dialGeom(w, h)
  const at = (p: [number, number]): [number, number] => { const [x, y] = onDial(r, p); return [cx + x, cy + y] }
  const ring = (k: number, a: number, lw: number): void => {
    c.globalAlpha = a
    c.lineWidth = lw
    c.beginPath()
    c.arc(cx, cy, k, 0, 7)
    c.stroke()
  }
  c.clearRect(0, 0, w, h)
  c.strokeStyle = c.fillStyle = dim
  ring(r / 1.6, 0.55, 1)
  ring(r, 0.8, 1.2)
  c.globalAlpha = 0.3
  c.lineWidth = 0.8
  c.beginPath()
  c.moveTo(cx - r, cy); c.lineTo(cx + r, cy); c.moveTo(cx, cy - r); c.lineTo(cx, cy + r)
  c.stroke()
  const hull = convexHull(d.hull)
  if (hull.length > 2) {
    c.beginPath()
    hull.forEach((p) => c.lineTo(...at(p)))
    c.closePath()
    c.fillStyle = c.strokeStyle = acc
    c.globalAlpha = 0.15
    c.fill()
    c.globalAlpha = 0.85
    c.lineWidth = 1.4
    c.stroke()
  }
  // the scale, between the two rings on the diagonal
  const mid = (r + r / 1.6) / 2 * Math.SQRT1_2
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = dim
  c.globalAlpha = 1
  c.font = `${Math.max(8, r * 0.13)}px ${font}`
  c.fillText('1.0', cx + mid, cy - mid)
  if (d.have) {
    c.strokeStyle = c.fillStyle = ink
    c.lineCap = 'round'
    const n = d.trail.length - 1
    for (let i = 0; i < n; i++) {
      const f = (i + 1) / n
      c.globalAlpha = (0.24 + 0.68 * f) * 0.72
      c.lineWidth = Math.max(1.6, r * 0.028) * (0.3 + 0.7 * f)
      c.beginPath()
      c.moveTo(...at(d.trail[i]!))
      c.lineTo(...at(d.trail[i + 1]!))
      c.stroke()
    }
    const [x, y] = at([d.x, d.y]), glow = Math.max(7, r * 0.075)
    const g = c.createRadialGradient(x, y, 0, x, y, glow)
    g.addColorStop(0, acc)
    g.addColorStop(1, 'transparent')
    const dot = (k: number, fill: string | CanvasGradient): void => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, k, 0, 7); c.fill() }
    c.globalAlpha = 1
    dot(glow, g)
    dot(Math.max(2.6, r * 0.03) + 0.7, '#15181e')
    dot(Math.max(2.6, r * 0.03), ink)
  }
  c.globalAlpha = 1
  c.fillStyle = ink
  c.font = `700 ${Math.max(12, r * 0.22)}px ${font}`
  c.fillText(d.text, cx, h - band / 2)
}

/** The button and the overlays on the player that is up; returns what takes them off. */
export function attach(sync: PassSync): () => void {
  const slot = document.querySelector<Slot>('.slot-video'), player = slot?.querySelector<HTMLElement>('.player')
  const pic = player?.querySelector<HTMLElement>('.player-pic')
  if (!slot || !player || !pic) return () => {}
  const host = document.createElement('div')
  host.className = 'fs-ui'
  host.innerHTML = '<div class="fs-read" hidden><div class="fs-lap"></div><div class="fs-big"><b></b><small>s</small></div><span class="fs-tail"></span><div class="fs-of"></div><button type="button" class="fs-lead">vs ideal</button></div>' +
    '<canvas class="fs-dial" role="img" aria-label="G-meter" hidden></canvas>' +
    '<button type="button" class="player-btn fs-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" /></svg></button>'
  const [plate, cv, btn] = host.children as unknown as [HTMLElement, HTMLCanvasElement, HTMLButtonElement]
  const [lapEl, big, tail, ofEl, lead] = plate.children as unknown as [HTMLElement, HTMLElement, HTMLElement, HTMLElement, HTMLButtonElement]
  const [run, unit] = big.children as unknown as [HTMLElement, HTMLElement]
  plate.dataset.theme = cv.dataset.theme = 'dark' // they lie on the picture, in either theme
  // WEB-225: what the picture leaves of its box is filled with its own light, not with black: a few pixels of it, blurred.
  const amb = document.createElement('div'), small = Object.assign(document.createElement('canvas'), { width: 32, height: 18 }), light = small.getContext('2d')
  amb.className = 'fs-amb'
  amb.append(small)
  host.append(amb)
  /** The picture in its box, until something about either changes (`reshape`). */
  let box: ReturnType<typeof picture> | null = null, look: Look | null = null, inks = ''
  let litAt = -Infinity
  const glowing = (): void => {
    const [x, y] = (box ??= picture()), on = !!light && (x > 6 || y > 6) && !slot.querySelector('.cmp-pane') && !(pic instanceof HTMLVideoElement && pic.readyState < 2)
    player.classList.toggle('lit', on)
    if (!on || performance.now() - litAt < (sync.playing ? 400 : 60)) return
    litAt = performance.now()
    Object.assign(amb.style, { left: `${pic.offsetLeft}px`, top: `${pic.offsetTop}px`, width: `${pic.clientWidth}px`, height: `${pic.clientHeight}px` })
    try { light.drawImage(pic as CanvasImageSource, 0, 0, 32, 18) } catch { player.classList.remove('lit') }
  }
  player.append(host)
  const ctx = cv.getContext('2d')!
  const roll = deltaRoll()
  let dial = new Dial(), fedFor: Session | null = null, fedAt = -Infinity, shape = ''

  // the desktop's rest: from the best lap's first picture, which the page opens on, until the playhead moves
  const s0 = store.get().session!, best = s0.laps.find((l) => l.n === s0.summary.fastestN)
  const laps = s0.laps
  let there = false
  const rests = (t: number): boolean => {
    if (moved.has(s0) || !best) return false
    const at = Math.abs(t - best.startMediaT) <= REST_S
    if (sync.playing || s0.laps !== laps || (there && !at) || (sync.lapN !== null && sync.lapN !== best.n)) moved.add(s0)
    there ||= at
    return at && !moved.has(s0)
  }
  rests(sync.currentT)
  let shown = sync.currentT // the picture's own time: a seek's words wait for its picture (WEB-141.1)

  /** The picture itself in its box: with bars beside it or over it, it is smaller. */
  const picture = (): [x: number, y: number, w: number, h: number] => {
    const W = pic.clientWidth, H = pic.clientHeight, [vw, vh] = pic instanceof HTMLVideoElement ? [pic.videoWidth, pic.videoHeight] : pic instanceof HTMLCanvasElement ? [16, 9] : [0, 0]
    if (!vw || !vh || !W || !H || getComputedStyle(pic).objectFit !== 'contain') return [0, 0, W, H]
    const k = Math.min(W / vw, H / vh)
    return [(W - vw * k) / 2, (H - vh * k) / 2, vw * k, vh * k]
  }
  /** The readout at the picture's lower left, the dial at its upper right; where they would touch, the dial steps aside. */
  const place = (): void => {
    const [X, Y, W, H] = (box = picture()), [w, h] = dialSize(W), on = !plate.hidden, around = pic.offsetParent as HTMLElement | null
    const pw = on ? plate.offsetWidth : 0, ph = on ? plate.offsetHeight : 0, top = pic.tagName === 'CANVAS' && W < 480 ? 34 : PAD // under the demo's own line, which says it is one
    if (!around || !W) return
    plate.classList.toggle('fs-out', ph + PAD > H)
    cv.classList.toggle('fs-out', w + 2 * PAD > W || top + h + PAD > H || (pw + w + 3 * PAD > W && top + h + ph + 2 * PAD > H))
    plate.style.left = `${pic.offsetLeft + X + PAD}px`
    plate.style.top = `${pic.offsetTop + Y + H - ph - PAD}px`
    cv.style.top = `${pic.offsetTop + Y + top}px`
    cv.style.left = `${pic.offsetLeft + X + W - w - PAD}px`
    const dpr = Math.min(3, devicePixelRatio || 1), pxW = Math.round(w * dpr), pxH = Math.round(h * dpr)
    if (cv.width !== pxW || cv.height !== pxH) {
      cv.width = pxW
      cv.height = pxH
      cv.style.width = `${w}px`
      cv.style.height = `${h}px`
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const css = getComputedStyle(cv), of = (k: string): string => css.getPropertyValue(k)
    look = { w, h, ink: of('--fg'), acc: of('--acc'), dim: of('--dim'), font: css.fontFamily }
  }
  const paint = (t = shown): void => {
    glowing()
    const s = onPage(store.get())
    if (!s) return
    const st = store.get(), ref = pickedRef(st), two = (ref !== null && ref !== st.selectedLapN) || !!st.cross // the lap against itself has no second pane
    for (const [el, off] of [[plate, !readout || two], [cv, !dialOn || two || !s.g?.t.length]] as const) if (el.hidden !== off) el.hidden = off
    const p = subject(), q = costly()
    slot.classList.toggle('fs-said', !plate.hidden && !!p)
    const against = store.get().reference, rest = s === s0 && rests(t)
    // a lap's first picture may be the one a frame before its line: that lap's, not the one before
    const own = s.laps.find((x) => x.n === (rest ? s.summary.fastestN : sync.lapN)), { lines: l, gap, base, run: said } = figuresAt(s, own && t < own.startMediaT && t > own.startMediaT - 0.1 ? own.startMediaT + 1e-4 : t, U.mph, rest, { best: vsIdeal === null ? !!own && own.n !== s.summary.fastestN : !vsIdeal, ref: against })
    const cost = vsIdeal === null && !against ? cornerGap(s, q) : null
    if (!plate.hidden) {
      put(lapEl, l.lap)
      lapEl.classList.toggle('fs-dim', !!l.dim)
      // WEB-225: the gap is the figure; what it is against is the chip's word, and its arrow stands with the unit
      const words = /^Δ(\S+) (\S+)(?: s)?(?: ([▲▼]))?$/
      roll.to(cost ? cost.gap : gap, cost ? `cost ${q!.lapN} ${q!.key}` : `${base} ${against?.label ?? ''}`, sync.playing && !cost, (v) => {
        const g = cost ?? (v === gap || v === null ? l : said(v)), [, , figure, arrow] = words.exec(g.delta) ?? ['', '', g.delta]
        put(run, figure!)
        put(unit, figure === '—' ? '' : cost ? `s in C${q!.key}` : arrow ? `s ${arrow}` : 's')
        if (inks !== g.tone) big.className = `fs-big ${inks = g.tone}`
      })
      const gone = s.estimate ? 'none' : ''
      if (big.style.display !== gone) big.style.display = lead.style.display = gone   // SRV-35: no gap beside steadier times
      const of = cost ? 'best' : words.exec(l.delta)?.[1] ?? 'best'
      put(tail, l.tail)
      put(lead, `vs ${of === 'ref' ? 'reference' : of}`)
      put(ofEl, passLine(s, p))
      const can = hasIdeal(s), tip = leadTip(s, !!against)
      if (lead.getAttribute('aria-disabled') !== String(!can)) lead.setAttribute('aria-disabled', String(!can))
      if (lead.title !== tip) lead.title = tip
    }
    const now = `${plate.hidden}${cv.hidden}${[lapEl, run, tail, ofEl, lead].map((e) => e.textContent!.length)}`
    if (now !== shape) { shape = now; place() }
    if (cv.hidden || !cv.isConnected || !look) return
    const tick = performance.now()
    if (sync.playing && s === fedFor && tick - fedAt < TICK_MS) return
    if (s !== fedFor) { dial = new Dial(); fedFor = s }
    fedAt = tick
    const n = /^LAP (\d+)/.exec(l.lap)
    dial.setLap(n && +n[1]!)
    dial.feed(gAt(s, t), !sync.playing)
    cv.dataset.g = dial.text
    paintDial(ctx, dial, look)
  }
  const draw = (): void => {
    const on = !!full
    btn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen')
    btn.title = on ? TIP_OFF : TIP_ON
    btn.querySelector('path')!.setAttribute('d', ICON[+on]!)
    shape = ''
    for (const [c, is] of [['read', readout], ['dial', dialOn]] as const) player.querySelector(`.t-${c}`)?.setAttribute('aria-pressed', String(is))
    paint()
  }
  const toggle = (): void => { if (full) leave(); else if (btn.getClientRects().length) enter(slot) }
  let soon = 0
  /** After what a key or a click changed: Loop, a pass left, a pause. */
  const later = (): void => { cancelAnimationFrame(soon); soon = requestAnimationFrame(() => paint()) }

  const onKey = (e: KeyboardEvent): void => {
    later()
    const on = e.target as HTMLElement | null
    if (e.key === 'Escape' && full && !document.querySelector('dialog[open]')) { // the mark editor's own goes first
      leave()
      e.preventDefault()
      return e.stopImmediatePropagation() // the pass is still there; the next Esc ends it
    }
    if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || on?.isContentEditable ||
      /^(INPUT|TEXTAREA|SELECT)$/.test(on?.tagName ?? '') || on?.closest?.('dialog, [role=dialog]') || !btn.getClientRects().length) return
    const key = e.key.toLowerCase()
    if (key === 'f') toggle()
    else if (key === 'i') overlay('read')
    else if (key === 'g') overlay('dial')
    else if (!full || !/^([1-5]|page(up|down))$/.test(key)) return // those are for the page behind (Shortcuts.tsx)
    e.preventDefault()
  }
  const onDbl = (e: Event): void => { if ((e.target as Element).matches('.player-pic')) toggle() }

  lead.onmousedown = btn.onmousedown = (e) => e.preventDefault() // Space goes on playing, not leaving
  lead.onclick = () => { if (lead.getAttribute('aria-disabled') === 'false') { vsIdeal = vsIdeal === null ? lead.textContent !== 'vs ideal' : null; shape = '' } } // painted by the slot's own click
  btn.onclick = toggle
  const me = (ui = { paint, draw })
  const off = sync.onFrame((_i, t) => {
    shown = t
    rests(t)
    paint(t)
  })
  const unsub = store.subscribe(later)
  const reshape = (): void => { shape = ''; box = null; litAt = -Infinity; later() }
  const ro = new ResizeObserver(reshape)
  ro.observe(pic)
  for (const k of ['resize', 'loadeddata', 'seeked']) pic.addEventListener(k, reshape) // the film's own size is known, or another's; its picture is there
  addEventListener('keydown', onKey, true)
  slot.addEventListener('dblclick', onDbl)
  slot.addEventListener('click', later)
  slot.addEventListener('pause', later, true)
  document.addEventListener('fullscreenchange', onChange)
  addEventListener('hashchange', leave) // or the page gone to is out of reach behind it (WEB-175)
  document.addEventListener('webkitfullscreenchange', onChange)
  draw()
  return () => {
    off()
    unsub()
    roll.stop()
    ro.disconnect()
    for (const k of ['resize', 'loadeddata', 'seeked']) pic.removeEventListener(k, reshape)
    cancelAnimationFrame(soon)
    removeEventListener('keydown', onKey, true)
    slot.removeEventListener('dblclick', onDbl)
    slot.removeEventListener('click', later)
    slot.removeEventListener('pause', later, true)
    document.removeEventListener('fullscreenchange', onChange)
    removeEventListener('hashchange', leave)
    document.removeEventListener('webkitfullscreenchange', onChange)
    host.remove()
    if (ui === me) ui = null
    // the same slot under a session re-read (the next attach is already up by then), or the video is gone
    queueMicrotask(() => { if (!ui) leave() })
  }
}
