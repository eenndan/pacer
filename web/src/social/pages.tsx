// A long list a page at a time (SRV-75): the next page is asked for before the end of what is there comes into sight, and Back finds as much of it as was looked at, so that
// its place is there to go back to.
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Page } from './contracts'
import { onGone, standing } from './gone'
import { More } from './grow'
import { cameBackDown } from './openLap'
import { Failed, lineOf, useAsync } from './ui'

/** The last few lists looked at, by name. */
const had = new Map<string, { at: number; data: Page<unknown> }>()
const KEEP = 6, STANDS_MS = 10 * 60_000
onGone(() => had.clear())

function joined<T, P extends Page<T>>(a: P, b: P, id: (x: T) => string): P {
  const there = new Set(a.items.map(id))
  return { ...a, items: [...a.items, ...b.items.filter((x) => !there.has(id(x)))], next: b.next }
}
export interface Pages<P> { /** While another list is on its way, the one before it. */ data: P | null; busy: boolean; error: string | null; code: string | null; retry: () => void; /** The next page did not come. */ stuck: string | null; more: () => void }
/** `name`: which list, with whatever it is narrowed to. What else is in the first answer stays. */
export function usePages<T, P extends Page<T>>(name: string, load: (cursor: string | null) => Promise<P>, id: (x: T) => string): Pages<P> {
  const back = useRef(cameBackDown()), shown = useRef<{ name: string; data: P } | null>(null), on = useRef(false), [stuck, say] = useState<string | null>(null)
  const p = useAsync(async () => {
    const was = back.current ? had.get(name) : undefined
    back.current = false
    if (was && Date.now() - was.at < STANDS_MS) return was.data as P
    // Asked again behind what is shown: as far as that went.
    const n = shown.current?.name === name ? shown.current.data.items.length : 0
    let all = await load(null)
    while (all.next && all.items.length < n) all = joined(all, await load(all.next), id)
    return all
  }, [name])
  if (p.data && p.data !== shown.current?.data) shown.current = { name, data: p.data }
  useEffect(() => {
    if (!p.data) return
    had.delete(name)
    had.set(name, { at: Date.now(), data: p.data })
    if (had.size > KEEP) had.delete(had.keys().next().value!)
  }, [p.data])
  const more = () => {
    const next = p.data?.next
    if (!next || on.current) return
    on.current = true
    standing(() => load(next)).then((q) => { say(null); p.set((old) => (old.next === next ? joined(old, q, id) : old)) }, (e) => say(lineOf(e))).finally(() => (on.current = false))
  }
  return { data: p.data ?? (p.error ? null : shown.current?.data ?? null), busy: !p.data && !p.error, error: p.error, code: p.code, retry: p.retry, stuck, more }
}
/** Under the list. */
export const Rest = (props: { of: Pages<Page<unknown>> }) => (props.of.stuck ? <Failed line={props.of.stuck} retry={props.of.more} /> : props.of.data?.next && !props.of.busy ? <More more={props.of.more} /> : null)
