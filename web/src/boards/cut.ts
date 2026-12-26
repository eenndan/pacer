import type { Page } from '../social/contracts'
/** A page of a list that is all there. The cursor says how many went before. */
export function cut<T>(all: readonly T[], cursor: string | null, size: number): Page<T> {
  const from = Number(cursor) || 0, end = from + size
  return { items: all.slice(from, end), next: end < all.length ? String(end) : null }
}
