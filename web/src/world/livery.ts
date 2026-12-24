// What a driver looks like: helmet, suit, gloves, kart and number, from the seed their profile carries. The helmet on an avatar and the
// one in a picture or a video are the same (face.ts, kart.ts).

export interface Livery {
  /** Helmet and kart: main colour, second colour, accent. */
  a: string; b: string; c: string
  /** Suit, gloves, the glass of the visor, the light behind a portrait. */
  suit: string; glove: string; visor: string; back: string
  /** Which stripes: 0..7. */
  pattern: number
  number: number
}

/** Colours that go together: main, second, accent, suit, glove, behind. */
const SETS: readonly (readonly [string, string, string, string, string, string])[] = [
  ['#ff5a1f', '#14161c', '#ffd9a0', '#1b1d24', '#ff5a1f', '#3a1a10'],
  ['#f4f1ea', '#d7263d', '#1c2a4a', '#1c2a4a', '#d7263d', '#2c3550'],
  ['#0fb5c9', '#0b2239', '#f7f7f2', '#0b2239', '#f7f7f2', '#0d3a48'],
  ['#ffc21a', '#1a1a1d', '#ffffff', '#26262b', '#ffc21a', '#4a3608'],
  ['#1f4fd8', '#f5f7ff', '#ff4b2b', '#16307e', '#ff4b2b', '#122350'],
  ['#e8265a', '#fff3ea', '#2a1030', '#2a1030', '#e8265a', '#48112a'],
  ['#b6e024', '#15201a', '#f3ffe0', '#18231d', '#b6e024', '#25370f'],
  ['#f2f4f7', '#101217', '#22c4ff', '#20242e', '#22c4ff', '#27384a'],
  ['#ff8a3d', '#0e4b5a', '#fff0d8', '#0e4b5a', '#ff8a3d', '#4a2a14'],
  ['#c81d25', '#ffd23f', '#1b0f12', '#8c1219', '#ffd23f', '#431014'],
  ['#2bb673', '#fdfcf5', '#0d2b20', '#0f3d2c', '#fdfcf5', '#0e3a2a'],
  ['#d9dde6', '#ff7ab8', '#2b2f44', '#2b2f44', '#ff7ab8', '#40344e'],
  ['#15171d', '#ff3b30', '#e8e8ec', '#15171d', '#ff3b30', '#3b1614'],
  ['#8fd3ff', '#1d3557', '#ffe66d', '#1d3557', '#ffe66d', '#1c3c5c'],
  ['#5b2a1a', '#f0c987', '#f7efe1', '#3a1c12', '#f0c987', '#49301d'],
  ['#0a7d8c', '#ffb703', '#fefae0', '#07343c', '#ffb703', '#0c3c40'],
  ['#ff4f8b', '#1b1e3c', '#ffe9f1', '#1b1e3c', '#ff4f8b', '#451530'],
  ['#fdf6e3', '#0a9396', '#ee9b00', '#0b3c49', '#ee9b00', '#24474a'],
  ['#6fc3b2', '#22223b', '#fff1e6', '#22223b', '#6fc3b2', '#1f423f'],
  ['#e85d04', '#ffffff', '#370617', '#370617', '#ffffff', '#4a1d08'],
  ['#3d405b', '#e07a5f', '#f4f1de', '#2a2c42', '#e07a5f', '#2b2d45'],
  ['#ffe45e', '#ff6392', '#22252f', '#22252f', '#ff6392', '#4a4214'],
  ['#1b9aaa', '#f5f1e3', '#ef476f', '#0d3b45', '#ef476f', '#10383f'],
]
const VISORS = ['#1a2a55', '#7a3b12', '#0f3f46', '#2c2c36', '#5c1f3a', '#134a7c']

export function hash(s: string | number): number {
  let h = 2166136261
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h ^= h >>> 15
  h = Math.imul(h, 2246822519)
  h ^= h >>> 13
  return h >>> 0
}
const hsl = (h: number, s: number, l: number): string => {
  const f = (n: number) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0') }
  return `#${f(0)}${f(8)}${f(4)}`
}

/** A seed under 360 is a hue somebody picked for themselves: their main colour is that one. */
export function liveryOf(seed: number): Livery {
  const h = hash(seed), set = SETS[((h ^ (h >>> 11)) >>> 0) % SETS.length]!, own = seed >= 0 && seed < 360
  const [a, b, c, suit, glove, back] = own ? [hsl(seed, 0.82, 0.5), '#15171d', '#fff4e2', '#1c1e26', hsl(seed, 0.82, 0.5), hsl(seed, 0.55, 0.16)] : set
  return { a, b, c, suit, glove, back, visor: VISORS[(h >>> 8) % VISORS.length]!, pattern: (h >>> 12) % 8, number: 2 + ((h >>> 16) % 97) }
}
