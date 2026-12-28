// WEB-208: the Export dialog's choices, kept from one opening to the next, and what they come to: the options scopesRun.ts starts
// with, the film's size, length and bytes. DOM-free but for localStorage; ExportDialog.tsx shows it.
import type { Lap, Session } from '../contracts'
import type { ChapterVideo } from '../demux'
import type { CornerRef } from '../analysis/lapCorners'
import type { CompareConfig } from './compareFrame'
import type { RefGap } from './deltaAlong'
import { ASKED, footageS, long, pace, paced, size } from './estimate'
import { cardsOf, ghostOf, titleOf } from './extras'
import { bitsOf, FRAME_DEFAULTS, frameOf, type FrameChoice, type Shape } from './frameShape'
import type { LookName } from './looks'
import { lapsOf, passOf, type Options, type Pass, type Scope } from './scopes'

export type What = 'lap' | 'pass' | 'laps' | 'session' | 'compare' | 'picture' | 'data'
export type DataKind = 'report' | 'laps' | 'channels' | 'summary'
export type Extra = 'bar' | 'ghost' | 'cards' | 'g' | 'title'
export interface Choices {
  what: What
  look: LookName
  /** What each look is given: Classic opens as the export always was, Broadcast with all of it, as on the desktop. */
  on: Record<LookName, Extra[]>
  shape: Shape; fit: 'crop' | 'fit'; short: number; quality: 'high' | 'standard'
  lead: 0 | 5 | 10
  layout: CompareConfig['layout']
  data: DataKind
}
const DEFAULTS: Choices = {
  what: 'lap', look: 'classic', on: { classic: [], broadcast: ['bar', 'ghost', 'cards', 'g', 'title'], clean: [], none: [] },
  shape: 'source', fit: 'crop', short: 1080, quality: 'high', lead: 0, layout: 'stack', data: 'report',
}
const KEPT = 'pacer.export-studio'
export const WHATS: [What, string][] = [['lap', 'Lap'], ['pass', 'Corner'], ['laps', 'All laps'], ['session', 'Whole recording'], ['compare', 'Comparison'], ['picture', 'Picture'], ['data', 'Data']]
export const LOOKS: [LookName, string][] = [['classic', 'Classic'], ['broadcast', 'Broadcast'], ['clean', 'Clean'], ['none', 'No overlay']]
export const EXTRAS: [Extra, string][] = [['bar', 'Δ bar'], ['ghost', 'Ghost'], ['cards', 'Corner cards'], ['g', 'G-meter'], ['title', 'Track and date']]
export const SHAPES: [Shape, string][] = [['source', 'Original'], ['9:16', '9:16'], ['1:1', '1:1']]
export const SIZES: [number, string][] = [[720, '720p'], [1080, '1080p'], [1440, '1440p'], [99999, 'Source']]

export function kept(): Choices {
  try {
    const k = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Partial<Choices>, one = <T>(v: T | undefined, of: readonly T[], or: T): T => (of.includes(v as T) ? v as T : or)
    const list = (v: unknown, or: Extra[]): Extra[] => (Array.isArray(v) ? EXTRAS.map((e) => e[0]).filter((e) => v.includes(e)) : or)
    const D = DEFAULTS, looks = LOOKS.map((l) => l[0])
    return {
      what: one(k.what, WHATS.map((w) => w[0]), D.what), look: one(k.look, looks, D.look), on: Object.fromEntries(looks.map((l) => [l, list(k.on?.[l], D.on[l])])) as Choices['on'],
      shape: one(k.shape, SHAPES.map((x) => x[0]), D.shape), fit: one(k.fit, ['crop', 'fit'], D.fit), short: one(k.short, SIZES.map((x) => x[0]), D.short), quality: one(k.quality, ['high', 'standard'], D.quality),
      lead: one(k.lead, [0, 5, 10], D.lead), layout: one(k.layout, ['stack', 'side'], D.layout), data: one(k.data, ['report', 'laps', 'channels', 'summary'], D.data),
    }
  } catch { return DEFAULTS }
}
export const keep = (c: Choices): void => { try { localStorage.setItem(KEPT, JSON.stringify(c)) } catch { /* storage off: this visit only */ } }

export const scopeOf = (w: What): Scope => (w === 'pass' || w === 'laps' || w === 'session' ? w : 'lap')
/** The choice of frame, absent where it is what every export was before there was one. */
export function frameChoice(c: Choices): FrameChoice | undefined {
  const f: FrameChoice = { shape: c.shape, fit: c.fit, short: c.short, quality: c.quality }
  return f.shape === 'source' && f.short === FRAME_DEFAULTS.short && f.quality === FRAME_DEFAULTS.quality ? undefined : f
}
/** The film as it is, its packets copied: no look, no other shape. */
export const isCopy = (c: Choices): boolean => c.look === 'none' && c.shape === 'source'

export interface About { session: Session; demo: boolean; ref: (RefGap & CornerRef) | null; video?: ChapterVideo[]; source: number }
/** What scopesRun.ts is started with. */
export function optionsOf(c: Choices, a: About, png: boolean): Options {
  const { session: s, ref } = a, on = c.on[c.look], has = (e: Extra): boolean => on.includes(e) && c.look !== 'none', frame = frameChoice(c), title = has('title') ? titleOf(s, a.demo) : ''
  const lapped = c.what === 'lap' || c.what === 'laps' || c.what === 'picture'
  return {
    bar: has('bar'), g: has('g'), ref, lead: c.what === 'picture' || !lapped ? 0 : c.lead, frame, quick: isCopy(c) && c.what !== 'picture', png, asked: filmOf(c, a).asked,
    extrasOf(what) {
      const p = what && 'key' in what ? what : null, lap = what && s.laps.find((l) => l.n === (p ? p.lapN : (what as Lap).n))
      return {
        look: c.look, ...(title ? { title } : {}), ...(c.look === 'broadcast' && s.corners ? { corners: s.corners.list.map(({ n, x, y }) => ({ n, x, y })) } : {}),
        ...(has('cards') && lap ? { cards: cardsOf(s, lap, ref, p?.key) } : {}), ...(has('ghost') && lap && !p && c.look !== 'clean' ? { ghost: ghostOf(s, lap, !!ref) } : {}),
      }
    },
  }
}

/** The film's frame, and the bits a second asked for it. */
export function filmOf(c: Choices, { video }: About): { W: number; H: number; fps: number; asked: number } {
  const v = video?.[0], [w, h] = v?.width && v.height ? [v.width, v.height] : [1920, 1080], f = frameChoice(c)
  const { W, H } = frameOf(w, h, f ?? FRAME_DEFAULTS)
  return { W, H, fps: v?.fps || 30, asked: f ? bitsOf(W, H, f.quality) : ASKED }
}
/** How many seconds of film the choices come to. */
export function secondsOf(c: Choices, s: Session, lap: Lap, pass: Pass | null): number {
  if (c.what === 'session') return footageS(s)
  const p = c.what === 'pass' && pass ? passOf(s, pass) : null
  return p ? p.cut.to - p.cut.from : lapsOf(s, scopeOf(c.what), lap).reduce((n, l) => n + l.endMediaT - l.startMediaT + 2 * c.lead, 0)
}
const clock = (s: number): string => { const r = Math.round(s), h = Math.floor(r / 3600), m = Math.floor(r / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(r % 60).padStart(2, '0')}` }
/** [the facts under the picture, the bytes] of a lap's film. `bytes`: what estimate.ts makes of it. */
export function factsOf(c: Choices, a: About, seconds: number, bytes: number, png: boolean): [string[], number] {
  const { W, H, fps } = filmOf(c, a), v = a.video?.[0]
  if (isCopy(c)) {
    const b = a.source * seconds / Math.max(1, footageS(a.session))
    return [[clock(seconds), v?.width ? `${v.width} × ${v.height}` : 'as filmed', size(b), 'a few seconds'], b]
  }
  if (png) {
    const n = Math.round(seconds * fps / Math.max(1, Math.ceil(fps / 30 - 0.01))), b = n * W * H * 0.05
    return [[`${n} pictures`, `${W} × ${H}`, `about ${size(b)}`, `about ${long(n * 0.02 * (W * H) / 2.07e6)}`], b]
  }
  return [[clock(seconds), `${W} × ${H}`, `about ${size(bytes)}`, ((x) => (paced() ? `about ${x}` : `${x} or more to make`))(long(seconds / pace() * (0.6 + 0.4 * (W * H) / 2.07e6)))], bytes]
}
