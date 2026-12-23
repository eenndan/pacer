// WEB-186: where the lap race's Follow looks (⇧R): the port of studio/map_view.py's _FollowCam. The centre is the median of the middle
// 80 % of the dots and the selected lap's; the ground width the narrowest of six that keeps them in the middle 60 % of the map. The
// centre eases in race time and never leaves the median by more than 15 %; the width shrinks only once the field fits well inside the
// next step. A scrub or a restart looks there at once; a race that stands still completes its zoom. No DOM; check.mjs holds it to
// dump_race.py's fixture.

const WIDTHS_M = [30, 45, 60, 90, 120, 150], FIELD_Q = 0.8, FILL = 0.6, SHRINK = 0.8, BOX = 0.15, TAU_S = 0.2, ZOOM_TAU_S = 0.3, JUMP_S = 1

/** numpy's quantile, linear between the two nearest. */
function quantile(v: readonly number[], q: number): number {
  const a = [...v].sort((x, y) => x - y), at = q * (a.length - 1), i = Math.floor(at), lo = a[i]!, hi = a[Math.min(i + 1, a.length - 1)]!
  return lo + (hi - lo) * (at - i)
}

/** `cx`, `cy`: the ground point at the map's middle; `w`: the ground metres across the map. */
export class FollowCam {
  cx = 0
  cy = 0
  w = 0
  private goal = 0
  private t: number | null = null

  /** To race time `t`, the dots at `x`, `y`, the map `vw` × `vh` px; `keep`: the selected lap's place in them, or -1. */
  step(t: number, x: readonly number[], y: readonly number[], vw: number, vh: number, moves: boolean, held: boolean, keep: number): void {
    let at = x.map((_, i) => i).filter((i) => Number.isFinite(x[i]!) && Number.isFinite(y[i]!))
    if (!at.length) return
    const mid = (v: readonly number[]): number => quantile(at.map((i) => v[i]!), 0.5)
    if (at.length >= 5) {
      const mx = mid(x), my = mid(y), d = at.map((i) => Math.hypot(x[i]! - mx, y[i]! - my)), far = quantile(d, FIELD_Q)
      at = at.filter((_, k) => d[k]! <= far)
    }
    if (keep >= 0 && Number.isFinite(x[keep]!) && Number.isFinite(y[keep]!)) at.push(keep)   // twice, where it is in the middle: as the desktop's
    const px = mid(x), py = mid(y), reach = (v: readonly number[], c: number): number => Math.max(...at.map((i) => Math.abs(v[i]! - c)))
    const need = Math.max(2 * reach(x, px) / (FILL * vw), 2 * reach(y, py) / (FILL * vh)) * vw
    const goal = WIDTHS_M.find((w) => w >= need) ?? WIDTHS_M[WIDTHS_M.length - 1]!
    const jump = this.t === null || t < this.t || t - this.t > JUMP_S, dt = jump ? 0 : t - this.t!
    this.t = t
    if (jump) { this.cx = px; this.cy = py; this.w = this.goal = goal; return }
    if (dt > 0 && (goal > this.goal || (goal < this.goal && need < SHRINK * goal))) this.goal = goal
    if (moves && dt > 0 && !held) {
      this.w += (this.goal - this.w) * (1 - Math.exp(-dt / ZOOM_TAU_S))
      if (Math.abs(this.w - this.goal) < 0.005 * this.goal) this.w = this.goal
    } else this.w = this.goal
    const bx = BOX * this.w, by = BOX * vh * this.w / vw
    if (moves) {
      const a = 1 - Math.exp(-dt / TAU_S)
      this.cx = Math.min(Math.max(this.cx + (px - this.cx) * a, px - bx), px + bx)
      this.cy = Math.min(Math.max(this.cy + (py - this.cy) * a, py - by), py + by)
    } else if (Math.abs(px - this.cx) > bx || Math.abs(py - this.cy) > by) { this.cx = px; this.cy = py }
  }
}
