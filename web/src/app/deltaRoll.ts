// WEB-263: after a jump within one lap the live gap counts to its new value (CentralView._roll_diff, studio/motion.py): in 180 ms, from 0.05 s
// on; never while the video plays, under a drag or a held arrow, nor from one lap or one thing measured against to another: a blend of two
// quantities is a number that never was. Every step goes through the readout's own formatter.
import { still } from './ink'

const ROLL_MS = 180, MIN_JUMP_S = 0.05, HELD_MS = 250
let heldUntil = 0
/** The playhead is being drawn along, by a hand or a held key: the figure follows it straight. */
const hold = (e: Event): void => { if (e instanceof KeyboardEvent ? e.repeat : (e as PointerEvent).buttons) heldUntil = performance.now() + HELD_MS }

export interface Roll {
  /** The figure for `v` now; `base`: what it is a figure of; `playing`: straight to it. `paint`: writes one. */
  to(v: number | null, base: string, playing: boolean, paint: (v: number | null) => void): void
  stop(): void
}
export function deltaRoll(): Roll {
  let shown: number | null = null, of = '', goal: number | null = null, raf = 0, draw: (v: number | null) => void = () => {}
  const halt = (): void => { cancelAnimationFrame(raf); raf = 0 }
  for (const k of ['pointermove', 'keydown']) addEventListener(k, hold, true)
  return {
    to(v, base, playing, paint) {
      const same = base === of, busy = playing || performance.now() < heldUntil || document.hidden || still()
      of = base
      draw = paint
      if (raf && same && v === goal && !busy) return   // on its way there
      halt()
      goal = v
      if (busy || !same || v === null || shown === null || Math.abs(v - shown) < MIN_JUMP_S) return paint(shown = v)
      const a = shown, t0 = performance.now()
      const step = (): void => {
        const p = Math.min(1, (performance.now() - t0) / ROLL_MS), k = 1 - (1 - p) ** 3
        raf = p < 1 ? requestAnimationFrame(step) : 0
        draw(shown = p < 1 ? a + (v - a) * k : v)
      }
      step()
    },
    stop() { halt(); for (const k of ['pointermove', 'keydown']) removeEventListener(k, hold, true) },
  }
}
