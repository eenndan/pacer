// One film in several files (WEB-313): a helmet camera begins a new one every few minutes. Which come one after another, and with nothing lost between
// them, is said only where the files themselves leave no doubt; anything else is asked of the reader. Pure but for `readPart`; plain_check.ts holds the rule.
import { chapterNumber } from '../demux/chapters'
import { type Frames, framesOf } from './plainFile'

/** `len`: how long its picture lasts, s. */
export interface Part { file: File; len: number; frames: Frames | null }
export interface Told { name: string; len: number; made: number | null; like: string }
export const told = (p: Part): Told => ({ name: p.file.name, len: p.len, made: p.frames?.made ?? null, like: p.frames?.like ?? '' })

export const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'en', { numeric: true })
/** Whole seconds, at both ends: a camera's clock has no finer ones. */
const CLOCK_S = 1.5, SAME_S = 0.5

/** The parts' places in the order they were filmed in; null: the files do not say it, or that something lies between them. */
export function orderOf(all: readonly Told[]): number[] | null {
  const at = all.map((_, i) => i).sort((a, b) => byName(all[a]!, all[b]!)), p = at.map((i) => all[i]!), next = p.slice(1)
  if (!next.length || p.some((x) => x.like !== p[0]!.like)) return null
  // A GoPro's own names say which chapter each is.
  const go = p.map((x) => chapterNumber(x.name))
  if (go.every((g) => g)) { const by = at.map((i, k) => ({ i, g: go[k]! })).sort((a, b) => a.g.n - b.g.n); return by.every((x, k) => x.g.key === by[0]!.g.key && x.g.n === by[0]!.g.n + k) ? by.map((x) => x.i) : null }
  const text = (x: Told) => x.name.toLowerCase().replace(/\d+/g, '#'), digits = p.map((x) => (x.name.match(/\d+/g) ?? []).map(Number))
  if (p.some((x) => text(x) !== text(p[0]!)) || digits[0]!.some((_, r) => digits.some((d, k) => k && d[r]! < digits[k - 1]![r]!))) return null
  // By the clock: each was begun as the one before it ended, or the camera wrote down when each was done.
  const made = p.map((x) => x.made)
  if (made.every((m) => m !== null) && new Set(made).size > 1) {
    const on = (len: (k: number) => number) => { let sum = 0; return next.every((_, k) => { sum += len(k); return Math.abs(made[k + 1]! - made[k]! - len(k)) <= CLOCK_S && Math.abs(made[k + 1]! - made[0]! - sum) <= CLOCK_S }) }
    return on((k) => p[k]!.len) || on((k) => p[k + 1]!.len) ? at : null
  }
  // Without one: numbered one by one, all of one length but the last, as only a camera cuts them. Two alone may as well be two films.
  const counted = digits[0]!.some((_, r) => digits.every((d, k) => d[r] === digits[0]![r]! + k)), full = p.slice(0, -1)
  return counted && full.length > 1 && full.every((x) => Math.abs(x.len - full[0]!.len) <= SAME_S) && p[p.length - 1]!.len <= full[0]!.len + SAME_S ? at : null
}

/** How long a <video> says it is: for a file whose own index does not (WebM). */
const lengthOf = (file: File): Promise<number> => new Promise((ok) => {
  const v = document.createElement('video'), url = URL.createObjectURL(file), end = (s: number) => { clearTimeout(late); v.ondurationchange = v.onerror = null; v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); ok(s) }, late = setTimeout(() => end(0), 10_000)
  v.muted = true
  v.preload = 'metadata'
  v.ondurationchange = () => { if (v.duration === Infinity) v.currentTime = 1e7; else if (v.duration > 0) end(v.duration) }
  v.onerror = () => end(0)
  v.src = url
})
/** null: no video that can be read. */
export async function readPart(file: File): Promise<Part | null> {
  const frames = await framesOf(file), len = frames?.end || await lengthOf(file)
  return len > 0 ? { file, len, frames } : null
}
