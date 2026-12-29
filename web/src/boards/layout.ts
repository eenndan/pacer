// The other layouts of a place, by their names alone (SRV-103): "Quillmere Park" and "Quillmere Park Short" are two tracks, and neither page said that there is the other. Shared by the page and the server. Pure.
import { plain } from '../social/maths'

const LAYOUT = new Set('short long full mini national international grand prix gp club indy north south east west inner outer reverse reversed anticlockwise clockwise ccw cw layout circuit configuration a b c 1 2 3 4'.split(' '))
const words = (name: string): string[] => plain(name).match(/[\p{L}\p{N}]+/gu) ?? []
/** The name without what tells one layout from another; '' where nothing else is in it. Two halls of one chain stay two places. */
export const placeOf = (name: string): string => words(name).filter((w) => !LAYOUT.has(w)).join(' ')
/** What every other layout's name begins with, as a key of names has it. */
export const firstOf = (name: string): string => words(name)[0] ?? ''
/** So many are named. */
export const OTHERS = 4
/** A track somebody added by sharing has no country. */
export const nearBy = (a: string, b: string): boolean => !a || !b || a === b
