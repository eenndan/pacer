// A drawing on the paused pictures (WEB-206, web/docs/next/video.md §6), kept as shapes and not as a picture: sharp at any size,
// one to four kilobytes, and it can be drawn into a card or a film with the same painter (ink.ts). Pure, no DOM.

import { plainText } from '../social/outside'

/** 0..1 of the source picture, before zoom, wipe or line-up; the top left is 0, 0. */
export type Pt = readonly [x: number, y: number]
/** The drivers' own colours, or white: theme names, not hex. */
export type Ink = 'a' | 'b' | 'white'
export type Shape =
  | { k: 'pen' | 'line' | 'arrow'; p: Pt[]; c: Ink; /** Of the picture's height. */ w: number }
  | { k: 'circle'; at: Pt; rx: number; ry: number; c: Ink }
  | { k: 'text'; at: Pt; s: string; c: Ink }
export type Tool = Shape['k']
export interface Drawing {
  v: 1
  /** The place on the reference lap, 0..1: where it is shown again when its clip is not there. */
  at: number
  /** What was drawn on whose picture: a post's id, so it survives the two being swapped, and the clip's exact frame, s. */
  layers: { postId: string; clipS: number; shapes: Shape[] }[]
  /** How long play stops for it, s. */
  holdS: number
}
export const HOLD_S = 2
export const MOST_POINTS = 200
const MOST_SHAPES = 40, MOST_TEXT = 140, MOST_BYTES = 16384

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi
const pt = (v: unknown): v is Pt => Array.isArray(v) && v.length === 2 && num(v[0], -0.1, 1.1) && num(v[1], -0.1, 1.1)
const isShape = (s: any): s is Shape => !!s && ['a', 'b', 'white'].includes(s.c) && (
  s.k === 'text' ? pt(s.at) && typeof s.s === 'string' && s.s.length > 0 && s.s.length <= MOST_TEXT
    : s.k === 'circle' ? pt(s.at) && num(s.rx, 0, 1.2) && num(s.ry, 0, 1.2)
      : ['pen', 'line', 'arrow'].includes(s.k) && num(s.w, 0, 0.1) && Array.isArray(s.p) && s.p.length >= 2 && s.p.length <= MOST_POINTS && s.p.every(pt))
/** What came from a store or a file, if it is a drawing: null when anything about it is not. */
export function readDrawing(v: any): Drawing | null {
  if (!v || v.v !== 1 || !num(v.at, 0, 1) || !num(v.holdS, 0, 10) || !Array.isArray(v.layers) || !v.layers.length || v.layers.length > 4) return null
  if (!v.layers.every((l: any) => l && typeof l.postId === 'string' && l.postId.length <= 200 && num(l.clipS, 0, 1e6) && Array.isArray(l.shapes) && l.shapes.every(isShape))) return null
  if (v.layers.reduce((n: number, l: any) => n + l.shapes.length, 0) > MOST_SHAPES || JSON.stringify(v).length > MOST_BYTES) return null
  return v as Drawing
}
export const full = (shapes: readonly Shape[]): boolean => shapes.length >= MOST_SHAPES
/** readDrawing says whether it is one; this keeps of it only what a drawing has. */
export function drawingOf(v: unknown, of: (postId: string) => boolean): Drawing | null {
  let d: Drawing | null = null
  try { d = readDrawing(v) } catch { /* nested deeper than can be written out */ }
  if (!d || !d.layers.every((l) => of(l.postId))) return null
  const pt = (p: readonly number[]) => [p[0]!, p[1]!] as const
  const shape = (s: Shape): Shape[] => {
    if (s.k === 'circle') return [{ k: s.k, at: pt(s.at), rx: s.rx, ry: s.ry, c: s.c }]
    if (s.k !== 'text') return [{ k: s.k, p: s.p.map(pt), c: s.c, w: s.w }]
    const said = plainText(s.s)
    return said ? [{ k: s.k, at: pt(s.at), s: said, c: s.c }] : []
  }
  return { v: 1, at: d.at, holdS: d.holdS, layers: d.layers.map((l) => ({ postId: l.postId, clipS: l.clipS, shapes: l.shapes.flatMap(shape) })) }
}
