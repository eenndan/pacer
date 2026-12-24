// Where each sample circuit lies: its light, its sky, what grows beside it. Every place is invented. A lap driven in the damp or the wet
// gets the sky and the road to match.

import type { Conditions } from '../social/contracts'
import { hash } from './livery'
import { ink, type V3 } from './geo'

export type Tree = 'round' | 'pine' | 'palm' | 'cactus' | 'autumn' | 'none'
export interface Look {
  zen: V3; hor: V3; fog: V3; fogD: number
  /** The sun's height over the horizon (rad) and its bearing off the lap's first straight. */
  el: number; az: number; sun: V3; sunSize: number; glow: number
  ambS: V3; ambG: V3
  cloud: number; cloudL: V3; cloudD: V3; stars: number
  hillA: V3; hillB: V3; hillH: number; hill: 0 | 1 | 2 | 3 | 4; windows: number
  g0: V3; g1: V3; g2: V3; ground: 0 | 1 | 2; road: V3
  wet: number; drops: number
  tree: Tree; trees: number; leaf: V3; trunk: V3
  kerb: V3; wall: [V3, V3]; tyreCap: V3
  /** Masts with lamps: their light, or none. */
  lamp: V3 | null; night: number; indoor: boolean
  expo: number; sat: number; contrast: number; bloom: number; lo: V3; hi: V3
  water: boolean; stand: boolean
}
const k = (c: V3, f: number): V3 => [c[0] * f, c[1] * f, c[2] * f]
const BASE: Look = {
  zen: k(ink('#2f6fd0'), 0.9), hor: ink('#bcd7ee'), fog: ink('#b9cfe2'), fogD: 0.0016, el: 0.72, az: 2.3, sun: [3.3, 3.0, 2.55], sunSize: 0.0006, glow: 0.5,
  ambS: [0.52, 0.66, 0.9], ambG: [0.2, 0.2, 0.15], cloud: 0.5, cloudL: [1.05, 1.03, 1], cloudD: [0.55, 0.62, 0.72], stars: 0,
  hillA: ink('#7d98a5'), hillB: ink('#4d6b52'), hillH: 0.075, hill: 0, windows: 0,
  g0: ink('#4f7d2c'), g1: ink('#6d9a37'), g2: ink('#8f9a4a'), ground: 0, road: ink('#5b5d63'), wet: 0, drops: 0,
  tree: 'round', trees: 1, leaf: ink('#4e8530'), trunk: ink('#5a4330'), kerb: ink('#d32f26'), wall: [ink('#e3e6ea'), ink('#d4372c')], tyreCap: ink('#e8e8e8'),
  lamp: null, night: 0, indoor: false, expo: 0.86, sat: 1.12, contrast: 0.35, bloom: 0.09, lo: [0.96, 0.99, 1.06], hi: [1.03, 1.0, 0.96], water: false, stand: true,
}
const LOOKS: Record<string, Partial<Look>> = {
  // A park on a bright day.
  quillmere: {},
  // Sand, mesas, a hard sun.
  'dustbowl-nine': { zen: ink('#1f62c4'), hor: ink('#a9d0ea'), fog: ink('#e3b98c'), fogD: 0.0015, el: 0.5, az: 1.1, sun: [4.0, 3.2, 2.3], ambS: [0.5, 0.62, 0.86], ambG: [0.42, 0.28, 0.17], cloud: 0.4,
    hill: 2, hillA: ink('#cf7f52'), hillB: ink('#b04e2b'), hillH: 0.17, g0: ink('#cf8f55'), g1: ink('#e2ac70'), g2: ink('#b0602f'), ground: 1, road: ink('#57565b'), tree: 'cactus', trees: 0.8, leaf: ink('#55753c'),
    kerb: ink('#1f6fb8'), wall: [ink('#f2e6cf'), ink('#1f6fb8')], lo: [1.0, 0.97, 1.0], hi: [1.06, 1.0, 0.9], cloudL: [1.25, 1.12, 1.0], cloudD: [0.6, 0.55, 0.62], sat: 1.2 },
  // The coast as the sun goes down.
  'marrow-bay': { zen: ink('#1f6a9c'), hor: ink('#ffbe7a'), fog: ink('#eda67c'), fogD: 0.0017, el: 0.2, az: 0.5, sun: [4.6, 2.5, 1.15], sunSize: 0.0012, glow: 1.3, ambS: [0.5, 0.56, 0.8], ambG: [0.28, 0.18, 0.13],
    cloud: 0.46, cloudL: [1.7, 0.78, 0.5], cloudD: [0.34, 0.36, 0.55], hill: 4, hillA: ink('#5f6f95'), hillB: ink('#5a4a5e'), hillH: 0.09, g0: ink('#4f7a34'), g1: ink('#86944a'), g2: ink('#c0a56c'),
    tree: 'palm', trees: 1.1, leaf: ink('#476f33'), kerb: ink('#0b8fa6'), wall: [ink('#f4f1ea'), ink('#0b8fa6')], expo: 0.94, bloom: 0.14, water: true, lo: [0.98, 0.95, 1.08], hi: [1.06, 0.99, 0.9], road: ink('#56565f') },
  // A wood in October.
  'tinder-hollow': { zen: ink('#6f95bd'), hor: ink('#f3dfc0'), fog: ink('#dcc6a6'), fogD: 0.0042, el: 0.36, az: 2.8, sun: [4.1, 2.9, 1.75], glow: 1, ambS: [0.46, 0.5, 0.58], ambG: [0.26, 0.19, 0.12], cloud: 0.42,
    hillA: ink('#a58d78'), hillB: ink('#8a5a34'), hillH: 0.1, g0: ink('#6d6a2c'), g1: ink('#8f7a34'), g2: ink('#9c5f2a'), tree: 'autumn', trees: 2.2, leaf: ink('#c4622a'), kerb: ink('#e0a21b'), wall: [ink('#e9e2d2'), ink('#2f5a3f')],
    hi: [1.05, 1.0, 0.92], stand: false },
  // Under a roof, by its own light.
  'lantern-yard': { indoor: true, zen: [0.01, 0.01, 0.02], hor: [0.012, 0.012, 0.022], fog: [0.02, 0.018, 0.04], fogD: 0.006, el: 1.2, sun: [0.25, 0.25, 0.35], ambS: [0.12, 0.13, 0.2], ambG: [0.05, 0.05, 0.08], cloud: 0,
    g0: ink('#33353d'), g1: ink('#3b3d47'), g2: ink('#2c2e36'), ground: 2, road: ink('#3c3d44'), wet: 0.35, tree: 'none', trees: 0, kerb: ink('#ff2f6d'), wall: [ink('#1b1d26'), ink('#ff2f6d')], tyreCap: ink('#27d3ff'),
    lamp: [2.6, 2.9, 3.6], night: 1.1, expo: 1.15, bloom: 0.34, sat: 1.2, lo: [0.94, 0.96, 1.12], hi: [1.0, 0.99, 1.02], water: false, stand: false },
  // A dock at night, the town across the water.
  'gantry-harbour': { zen: ink('#0a1430'), hor: ink('#31406e'), fog: ink('#1c2748'), fogD: 0.0035, el: 0.5, az: 4, sun: [0.16, 0.2, 0.34], sunSize: 0, glow: 0.2, ambS: [0.085, 0.11, 0.2], ambG: [0.05, 0.05, 0.07], cloud: 0.35, cloudL: [0.1, 0.1, 0.17], cloudD: [0.03, 0.04, 0.08], stars: 1.2,
    hill: 3, hillA: ink('#131b35'), hillB: ink('#0c1226'), hillH: 0.24, windows: 1.6, g0: ink('#3f5a2c'), g1: ink('#4b6b33'), g2: ink('#565b52'), road: ink('#4c4e56'), wet: 0.28, tree: 'round', trees: 0.35, leaf: ink('#3e6a34'),
    kerb: ink('#ff5a1f'), wall: [ink('#e6e8ee'), ink('#ff5a1f')], lamp: [5.6, 5.0, 4.1], night: 0.9, expo: 0.95, bloom: 0.3, sat: 1.15, lo: [0.93, 0.97, 1.14], hi: [1.03, 1.0, 0.95], water: true },
  // Fen and rain.
  'sallow-fen': { ...rain(), tree: 'round', trees: 1.2, leaf: ink('#47683a'), g0: ink('#4b6233'), g1: ink('#62743c'), g2: ink('#77704a'), kerb: ink('#e8c21a'), wall: [ink('#dfe3e6'), ink('#24507a')] },
  // Below the snow line.
  'corrie-pass': { zen: ink('#1d59b8'), hor: ink('#b9d8f0'), fog: ink('#b4cfe4'), fogD: 0.0013, el: 0.6, az: 5.2, hill: 1, hillA: ink('#6f86a0'), hillB: ink('#3c5468'), hillH: 0.27, windows: 1, tree: 'pine', trees: 1.8, leaf: ink('#2f5a38'), g0: ink('#58803a'), g1: ink('#76953f'), g2: ink('#8b9552'),
    cloud: 0.38, kerb: ink('#1d5fc4'), wall: [ink('#eef1f4'), ink('#1d5fc4')] },
  // An airfield at first light.
  'hangar-six': { zen: ink('#2f62b5'), hor: ink('#ffb98a'), fog: ink('#f0b9a6'), fogD: 0.003, el: 0.17, az: 1.7, sun: [3.9, 2.6, 1.7], sunSize: 0.001, glow: 1.5, ambS: [0.46, 0.5, 0.66], ambG: [0.24, 0.2, 0.17], cloud: 0.5, cloudL: [1.6, 0.85, 0.62], cloudD: [0.42, 0.4, 0.62],
    hillA: ink('#8d86b4'), hillB: ink('#6a6485'), hillH: 0.06, g0: ink('#5f8038'), g1: ink('#8d9a45'), g2: ink('#a59a62'), road: ink('#5f5f6b'), tree: 'round', trees: 0.6, kerb: ink('#d32f26'), wall: [ink('#f3efe7'), ink('#20242c')], expo: 0.84, bloom: 0.14, sat: 1.2 },
  // Black rock, a red evening, the lamps just on.
  'cinder-point': { zen: ink('#1b1a45'), hor: ink('#f0553a'), fog: ink('#7a3547'), fogD: 0.0034, el: 0.075, az: 3.6, sun: [2.3, 0.85, 0.42], sunSize: 0.0016, glow: 1.3, ambS: [0.2, 0.17, 0.34], ambG: [0.12, 0.07, 0.08], cloud: 0.6, cloudL: [1.05, 0.32, 0.22], cloudD: [0.13, 0.08, 0.17], stars: 0.35,
    hill: 1, hillA: ink('#4a2a4a'), hillB: ink('#251a30'), hillH: 0.17, g0: ink('#2f2a2c'), g1: ink('#453a38'), g2: ink('#5b3a30'), ground: 1, road: ink('#4d4a50'), tree: 'palm', trees: 0.3, leaf: ink('#3e5a34'), kerb: ink('#ffb21e'), wall: [ink('#24242a'), ink('#ffb21e')], tyreCap: ink('#ffb21e'),
    lamp: [5.4, 4.6, 3.4], night: 0.7, expo: 1.0, bloom: 0.26, lo: [0.98, 0.93, 1.1], hi: [1.06, 0.98, 0.92] },
}
function rain(): Partial<Look> {
  return { zen: ink('#76838f'), hor: ink('#c3ccd2'), fog: ink('#a9b5bd'), fogD: 0.0062, el: 0.9, sun: [0.42, 0.45, 0.5], sunSize: 0, glow: 0.1, ambS: [0.78, 0.88, 1.0], ambG: [0.2, 0.22, 0.22], cloud: 0.95, cloudL: [0.8, 0.86, 0.92], cloudD: [0.3, 0.35, 0.41], stars: 0,
    hillA: ink('#94a3ad'), hillB: ink('#6c7f80'), wet: 1, drops: 0.6, expo: 0.95, sat: 1.06, lo: [0.94, 0.99, 1.07], hi: [0.99, 1.0, 1.02], bloom: 0.12 }
}

export function lookOf(trackId: string, conditions: Conditions = 'Dry'): Look {
  const ids = Object.keys(LOOKS).filter((t) => t !== 'lantern-yard'), look = { ...BASE, ...(LOOKS[trackId] ?? LOOKS[ids[hash(trackId) % ids.length]!]) }
  if (look.indoor || conditions === 'Dry') return look
  if (conditions === 'Damp') return { ...look, wet: Math.max(look.wet, 0.6), cloud: Math.max(look.cloud, 0.68) }
  if (look.lamp) return { ...look, wet: 1, drops: 0.55, cloud: 0.9, stars: 0, fogD: look.fogD * 1.5 }
  return { ...look, ...rain() }
}
