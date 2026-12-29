// Words somebody typed, with the addresses in them that lead to a page here (SRV-101): in a conversation and in what a club is told.
import type { ComponentChildren } from 'preact'

const NAMES: Record<string, string> = { lap: 'See the lap', compare: 'See the comparison', analysis: 'See the comparison', day: 'See the day', clubday: 'See the day', race: 'See the race day', club: 'See the club', challenge: 'See the challenge', track: 'See the track', session: 'See the session', collection: 'See the laps' }
/** A page's name instead of its forty letters; of a page without one the address itself. */
const nameOf = (u: URL): string => (u.pathname === location.pathname && NAMES[/^#\/(\w+)\/./.exec(u.hash)?.[1] ?? '']) || u.href
/** The same where the whole of it is a link already: the page's name alone, in place of five lines of letters. */
export const named = (text: string): string => text.replace(/https?:\/\/[^\s<>"]+/g, (x) => { const [, url, end] = /^(.*?)([.,;:!?)]*)$/.exec(x)!; try { const u = new URL(url!); return u.origin === location.origin ? nameOf(u) + end : x } catch { return x } })
/** An address of a page here is a way there; any other stays words: where it leads is not ours to say. */
export const linked = (text: string): ComponentChildren => text.split(/(https?:\/\/[^\s<>"]+)/).map((x, i) => {
  if (!(i % 2)) return x
  const [, url, end] = /^(.*?)([.,;:!?)]*)$/.exec(x)!
  try { const u = new URL(url!); return u.origin === location.origin ? <><a href={url}>{nameOf(u)}</a>{end}</> : x } catch { return x }
})
