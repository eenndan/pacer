// A kart and who drives it, about life size: forward is -z, right is +x, the ground is y = 0. Whatever moves is a mesh of its own.

import { M, Mesh, add, ink, mixed, type V3 } from './geo'
import type { Livery } from './livery'

export const FRONT: V3 = [0.6, 0.13, -0.58], REAR: V3 = [0.6, 0.142, 0.48]
export const WHEEL: V3 = [0, 0.475, -0.3]
/** The steering wheel's own axes: right, up the wheel, towards the driver. */
const LEAN = 0.86
export const WHEEL_UP: V3 = [0, Math.sin(LEAN), -Math.cos(LEAN)], WHEEL_OUT: V3 = [0, Math.cos(LEAN), Math.sin(LEAN)]
const RIM = 0.15
export const SHOULDER: V3 = [0.2, 0.62, 0.2], WRIST = { r: RIM + 0.052, out: 0.05, up: -0.035 }
export const HEAD: V3 = [0, 0.845, 0.165]

export interface KartParts { body: Mesh; front: Mesh; rear: Mesh; steer: Mesh; torso: Mesh; helmet: Mesh; limb: Mesh; joint: Mesh }

function tyre(m: Mesh, w: number, r: number, rim: V3): void {
  const h = w / 2
  m.turned([0, 0, 0], [1, 0, 0], [[-h * 0.7, r * 0.52], [-h, r * 0.62], [-h * 1.02, r * 0.8], [-h * 0.86, r * 0.95], [-h * 0.55, r], [h * 0.55, r], [h * 0.86, r * 0.95], [h * 1.02, r * 0.8], [h, r * 0.62], [h * 0.7, r * 0.52]], [1, 1, 1], M.rubber, 28)
  for (const s of [-1, 1]) {
    m.turned([0, 0, 0], [1, 0, 0], [[s * h * 0.72, r * 0.54], [s * h * 0.8, r * 0.5], [s * h * 0.35, r * 0.4], [s * h * 0.3, r * 0.16], [s * h * 0.75, r * 0.13], [s * h * 0.75, 0.001]], rim, M.metal, 20)
    for (let k = 0; k < 5; k++) { const a = (k / 5) * 2 * Math.PI, c = Math.cos(a), q = Math.sin(a); m.box([s * h * 0.45, r * 0.3 * c, r * 0.3 * q], [0.006, 0, 0], [0, 0.13 * r * c * 1.2, 0.13 * r * q * 1.2], [0, -0.07 * r * q, 0.07 * r * c], rim, M.metal) }
  }
}

export function kartOf(l: Livery): KartParts {
  const a = ink(l.a), b = ink(l.b), c = ink(l.c), black: V3 = [0.022, 0.022, 0.025], steel: V3 = [0.3, 0.31, 0.34], suit = ink(l.suit), glove = ink(l.glove)
  const body = new Mesh()
  // Floor, rails, axle, steering arms.
  body.box([0, 0.05, -0.32], [0.3, 0, 0], [0, 0.006, 0], [0, 0, 0.42], [0.07, 0.07, 0.08], M.metal)
  for (const s of [-1, 1]) {
    body.rod([s * 0.3, 0.06, -0.78], [s * 0.33, 0.06, 0.62], 0.016, 0.016, b, M.paint)
    body.rod([s * 0.26, 0.09, -0.6], [s * 0.54, 0.13, -0.58], 0.018, 0.016, steel, M.metal)
    body.rod([s * 0.05, 0.16, -0.5], [s * 0.5, 0.13, -0.5], 0.008, 0.008, steel, M.metal)
    body.rod([s * 0.32, 0.11, -0.3], [s * 0.6, 0.15, -0.3], 0.011, 0.011, steel, M.metal)
    body.rod([s * 0.32, 0.11, 0.2], [s * 0.6, 0.15, 0.2], 0.011, 0.011, steel, M.metal)
    // Side pods: a long shell, its second colour in a slash.
    body.grid(18, 22, (u, v) => {
      const g = u * 2 * Math.PI, z = -0.36 + 0.68 * v, e = Math.sin(Math.PI * Math.min(1, Math.max(0, 0.06 + 0.9 * v))) ** 0.35, p = (q: number) => Math.sign(q) * Math.abs(q) ** 0.6
      return [s * (0.635 + 0.02 * v) + 0.115 * e * p(Math.cos(g)), 0.165 + 0.02 * v + 0.095 * e * p(Math.sin(g)), z]
    }, (u, v) => (v > 0.34 + 0.12 * Math.sin(u * 6.28) && v < 0.5 + 0.12 * Math.sin(u * 6.28) ? c : v > 0.5 + 0.12 * Math.sin(u * 6.28) ? b : a), M.paint)
    body.rod([s * 0.34, 0.2, 0.52], [s * 0.42, 0.2, 0.52], 0.045, 0.045, steel, M.metal)
  }
  body.rod([-0.52, 0.142, 0.48], [0.52, 0.142, 0.48], 0.02, 0.02, steel, M.metal)
  // The nose: a wide blade, higher in the middle.
  body.grid(20, 30, (u, v) => {
    const g = u * 2 * Math.PI, x = -0.6 + 1.2 * v, q = Math.abs(x) / 0.6, p = (w: number) => Math.sign(w) * Math.abs(w) ** 0.62, end = (1 - q ** 8) ** 0.4
    return [x, 0.135 - 0.02 * q + (0.085 - 0.03 * q) * end * p(Math.sin(g)) + (Math.cos(g) > 0 ? 0.05 * (1 - q) * Math.cos(g) : 0), -0.98 + 0.13 * q * q + (0.17 - 0.03 * q) * end * p(Math.cos(g))]
  }, (_, v) => { const q = Math.abs(v - 0.5) * 2; return q < 0.3 ? a : q < 0.38 ? c : q < 0.86 ? b : a }, M.paint)
  // The panel before the wheel, with the number.
  const panel = (u: number, v: number): V3 => { const w = 0.145 - 0.03 * v, x = (u - 0.5) * 2; return [x * w, 0.2 + 0.4 * v, -0.79 + 0.3 * v - 0.055 * (1 - x * x) * (1 - 0.3 * v)] }
  body.grid(12, 14, panel, (u, v) => (v > 0.93 || v < 0.05 ? c : Math.abs(u - 0.5) > 0.44 ? b : a), M.paint, true)
  const at = (u: number, v: number): V3 => add(panel(u, v), [0, 0.004, -0.008])
  body.grid(8, 8, (u, v) => at(0.86 - 0.72 * u, 0.88 - 0.6 * v), [1, 1, 1], M.plate)
  for (const s of [-1, 1]) { const x = s * 0.756, z = 0.02; body.quad([x, 0.115, z + s * 0.13], [x, 0.115, z - s * 0.13], [x, 0.235, z - s * 0.13], [x, 0.235, z + s * 0.13], [1, 1, 1], M.plate, [0, 1, 1, 0]) }
  // Rear bumper with a plate, seat.
  body.grid(14, 24, (u, v) => { const g = u * 2 * Math.PI, x = -0.66 + 1.32 * v, q = Math.abs(x) / 0.66, end = (1 - q ** 10) ** 0.4, p = (w: number) => Math.sign(w) * Math.abs(w) ** 0.6; return [x, 0.17 + 0.07 * end * p(Math.sin(g)), 0.8 - 0.09 * q ** 3 + 0.045 * end * p(Math.cos(g))] }, (_, v) => (Math.abs(v - 0.5) > 0.38 ? a : black), M.paint)
  body.quad([-0.1, 0.12, 0.852], [0.1, 0.12, 0.852], [0.1, 0.225, 0.852], [-0.1, 0.225, 0.852], [1, 1, 1], M.plate, [0, 1, 1, 0])
  body.grid(20, 8, (u, v) => { const g = (u - 0.5) * 1.25 * Math.PI, back = 0.5 + 0.5 * Math.cos(g), y = 0.06 + v * (0.24 + 0.36 * back ** 1.5); return [(0.17 + 0.035 * v) * Math.sin(g), y, 0.12 + (0.13 + 0.11 * v) * Math.cos(g)] }, [0.05, 0.05, 0.055], M.paint)
  // Engine and its exhaust on the right, radiator on the left.
  body.box([0.42, 0.17, 0.26], [0.085, 0, 0], [0, 0.075, 0], [0, 0, 0.12], [0.12, 0.12, 0.135], M.metal)
  for (let k = 0; k < 7; k++) body.box([0.42, 0.255 + k * 0.019, 0.2], [0.07, 0, 0], [0, 0.0055, 0], [0, 0, 0.075], [0.2, 0.2, 0.22], M.metal)
  body.rod([0.42, 0.39, 0.2], [0.42, 0.43, 0.2], 0.018, 0.014, a, M.paint)
  body.rod([0.42, 0.22, 0.38], [0.45, 0.24, 0.66], 0.03, 0.055, [0.42, 0.3, 0.2], M.metal)
  body.rod([0.45, 0.24, 0.66], [0.3, 0.27, 0.74], 0.055, 0.028, [0.42, 0.3, 0.2], M.metal)
  body.box([-0.43, 0.27, 0.1], [0.03, 0.02, 0], [-0.05, 0.13, 0], [0, 0, 0.13], [0.14, 0.145, 0.16], M.metal)
  body.rod([0, 0.1, -0.55], [0, 0.46, -0.32], 0.011, 0.011, steel, M.metal)
  // Legs and boots lie still.
  for (const s of [-1, 1]) {
    const knee: V3 = [s * 0.17, 0.34, -0.22], hip: V3 = [s * 0.1, 0.17, 0.12], foot: V3 = [s * 0.17, 0.15, -0.66]
    const band: (u: number, v: number) => V3 = (u) => (u > 0.42 && u < 0.58 ? b : suit)
    body.rod(hip, knee, 0.085, 0.066, band, M.cloth, 14, 4)
    body.rod(knee, foot, 0.063, 0.045, band, M.cloth, 14, 4)
    body.rod([s * 0.17, 0.11, -0.66], [s * 0.17, 0.19, -0.78], 0.043, 0.034, black, M.cloth, 10)
  }

  const front = new Mesh(), rear = new Mesh(), rim = mixed([0.16, 0.16, 0.18], c, 0.2)
  tyre(front, 0.13, 0.13, rim)
  tyre(rear, 0.21, 0.142, rim)

  // The steering wheel, in its own plane (x right, y up it, z to the driver), the hands on it.
  const steer = new Mesh(), rimAt = (g: number): V3 => { const y = RIM * Math.sin(g); return [RIM * Math.cos(g) * (y < -0.09 ? 0.96 : 1), Math.max(y, -0.118) , 0] }
  steer.grid(10, 60, (u, v) => { const g = v * 2 * Math.PI, p = rimAt(g), q = u * 2 * Math.PI, o: V3 = [Math.cos(g), Math.sin(g), 0]; return add(add(p, o, 0.0155 * Math.cos(q)), [0, 0, 1], 0.0165 * Math.sin(q)) }, (_, v) => (Math.abs(v - 0.25) < 0.016 ? c : [0.02, 0.02, 0.022]), M.cloth)
  steer.box([0, 0.005, -0.012], [0.128, 0, 0], [0, 0.017, 0], [0, 0, 0.004], [0.07, 0.07, 0.08], M.metal)
  steer.box([0, -0.055, -0.012], [0.02, 0, 0], [0, 0.055, 0], [0, 0, 0.004], [0.07, 0.07, 0.08], M.metal)
  steer.grid(24, 1, (u, v) => { const g = u * 2 * Math.PI, r = 0.034 * v; return [r * Math.cos(g), 0.005 + r * Math.sin(g), 0.006] }, a, M.paint)
  // The lap timer: a dark glass with a row of lamps.
  steer.box([0, 0.062, 0], [0.056, 0, 0], [0, 0.031, 0.006], [0, -0.002, 0.012], black, M.paint)
  steer.quad([-0.046, 0.04, 0.016], [0.046, 0.04, 0.016], [0.046, 0.074, 0.0205], [-0.046, 0.074, 0.0205], [0.05, 0.16, 0.2], M.light)
  for (let k = 0; k < 7; k++) { const x = -0.039 + k * 0.013; steer.quad([x - 0.0045, 0.079, 0.0215], [x + 0.0045, 0.079, 0.0215], [x + 0.0045, 0.086, 0.0225], [x - 0.0045, 0.086, 0.0225], k < 3 ? [0.1, 2.2, 0.4] : k < 5 ? [2.6, 1.3, 0.1] : [2.8, 0.2, 0.12], M.light) }
  for (const s of [-1, 1]) {
    const q = (o: number, t: number, z: number): V3 => [s * (RIM + o), t + 0.012, z]   // out from the rim, up along it, to the driver
    const knuckle = mixed(glove, black, 0.55)
    steer.ball(q(0.031, -0.006, 0.012), [0.026, 0.05, 0.039], (_, v) => (v > 0.36 && v < 0.62 ? b : glove), M.cloth, 16, 12)
    steer.ball(q(0.047, 0.002, 0.012), [0.014, 0.034, 0.026], knuckle, M.cloth, 12, 8)
    for (let f = 0; f < 4; f++) {
      const t = -0.036 + f * 0.0225, R = 0.0285
      let was: V3 | null = null
      for (let j = 0; j <= 4; j++) { const g = -0.15 - j * 0.72, p = q(R * Math.cos(g), t, R * Math.sin(g)); if (was) steer.rod(was, p, 0.0118, 0.0112, j === 1 ? knuckle : glove, M.cloth, 8, 2); was = p }
    }
    steer.rod(q(0.026, 0.012, 0.034), q(0.004, 0.034, 0.03), 0.0145, 0.013, glove, M.cloth, 10)
    steer.rod(q(0.004, 0.034, 0.03), q(-0.008, 0.058, 0.02), 0.013, 0.0112, knuckle, M.cloth, 10)
    steer.rod(q(0.038, -0.022, 0.03), q(WRIST.r - RIM, WRIST.up - 0.012, WRIST.out + 0.004), 0.031, 0.035, (_, v) => (v > 0.62 ? c : glove), M.cloth, 12)
  }

  const torso = new Mesh()
  torso.grid(24, 14, (u, v) => { const g = u * 2 * Math.PI, w = 0.155 + 0.055 * v + 0.02 * Math.sin(v * 3), y = 0.12 + 0.54 * v, top = v > 0.86 ? 1 - ((v - 0.86) / 0.14) ** 2 * 0.62 : 1; return [w * top * Math.cos(g), y, 0.2 + 0.02 * v - 0.112 * top * Math.sin(g) * (1 + 0.12 * Math.sin(v * 3.1))] }, (u, v) => (Math.abs(u - 0.25) < 0.02 ? c : v > 0.62 && v < 0.76 ? b : v >= 0.76 && v < 0.79 ? c : suit), M.cloth)
  for (const s of [-1, 1]) torso.ball([s * 0.19, 0.6, 0.21], [0.082, 0.08, 0.085], b, M.cloth, 14, 9)
  torso.grid(24, 5, (u, v) => { const g = u * 2 * Math.PI, r = 0.142 - 0.035 * v; return [r * Math.cos(g), 0.65 + 0.075 * v, 0.18 - r * 0.95 * Math.sin(g)] }, black, M.cloth)

  // The helmet, about its own middle: a shell with a chin, stripes as on the portrait, a visor over it.
  const helmet = new Mesh(), P = l.pattern
  const shell = (g: number, e: number, k = 1): V3 => {
    const cy = Math.cos(e), x = Math.sin(g) * cy, z = -Math.cos(g) * cy, y = Math.sin(e), f = Math.max(0, -z)
    return [0.128 * k * x * (1 - 0.1 * f * f), 0.15 * k * (y < 0 ? y * 0.93 : y), 0.158 * k * z * (1 + (y < -0.1 ? 0.16 * f * Math.min(1, -y * 2.2) : 0)) + (z > 0 ? 0.008 : 0)]
  }
  helmet.grid(120, 84, (u, v) => shell((u - 0.5) * 2 * Math.PI, -1.02 + v * (1.02 + Math.PI / 2)), (u, v) => {
    const g = Math.abs(u - 0.5) * 2, e = v, top = Math.sin(e * Math.PI / 2) , side = Math.sin(g * Math.PI)
    if (P === 0 || P === 6) return top * 1 > 0.5 && side * Math.cos(e * 1.57) < 0.18 ? (side * Math.cos(e * 1.57) > 0.14 ? c : b) : e < 0.18 && P === 6 ? b : a
    if (P === 1 || P === 2) return e < 0.3 + 0.16 * g ? b : e < 0.34 + 0.16 * g ? c : P === 2 && e > 0.8 ? b : a
    if (P === 3) return (e > 0.7 && e < 0.78) || e < 0.16 ? b : e > 0.8 && e < 0.83 ? c : a
    if (P === 4 || P === 7) { const w = Math.abs(e - 0.45 - 0.2 * Math.sin(g * 5)); return w < 0.1 ? b : w < 0.125 ? c : a }
    const s = (u * 12 + e * 3) % 1; return e < 0.3 && s < 0.4 ? b : e < 0.3 && s < 0.55 ? c : a
  }, M.paint, true)
  const glass = ink(l.visor), V0 = -0.24, V1 = 0.36
  helmet.grid(30, 8, (u, v) => shell((u - 0.5) * 3.0, V0 + v * (V1 - V0), 1.022), (_, v) => (v > 0.8 ? a : mixed(glass, [0.006, 0.006, 0.01], 0.82)), M.glass, true)
  helmet.grid(30, 1, (u, v) => shell((u - 0.5) * 3.1, V0 - 0.05 + v * 0.06, 1.028), black, M.paint, true)

  const limb = new Mesh()   // from the origin up y, one long; thickness from the instance
  limb.grid(16, 10, (u, v) => { const g = u * 2 * Math.PI, r = 1 + 0.12 * Math.sin(v * Math.PI) - 0.26 * v; return [r * Math.cos(g), v, r * Math.sin(g)] }, (u) => (Math.abs(u - 0.5) < 0.09 ? b : Math.abs(u - 0.5) < 0.12 ? c : suit), M.cloth, true)
  const joint = new Mesh()
  joint.ball([0, 0, 0], [1, 1, 1], suit, M.cloth, 14, 9)
  return { body, front, rear, steer, torso, helmet, limb, joint }
}
