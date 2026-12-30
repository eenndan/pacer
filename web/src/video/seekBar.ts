// WEB-83: the whole-session seek bar in the player's control row — the desktop's scrub slider
// (studio/video_view.py `_LapRulerSlider` and VideoPanel's slider wiring), its behaviour ported,
// not Qt's look.
//
//   * RANGE: chained media seconds, 0 to the end of the last chapter's video (the desktop's
//     `_whole_session_max_ms`: the observed video total). In a compare it is lap A's window, and
//     every door of the bar clamps into it (`_set_slider_window`, `_slider_ends`).
//   * DOORS: a press anywhere on the bar seeks there and takes the handle; the press pauses the
//     picture and the release resumes it iff it played (`_on_slider_pressed` / `_released`); while
//     held, the handle belongs to the pointer and the playhead leaves it alone (`_on_pane_position`).
//     ←/→ step 1 s, Shift 5 s (the window's keyPressEvent), PageUp/PageDown 5 s (the slider's
//     page step), Home/End the bar's ends (a web addition: the desktop's slider takes no focus);
//     ⌥⇧←/→ one video frame (WEB-85, the window's keyPressEvent), not while the handle is held.
//   * SEEKS go through VideoSync.seek, whose one-in-flight / latest-wins coalescing is the
//     desktop's drag path (PlayerPane.seek_dragged); compare's pane B follows pane A's frames.
//
// SPEED: `set(t)` runs once per presented frame and writes one transform, nothing else (the
// width comes from a ResizeObserver; aria-valuenow is rewritten once a second at most). No layout
// is read per frame and nothing re-renders.

import { inWords } from '../kit/inWords'

export interface SeekBarHooks {
  seek(t: number): void
  press(): void
  release(): void
  /** WEB-85: ⌥⇧←/→, one video frame (±1). `held`: the key is held down, and the next comes in a moment. */
  frame?(n: number, held: boolean): void
}

const clock = (s: number): string => {
  const v = Math.max(0, Math.floor(s))
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`
}

export class SeekBar {
  readonly el: HTMLDivElement
  private head: HTMLDivElement
  private tip: HTMLSpanElement
  private lo = 0
  private hi = 0
  private w = 0
  private t = 0
  private ariaT = NaN
  private left = 0
  private held = false
  private ro: ResizeObserver
  /** Called after the bar has laid out anew (its width, its range): the quality strip redraws. */
  onLayout: (() => void) | null = null

  constructor(private hooks: SeekBarHooks) {
    const el = (this.el = document.createElement('div'))
    el.className = 'seek'
    el.tabIndex = 0
    el.setAttribute('role', 'slider')
    el.setAttribute('aria-label', 'Video position')
    el.innerHTML = '<div class="seek-track"></div><div class="seek-head"></div><span class="seek-tip" hidden></span>'
    this.head = el.children[1] as HTMLDivElement
    this.tip = el.children[2] as HTMLSpanElement
    this.ro = new ResizeObserver((e) => {
      this.w = e[0]!.contentRect.width
      this.place(this.t)
      this.onLayout?.()
    })
    this.ro.observe(el)
    el.addEventListener('pointerdown', this.down)
    el.addEventListener('pointermove', this.move)
    el.addEventListener('pointerup', this.up)
    el.addEventListener('pointercancel', this.up)
    el.addEventListener('keydown', this.key)
  }

  /** The bar's [lo, hi] in chained media seconds. */
  get range(): [number, number] {
    return [this.lo, this.hi]
  }

  /** The px of travel and the left inset: x(t) = inset + (t - lo) / (hi - lo) * travel. */
  get travel(): number {
    return this.w
  }

  setRange(lo: number, hi: number): void {
    if (lo === this.lo && hi === this.hi) return
    this.lo = lo
    this.hi = Math.max(hi, lo)
    this.el.setAttribute('aria-valuemin', String(Math.floor(lo)))
    this.el.setAttribute('aria-valuemax', String(Math.ceil(this.hi)))
    this.ariaT = NaN
    this.place(this.t)
    this.onLayout?.()
  }

  /** The picture's time, once per presented frame: one transform. */
  set(t: number): void {
    this.t = t
    if (!this.held) this.place(t)
  }

  destroy(): void {
    this.ro.disconnect()
    this.el.remove()
  }

  private clamp(t: number): number {
    return Math.min(Math.max(t, this.lo), this.hi)
  }

  private place(t: number): void {
    const span = this.hi - this.lo
    const x = span > 0 ? ((this.clamp(t) - this.lo) / span) * this.w : 0
    this.head.style.transform = `translateX(${x}px)`
    if (!(Math.abs(t - this.ariaT) < 1)) {
      this.ariaT = t
      this.el.setAttribute('aria-valuenow', String(Math.round(this.clamp(t))))
      inWords(this.el, `${clock(this.clamp(t))} of ${clock(this.hi)}`)
    }
  }

  private to(t: number): void {
    t = this.clamp(t)
    this.t = t
    this.ariaT = NaN
    this.held ? this.place(t) : this.set(t)
    if (this.held) {
      this.tip.textContent = clock(t)
      this.tip.style.transform = this.head.style.transform
    }
    this.hooks.seek(t)
  }

  private at(clientX: number): number {
    const f = this.w > 0 ? (clientX - this.left) / this.w : 0
    return this.lo + Math.min(Math.max(f, 0), 1) * (this.hi - this.lo)
  }

  private down = (e: PointerEvent): void => {
    if (e.button !== 0 || !(this.hi > this.lo)) return
    // One layout read per gesture, never per move or per frame.
    this.left = this.el.getBoundingClientRect().left
    this.el.setPointerCapture(e.pointerId)
    this.held = true
    this.tip.hidden = false
    this.hooks.press()
    this.to(this.at(e.clientX))
    e.preventDefault()
  }

  private move = (e: PointerEvent): void => {
    if (this.held && this.el.hasPointerCapture(e.pointerId)) this.to(this.at(e.clientX))
  }

  private up = (e: PointerEvent): void => {
    if (!this.held) return
    this.held = false
    this.tip.hidden = true
    if (this.el.hasPointerCapture(e.pointerId)) this.el.releasePointerCapture(e.pointerId)
    this.hooks.release()
  }

  private key = (e: KeyboardEvent): void => {
    if (e.altKey && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      e.stopPropagation()
      if (!this.held) this.hooks.frame?.(e.key === 'ArrowRight' ? 1 : -1, e.repeat)
      return
    }
    const step = e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? (e.shiftKey ? 5 : 1)
      : e.key === 'PageUp' || e.key === 'PageDown' ? 5 : 0
    let t: number
    if (step) t = this.t + (e.key === 'ArrowRight' || e.key === 'PageUp' ? step : -step)
    else if (e.key === 'Home') t = this.lo
    else if (e.key === 'End') t = this.hi
    else return
    e.preventDefault()
    e.stopPropagation()
    this.to(t)
  }
}
