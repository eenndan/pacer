// The tokens of index.html (docs/next/design.md §2) for code that draws on a canvas, and the choice of theme (WEB-203).
// A canvas asks once per drawing: const c = colours(); it draws again when onTheme says so. What lies on media (track art, a HUD,
// a cover) is dark in both themes: colours('dark').

export type Mode = 'dark' | 'light'
export type ThemeChoice = Mode | 'system'

const NAMES = {
  bg: '--bg', sf1: '--sf1', sf2: '--sf2', sf3: '--sf3', hair: '--hair', hair2: '--hair-2', fg: '--fg', fg2: '--fg-2', fg3: '--fg-3',
  flame: '--flame', flameT: '--flame-t', amber: '--amber', record: '--rank-record', pb: '--rank-pb', off: '--rank-off',
  gain: '--gain', loss: '--loss', me: '--me', rival: '--rival', third: '--third', fourth: '--fourth', like: '--like',
} as const
export type Colours = Record<keyof typeof NAMES, string>

/** Canvas fonts: `600 12px ${FONT}`. */
export const FONT = 'ui-sans-serif, -apple-system, "SF Pro Text", "Segoe UI Variable", "Segoe UI", Roboto, sans-serif'

const root = document.documentElement
const known = new Map<Mode, Colours>()
export const mode = (): Mode => (root.dataset.theme === 'light' ? 'light' : 'dark')

export function colours(of: Mode = mode()): Colours {
  let c = known.get(of)
  if (!c) {
    const probe = document.createElement('i')
    probe.hidden = true
    probe.dataset.theme = of
    root.append(probe)
    const css = getComputedStyle(probe)
    c = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, css.getPropertyValue(v).trim()])) as Colours
    probe.remove()
    known.set(of, c)
  }
  return c
}

/** `fn` when the theme or the colour-blind cues change; gives the way to stop. */
const heard = new Set<() => void>()
export function onTheme(fn: () => void): () => void {
  heard.add(fn)
  return () => void heard.delete(fn)
}
// The checks run it in Node, where a page is a stub.
if (typeof MutationObserver !== 'undefined') new MutationObserver(() => {
  known.clear()
  for (const fn of [...heard]) fn()
}).observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-cues'] })

const KEY = 'pacer.theme', light = matchMedia('(prefers-color-scheme: light)')
export function themeChoice(): ThemeChoice {
  try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'system' ? t : 'dark' } catch { return 'dark' }
}
export function setTheme(t: ThemeChoice): void {
  try { localStorage.setItem('pacer.theme', t) } catch { /* no storage: until the page is left */ }
  apply(t)
}
const apply = (t: ThemeChoice): void => {
  root.dataset.theme = t === 'system' ? (light.matches ? 'light' : 'dark') : t
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', colours().bg)
}
light.addEventListener('change', () => { if (themeChoice() === 'system') apply('system') })

/** The speed ramp (--v0 … --v3): 0 slow, 1 fast. Its lightness rises with the speed, so it reads in grey too. */
const STOPS = [[184, 58, 24], [255, 90, 31], [255, 180, 94], [255, 243, 214]] as const
export const HEAT_N = 32
export const HEAT: readonly string[] = Array.from({ length: HEAT_N }, (_, i) => {
  const at = (i / (HEAT_N - 1)) * 3, k = Math.min(2, Math.floor(at)), f = at - k
  return `rgb(${STOPS[k]!.map((v, j) => Math.round(v + (STOPS[k + 1]![j]! - v) * f)).join(' ')})`
})
export const heat = (f: number): string => HEAT[Math.max(0, Math.min(HEAT_N - 1, Math.round(f * (HEAT_N - 1))))]!

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches
/** How a scroll the page itself makes goes: CSS's own rule for reduced motion does not reach one asked for by script. */
export const gently = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth')
