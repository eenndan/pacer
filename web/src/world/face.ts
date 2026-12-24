// A driver's portrait: their helmet, turned three quarters, over their own colours. A drawing (SVG), so it is sharp at any size, and a
// data: address, so an <img> takes it. The same seed, the same helmet as in the pictures of their laps.

import type { User } from '../social/contracts'
import { liveryOf, type Livery } from './livery'

const kept = new Map<number, string>()

/** The address of the driver's portrait, a square picture, for `<img src>`. */
export function faceFor(user: Pick<User, 'avatarSeed'>): string {
  const had = kept.get(user.avatarSeed)
  if (had) return had
  const url = `data:image/svg+xml,${encodeURIComponent(drawFace(liveryOf(user.avatarSeed)))}`
  if (kept.size > 500) kept.clear()
  kept.set(user.avatarSeed, url)
  return url
}

const SHELL = 'M50 13C29 13 16.500 27 15.500 47C15 58 16 66 19 73C21 78 26 80.500 33 82L62 85.500C70 86.300 77 85 80 80C83.500 74 85.500 62 84.500 47C83 26.500 70 13 50 13Z'
const VISOR = 'M43 38C56 35.500 73 36.500 84.300 42.500C85.300 49 85 55.500 83.300 61.500C72 65.500 56 65.500 43.500 61.500C40.500 60.500 38.800 58 38.600 54.500L38.300 45C38.300 41 39.800 38.600 43 38Z'

/** Stripes over the shell, clipped to it. */
function stripes({ b, c, pattern }: Livery): string {
  const p = (d: string, ink: string) => `<path d="${d}" fill="${ink}"/>`, l = (d: string, w: number, ink: string) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w}"/>`
  switch (pattern) {
    case 0: return p('M52 8C62 14 68 24 70 40L84 40C82 20 72 8 52 8Z', b) + l('M50 10C60 17 65 26 67.500 40', 2.600, c)
    case 1: return p('M10 66L90 74V95H10Z', b) + l('M10 63.500L90 71.500', 2.400, c)
    case 2: return p('M10 20L60 8L40 40L8 46Z', b) + l('M41 41L62 8', 3, c) + p('M10 72L45 66L60 90H10Z', b)
    case 3: return l('M12 34C30 22 60 18 88 34', 8, b) + l('M12 27C30 14 60 11 88 26', 2.400, c) + l('M12 74C40 80 66 81 90 74', 7, b)
    case 4: return p('M6 40C20 30 30 34 38 44L38 60C30 74 20 78 6 78Z', b) + l('M6 36C22 25 34 30 42 38', 2.600, c)
    case 5: return [0, 1, 2, 3].map((i) => p(`M${8 + i * 12} 92L${30 + i * 12} 62L${36 + i * 12} 62L${15 + i * 12} 92Z`, i % 2 ? c : b)).join('') + p('M36 8L64 8L60 34L40 34Z', b)
    case 6: return p('M46 6H60L64 38H44Z', b) + l('M42 6L40.500 38M64 6L68 38', 2, c) + p('M10 70L90 76V95H10Z', b)
    default: return p('M10 30L38 12L46 18L14 52Z', b) + p('M12 58L36 40V48L14 68Z', c) + p('M50 70L90 66V95H42Z', b)
  }
}

export function drawFace(l: Livery): string {
  const n = String(l.number), dark = '#08090c'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs>
<radialGradient id="g" cx=".68" cy=".2" r="1"><stop offset="0" stop-color="${l.a}" stop-opacity=".95"/><stop offset=".42" stop-color="${l.back}"/><stop offset="1" stop-color="${dark}"/></radialGradient>
<radialGradient id="s" cx=".36" cy=".2" r=".95"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset=".3" stop-color="#fff" stop-opacity=".06"/><stop offset=".62" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".62"/></radialGradient>
<linearGradient id="v" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stop-color="#ffe9c4"/><stop offset=".13" stop-color="${l.a}"/><stop offset=".4" stop-color="${l.visor}"/><stop offset="1" stop-color="#05060a"/></linearGradient>
<linearGradient id="r" x1="1" y1="0" x2="0" y2=".2"><stop offset="0" stop-color="${l.a}" stop-opacity=".9"/><stop offset=".12" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="c"><path d="${SHELL}"/></clipPath><clipPath id="d"><path d="${VISOR}"/></clipPath></defs>
<path fill="url(#g)" d="M0 0H100V100H0Z"/>
<path d="M-6 100C-2 86 14 79 34 77L66 78C86 80 102 87 106 100Z" fill="${l.suit}"/><path d="M-6 100C-2 86 14 79 30 77.300L21 100ZM106 100C102 87 88 81 72 78.600L80 100Z" fill="${l.b}"/><path d="M30 77.300L21 100M72 78.600L80 100" stroke="${l.c}" stroke-width="1.600"/>
<path d="M27 76H72L69 89C58 94 40 94 30 89Z" fill="${dark}"/>
<path d="${SHELL}" fill="${l.a}"/><g clip-path="url(#c)">${stripes(l)}
<circle cx="27" cy="54" r="8.600" fill="${l.c}"/><text x="27" y="58" font-family="ui-sans-serif,system-ui,Helvetica,Arial,sans-serif" font-size="${n.length > 1 ? 11 : 12.500}" font-weight="800" letter-spacing="-.6" text-anchor="middle" fill="${luma(l.c) > 0.45 ? '#111319' : '#fff'}">${n}</text>
<path d="${SHELL}" fill="url(#s)"/><path d="M80 14C96 40 92 70 74 90L100 90V10Z" fill="url(#r)" opacity=".5"/></g>
<path d="${VISOR}" fill="${dark}" stroke="${dark}" stroke-width="4.500" stroke-linejoin="round"/><path d="${VISOR}" fill="url(#v)"/>
<g clip-path="url(#d)"><path d="M46 34L60 34L50 68L38 68Z" fill="#fff" opacity=".2"/><path d="M64 34L68 34L59 68L55 68Z" fill="#fff" opacity=".13"/><path d="M36 60C54 55 70 55 88 58V70H36Z" fill="#000" opacity=".28"/></g>
<path d="M53 72.500L77 73.500L75.500 79L55 77.500Z" fill="${dark}"/><path d="M57 74.200L74 75M57.500 76.200L73.400 77" stroke="#fff" stroke-opacity=".3" stroke-width=".8"/>
<path d="M44 19.500L57 18.500L56 22L46 22.800Z" fill="${dark}" opacity=".7"/>
<path d="M24 32C28 24 35 19 42 17.500" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.200" stroke-linecap="round"/></svg>`.replace(/\n/g, '').replace(/(\.\d*?[1-9])0+(?=\D)/g, '$1')
}
const luma = (hex: string): number => { const n = parseInt(hex.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255 }
