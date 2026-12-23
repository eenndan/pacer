// `@handle` in a caption or a comment (WEB-117): found the same way when it is kept (localApi.ts), typed (MentionInput.tsx) and
// shown (Words). An address (`me@example.com`) is not one.

import { MENTIONS_MAX } from './contracts'

const NAMED = /(?<![\w@.])@(\w{2,20})(?!\w)/g

/** The handles named in a text, each once, in lower case, as many as count. */
export const handlesIn = (text: string): string[] => [...new Set([...text.matchAll(NAMED)].map((m) => m[1]!.toLowerCase()))].slice(0, MENTIONS_MAX)

/** The text in pieces, `handle` with each that is one. */
export function piecesOf(text: string): { text: string; handle?: string }[] {
  const out: { text: string; handle?: string }[] = []
  let at = 0
  for (const m of text.matchAll(NAMED)) {
    out.push({ text: text.slice(at, m.index) }, { text: m[0], handle: m[1]!.toLowerCase() })
    at = m.index + m[0].length
  }
  return [...out, { text: text.slice(at) }]
}

/** What is being typed at `caret`: where its `@` is, and what is after it; null: no handle. */
export function typingAt(text: string, caret: number): { from: number; said: string } | null {
  const m = /(?<![\w@.])@(\w{0,20})$/.exec(text.slice(0, caret))
  return m && !/^\w/.test(text.slice(caret)) ? { from: m.index, said: m[1]! } : null
}
