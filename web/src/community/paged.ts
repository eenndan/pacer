import type { Page } from '../social/contracts'
/** A page of rows that are in order; the cursor is the id of the last one shown. A row that has gone since: from the start of what is after `at`. */
export function paged<T extends { id: string; at: number }>(all: readonly T[], cursor: string | null | undefined, size: number): Page<T> {
  const cut = cursor?.indexOf(':') ?? -1, at = Number(cursor?.slice(0, cut)), id = cursor?.slice(cut + 1), i = cursor ? all.findIndex((x) => x.id === id) : -1
  const from = !cursor ? 0 : i >= 0 ? i + 1 : all.findIndex((x) => x.at < at), items = from < 0 ? [] : all.slice(from, from + size), end = items[size - 1]
  return { items, next: end && from + size < all.length ? `${end.at}:${end.id}` : null }
}
/** The same page with each row made into what is shown; a row that cannot be is left out. */
export async function dressed<T, U>(p: Page<T>, f: (x: T) => Promise<U | null>): Promise<Page<U>> {
  const items = await Promise.all(p.items.map((x) => f(x).catch(() => null)))
  return { items: items.filter((x): x is Awaited<U> & {} => x !== null) as U[], next: p.next }
}
